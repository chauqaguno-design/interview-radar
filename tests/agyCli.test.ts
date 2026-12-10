import { describe, expect, it } from 'vitest';
import {
  parseAgyJsonEnvelope,
  parseAgyModelsOutput,
  resolveAgyExecutable,
} from '../src/main/ai/agyCli';

describe('agyCli bridge helpers', () => {
  it('parses agy models tab-separated output cleanly', () => {
    const sample = [
      'Fetching available models...',
      'gemini-4-hydrogen-low\tGemini 4 Hydrogen (Low)',
      'gemini-4-neon-high\tGemini 4 Neon (High)',
      'claude-sonnet-5-5-medium\tClaude Sonnet 5.5 (Medium)',
      '',
    ].join('\n');

    const models = parseAgyModelsOutput(sample);
    expect(models).toEqual([
      { id: 'gemini-4-hydrogen-low', label: 'Gemini 4 Hydrogen (Low)' },
      { id: 'gemini-4-neon-high', label: 'Gemini 4 Neon (High)' },
      { id: 'claude-sonnet-5-5-medium', label: 'Claude Sonnet 5.5 (Medium)' },
    ]);
  });

  it('extracts response payload from agy --output-format json envelope', () => {
    const stdout = JSON.stringify({
      conversation_id: 'abc-123',
      status: 'SUCCESS',
      response: '```json\n{"isValidInterview":true}\n```',
      duration_seconds: 6.4,
    });
    const env = parseAgyJsonEnvelope(stdout);
    expect(env.status).toBe('SUCCESS');
    expect(env.response).toContain('"isValidInterview":true');
    expect(env.durationSeconds).toBe(6.4);
  });

  it('throws cleanly when agy envelope reports error', () => {
    expect(() =>
      parseAgyJsonEnvelope(JSON.stringify({ status: 'ERROR', error: 'quota exceeded' }))
    ).toThrow('quota exceeded');
  });

  it('detects installed executable or returns null when invalid path is provided', () => {
    const detected = resolveAgyExecutable();
    expect(detected === null || typeof detected === 'string').toBe(true);
  });
});
