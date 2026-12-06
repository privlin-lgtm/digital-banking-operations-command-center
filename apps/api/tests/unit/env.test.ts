import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { isKnownLeakedSecret, KNOWN_LEAKED_SECRET_SHA256, parseEnv } from '../../src/config/env.js';

// tests/setup-env.ts fills in a minimal valid environment on process.env.
const valid = { ...process.env, ALERTMANAGER_WEBHOOK_SECRET: 'b'.repeat(48) };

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

describe('isKnownLeakedSecret', () => {
  const sha256 = (v: string): string => createHash('sha256').update(v).digest('hex');

  it('matches a value whose SHA-256 is on the leaked list', () => {
    expect(
      isKnownLeakedSecret('burned-value-1234567890', [sha256('burned-value-1234567890')]),
    ).toBe(true);
    expect(isKnownLeakedSecret('fresh-value-1234567890', [sha256('burned-value-1234567890')])).toBe(
      false,
    );
  });

  it('lists the webhook secret that was committed to alertmanager.yml before Dec 2026, by hash only', () => {
    expect(KNOWN_LEAKED_SECRET_SHA256).toContain(
      '18247749ccb3404a91141dd8b918110e0ad61b018d1a1d9677e4e6e6a6ff6cbc',
    );
  });
});
