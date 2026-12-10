import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const assetsDir = path.resolve(__dirname, '../assets');
fs.mkdirSync(assetsDir, { recursive: true });

// Minimal pure-Node PNG encoder for a crisp 256x256 indigo-slate radar icon
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  const combined = Buffer.concat([typeBuf, data]);
  crcBuf.writeUInt32BE(crc32(combined), 0);
  return Buffer.concat([len, combined, crcBuf]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }

  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', idat),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function renderIcon(size) {
  const buf = Buffer.alloc(size * size * 4);
  const cx = (size - 1) / 2;
  const cy = (size - 1) / 2;
  const radius = size * 0.22;
  const pad = size * 0.06;

  function blend(x, y, r, g, b, a) {
    if (x < 0 || y < 0 || x >= size || y >= size || a <= 0) return;
    const idx = (y * size + x) * 4;
    const alpha = Math.min(1, Math.max(0, a));
    const inv = 1 - alpha;
    const dstA = buf[idx + 3] / 255;
    const outA = alpha + dstA * inv;
    if (outA <= 0) return;
    buf[idx] = Math.round((r * alpha + buf[idx] * dstA * inv) / outA);
    buf[idx + 1] = Math.round((g * alpha + buf[idx + 1] * dstA * inv) / outA);
    buf[idx + 2] = Math.round((b * alpha + buf[idx + 2] * dstA * inv) / outA);
    buf[idx + 3] = Math.round(outA * 255);
  }

  // Signed distance to rounded rect
  function sdRoundedRect(px, py, bx, by, rad) {
    const qx = Math.abs(px - cx) - bx + rad;
    const qy = Math.abs(py - cy) - by + rad;
    return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - rad;
  }

  const half = size / 2 - pad;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dRect = sdRoundedRect(x + 0.5, y + 0.5, half, half, radius);
      const rectAlpha = Math.max(0, Math.min(1, 0.5 - dRect));
      if (rectAlpha <= 0) continue;

      // Deep slate-indigo vertical gradient
      const t = (x * 0.35 + y * 0.65) / size;
      const bgR = Math.round(24 + t * 28);
      const bgG = Math.round(35 + t * 38);
      const bgB = Math.round(74 + t * 88);
      blend(x, y, bgR, bgG, bgB, rectAlpha);

      // Subtle inner border glow
      if (Math.abs(dRect + 1.4) < 1.2) {
        blend(x, y, 165, 180, 252, rectAlpha * 0.28);
      }

      const dx = x + 0.5 - cx;
      const dy = y + 0.5 - cy;
      const dist = Math.hypot(dx, dy);

      // Concentric radar rings
      for (const frac of [0.33, 0.21, 0.1]) {
        const ringR = size * frac;
        const ringDiff = Math.abs(dist - ringR);
        const thickness = Math.max(1.2, size * 0.016);
        if (ringDiff < thickness) {
          const a = (1 - ringDiff / thickness) * (frac === 0.33 ? 0.55 : 0.72);
          blend(x, y, 165, 216, 255, a * rectAlpha);
        }
      }

      // Radar sweep wedge (upper-right quadrant)
      const angle = Math.atan2(dy, dx); // -pi to pi
      // Sweep from -1.45 rad to -0.35 rad
      if (dist < size * 0.33 && angle >= -1.48 && angle <= -0.32) {
        const sweepT = (angle - -1.48) / (-0.32 - -1.48);
        blend(x, y, 96, 165, 250, sweepT * 0.38 * rectAlpha);
      }

      // Bright sweep beam line at angle -0.32
      const bx = Math.cos(-0.32);
      const by = Math.sin(-0.32);
      const proj = dx * bx + dy * by;
      const perp = Math.abs(dx * -by + dy * bx);
      if (proj >= 0 && proj <= size * 0.335 && perp < Math.max(1.4, size * 0.018)) {
        const a = 1 - perp / Math.max(1.4, size * 0.018);
        blend(x, y, 224, 242, 254, a * 0.95 * rectAlpha);
      }

      // Center core dot
      const centerR = size * 0.048;
      if (dist < centerR + 1) {
        const a = Math.max(0, Math.min(1, centerR + 0.6 - dist));
        blend(x, y, 255, 255, 255, a * rectAlpha);
      }

      // Highlighted target blip (interview note signal)
      const blipX = cx + size * 0.145;
      const blipY = cy - size * 0.155;
      const blipDist = Math.hypot(x + 0.5 - blipX, y + 0.5 - blipY);
      const blipR = size * 0.042;
      if (blipDist < blipR * 2.1) {
        const glow = Math.max(0, 1 - blipDist / (blipR * 2.1));
        blend(x, y, 52, 211, 153, glow * 0.55 * rectAlpha);
      }
      if (blipDist < blipR + 0.8) {
        const a = Math.max(0, Math.min(1, blipR + 0.5 - blipDist));
        blend(x, y, 110, 231, 183, a * rectAlpha);
      }
    }
  }
  return encodePng(size, size, buf);
}

// Build Windows ICO wrapping PNG payloads (supported natively on Vista/7/10/11 & electron-builder)
function buildIco(sizes) {
  const pngs = sizes.map((s) => ({ size: s, data: renderIcon(s) }));
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // icon type
  header.writeUInt16LE(pngs.length, 4);

  const entries = [];
  let offset = 6 + pngs.length * 16;
  for (const item of pngs) {
    const entry = Buffer.alloc(16);
    entry[0] = item.size >= 256 ? 0 : item.size;
    entry[1] = item.size >= 256 ? 0 : item.size;
    entry[2] = 0;
    entry[3] = 0;
    entry.writeUInt16LE(1, 4); // planes
    entry.writeUInt16LE(32, 6); // bpp
    entry.writeUInt32LE(item.data.length, 8);
    entry.writeUInt32LE(offset, 12);
    offset += item.data.length;
    entries.push(entry);
  }

  return Buffer.concat([header, ...entries, ...pngs.map((p) => p.data)]);
}

const png256 = renderIcon(256);
fs.writeFileSync(path.join(assetsDir, 'icon.png'), png256);
const ico = buildIco([16, 32, 48, 64, 128, 256]);
fs.writeFileSync(path.join(assetsDir, 'icon.ico'), ico);
console.log('[generate-icon] Generated assets/icon.png and assets/icon.ico');
