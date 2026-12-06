import { describe, expect, it } from 'vitest';
import { explainDatabaseStartupError } from '../../src/config/database-startup-hint.js';

const url = 'postgresql://bankops:s3cret-pw@localhost:5432/bankops?schema=public';

/** Shape of Prisma's PrismaClientInitializationError, without needing a live DB. */
const prismaInitError = (errorCode: string): Error =>
  Object.assign(new Error('prisma init failed'), { errorCode });

describe('explainDatabaseStartupError', () => {
  it('explains rejected credentials (P1000) with the host and port it tried', () => {
    const hint = explainDatabaseStartupError(prismaInitError('P1000'), url);
    expect(hint).toMatch(/rejected the username or password/);
    expect(hint).toContain('localhost:5432');
    expect(hint).toContain('apps/api/.env');
  });

  it('points at the Docker Compose Postgres on 5433 and its root POSTGRES_PASSWORD', () => {
    const hint = explainDatabaseStartupError(prismaInitError('P1000'), url);
    expect(hint).toContain('5433');
    expect(hint).toContain('POSTGRES_PASSWORD');
  });

  it('explains an unreachable server (P1001)', () => {
    const hint = explainDatabaseStartupError(prismaInitError('P1001'), url);
    expect(hint).toMatch(/Nothing answered at localhost:5432/);
    expect(hint).toContain('docker compose up -d postgres');
  });

  it('explains a missing database (P1003)', () => {
    const hint = explainDatabaseStartupError(prismaInitError('P1003'), url);
    expect(hint).toMatch(/database "bankops" does not exist/);
    expect(hint).toContain('npm run db:migrate');
  });

  // What $queryRaw actually throws on a lazy first connect (checked against
  // Prisma 6.19.3): a PrismaClientInitializationError with no errorCode,
  // so the hint has to fall back to the message text.
  const lazyConnectError = (message: string): Error =>
    Object.assign(new Error(`\nInvalid \`prisma.$queryRaw()\` invocation:\n\n\n${message}`), {
      name: 'PrismaClientInitializationError',
      errorCode: undefined,
    });

  it('recognises the lazy-connect auth failure by its message', () => {
    const hint = explainDatabaseStartupError(
      lazyConnectError(
        'Authentication failed against database server, the provided database credentials for `bankops` are not valid.',
      ),
      url,
    );
    expect(hint).toMatch(/rejected the username or password/);
  });

  it('recognises the lazy-connect unreachable server by its message', () => {
    const hint = explainDatabaseStartupError(
      lazyConnectError("Can't reach database server at `localhost:5432`"),
      url,
    );
    expect(hint).toMatch(/Nothing answered at localhost:5432/);
  });

  it('recognises the lazy-connect missing database by its message', () => {
    const hint = explainDatabaseStartupError(
      lazyConnectError(
        'Database `bankops` does not exist on the database server at `localhost:5432`.',
      ),
      url,
    );
    expect(hint).toMatch(/does not exist/);
  });

  it('never echoes the password from DATABASE_URL', () => {
    for (const code of ['P1000', 'P1001', 'P1003']) {
      expect(explainDatabaseStartupError(prismaInitError(code), url)).not.toContain('s3cret-pw');
    }
  });

  it('returns undefined for errors it has no advice for', () => {
    expect(explainDatabaseStartupError(new Error('boom'), url)).toBeUndefined();
    expect(explainDatabaseStartupError(prismaInitError('P2002'), url)).toBeUndefined();
    expect(explainDatabaseStartupError('not an error', url)).toBeUndefined();
  });

  it('copes with an unparseable DATABASE_URL', () => {
    const hint = explainDatabaseStartupError(prismaInitError('P1000'), 'not a url');
    expect(hint).toMatch(/rejected the username or password/);
    expect(hint).toContain('the host in DATABASE_URL');
  });
});
