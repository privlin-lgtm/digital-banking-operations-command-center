import { describe, expect, it } from 'vitest';
import { requireLocalDatabaseUrl } from '../../prisma/local-database.js';

describe('requireLocalDatabaseUrl', () => {
  it.each([
    'postgresql://bankops:pw@localhost:5433/bankops?schema=public',
    'postgresql://bankops:pw@LOCALHOST/bankops',
    'postgres://bankops:pw@127.0.0.1:5434/bankops',
    'postgresql://bankops:pw@[::1]:5433/bankops',
    'postgresql://bankops:pw@localhost/bankops?host=/var/run/postgresql',
  ])('returns a URL on this machine unchanged: %s', (url) => {
    expect(requireLocalDatabaseUrl(url)).toBe(url);
  });

  it.each([
    'postgresql://bankops:pw@db.example.com:5432/bankops',
    'postgresql://bankops:pw@localhost.example.com/bankops',
    'postgresql://localhost:pw@db.example.com/bankops',
    'postgresql://bankops:pw@localhost,db.example.com/bankops',
    // Prisma lets a `host` parameter override the host in the authority.
    'postgresql://bankops:pw@localhost/bankops?host=db.example.com',
  ])('refuses a URL on another machine: %s', (url) => {
    expect(() => requireLocalDatabaseUrl(url)).toThrow(/not on this machine/);
  });

  it.each([undefined, '', 'not a url'])('refuses a missing or unreadable URL: %s', (url) => {
    expect(() => requireLocalDatabaseUrl(url)).toThrow(/DATABASE_URL/);
  });

  it('names the host but never the credentials', () => {
    const url = 'postgresql://someuser:hunter2@db.example.com/bankops';
    expect(() => requireLocalDatabaseUrl(url)).toThrow(/db\.example\.com/);
    expect(() => requireLocalDatabaseUrl(url)).not.toThrow(/someuser|hunter2/);
  });
});
