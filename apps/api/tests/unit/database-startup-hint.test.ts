import { describe, expect, it } from 'vitest';
import { explainDatabaseStartupError } from '../../src/config/database-startup-hint.js';

const url = 'postgresql://bankops:s3cret-pw@localhost:5432/bankops?schema=public';

/**
 * What `$queryRaw` throws when it cannot connect (checked against Prisma
 * 7.10.1): always code P2010, with the reason under `meta`.
 */
const connectionError = (kind: string): Error =>
  Object.assign(new Error('Raw query failed.'), {
    name: 'PrismaClientKnownRequestError',
    code: 'P2010',
    meta: { driverAdapterError: { name: 'DriverAdapterError', cause: { kind } } },
  });

describe('explainDatabaseStartupError', () => {
  it('explains rejected credentials with the host and port it tried', () => {
    const hint = explainDatabaseStartupError(connectionError('AuthenticationFailed'), url);
    expect(hint).toMatch(/rejected the username or password/);
    expect(hint).toContain('localhost:5432');
    expect(hint).toContain('apps/api/.env');
  });

  it('points at the Docker Compose Postgres on 5433 and its root POSTGRES_PASSWORD', () => {
    const hint = explainDatabaseStartupError(connectionError('AuthenticationFailed'), url);
    expect(hint).toContain('5433');
    expect(hint).toContain('POSTGRES_PASSWORD');
  });

  it('explains an unreachable server', () => {
    const hint = explainDatabaseStartupError(connectionError('DatabaseNotReachable'), url);
    expect(hint).toMatch(/Nothing answered at localhost:5432/);
    expect(hint).toContain('docker compose up -d postgres');
  });

  it('explains a missing database', () => {
    const hint = explainDatabaseStartupError(connectionError('DatabaseDoesNotExist'), url);
    expect(hint).toMatch(/database "bankops" does not exist/);
    expect(hint).toContain('npm run db:migrate');
  });

  it.each([
    'Connection terminated due to connection timeout',
    'timeout expired',
    'timeout exceeded when trying to connect',
  ])('treats the node-postgres error "%s" as an unreachable server', (message) => {
    const hint = explainDatabaseStartupError(new Error(message), url);
    expect(hint).toMatch(/Nothing answered at localhost:5432/);
  });

  it('never echoes the password from DATABASE_URL', () => {
    for (const kind of ['AuthenticationFailed', 'DatabaseNotReachable', 'DatabaseDoesNotExist']) {
      expect(explainDatabaseStartupError(connectionError(kind), url)).not.toContain('s3cret-pw');
    }
  });

  it('returns undefined for errors it has no advice for', () => {
    expect(explainDatabaseStartupError(new Error('boom'), url)).toBeUndefined();
    expect(
      explainDatabaseStartupError(connectionError('UniqueConstraintViolation'), url),
    ).toBeUndefined();
    expect(explainDatabaseStartupError('not an error', url)).toBeUndefined();
  });

  it('copes with an unparseable DATABASE_URL', () => {
    const hint = explainDatabaseStartupError(connectionError('AuthenticationFailed'), 'not a url');
    expect(hint).toMatch(/rejected the username or password/);
    expect(hint).toContain('the host in DATABASE_URL');
  });
});
