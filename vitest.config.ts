import { defineConfig } from 'vitest/config';
import path from 'node:path';
import fs from 'node:fs';

export default defineConfig({
  plugins: [
    {
      name: 'raw-md-loader',
      transform(_code, id) {
        if (id.endsWith('.md')) {
          const text = fs.readFileSync(id, 'utf-8');
          return { code: `export default ${JSON.stringify(text)};`, map: null };
        }
      },
    },
  ],
  resolve: {
    alias: {
      '@shared': path.resolve(__dirname, 'src/shared'),
    },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});
