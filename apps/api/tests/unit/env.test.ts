import { describe, expect, it } from 'vitest';
import { parseEnv } from '../../src/config/env.js';

const valid = {
  DATABASE_URL: 'postgresql://bankops:bankops@localhost:5432/bankops?schema=public',
  FRONTEND_ORIGIN: 'http://localhost:3000',
  JWT_SECRET: 'a'.repeat(64),
  ALERTMANAGER_WEBHOOK_SECRET: 'b'.repeat(48),
};

describe('parseEnv', () => {
  it('accepts real-looking secrets', () => {
    expect(parseEnv(valid).ALERTMANAGER_WEBHOOK_SECRET).toBe('b'.repeat(48));
  });

  it('rejects the .env.example placeholder for ALERTMANAGER_WEBHOOK_SECRET', () => {
    expect(() =>
      parseEnv({ ...valid, ALERTMANAGER_WEBHOOK_SECRET: 'replace-with-a-real-shared-secret' }),
    ).toThrow(/ALERTMANAGER_WEBHOOK_SECRET.*placeholder/);
  });

  it('rejects any placeholder-looking ALERTMANAGER_WEBHOOK_SECRET, not just the exact example', () => {
    expect(() =>
      parseEnv({ ...valid, ALERTMANAGER_WEBHOOK_SECRET: 'changeme-changeme-changeme' }),
    ).toThrow(/ALERTMANAGER_WEBHOOK_SECRET/);
  });

  it('still rejects a placeholder JWT_SECRET', () => {
    expect(() =>
      parseEnv({ ...valid, JWT_SECRET: 'replace-with-a-64-char-random-string' }),
    ).toThrow(/JWT_SECRET/);
  });
});
