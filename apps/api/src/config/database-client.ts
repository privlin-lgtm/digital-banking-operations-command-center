import { PrismaPg } from '@prisma/adapter-pg';
import pg from 'pg';
import { PrismaClient, type Prisma } from '../generated/prisma/client.js';

export interface DatabaseClient {
  prisma: PrismaClient;
  /** The pool Prisma queries through. `prisma.$disconnect()` closes it. */
  pool: pg.Pool;
}

/**
 * The one place a PrismaClient is built, shared by the API and both seed
 * scripts. Since Prisma 7 the client talks to Postgres through node-postgres,
 * whose defaults differ from Prisma 6: it waits forever for a connection, so
 * an unreachable database would hang requests instead of failing them.
 *
 * node-postgres ignores the `?schema=` part of DATABASE_URL. Everything here
 * lives in `public`, which is what it uses anyway.
 */
export function createDatabaseClient(
  connectionString: string,
  log: Prisma.LogLevel[] = [],
): DatabaseClient {
  const pool = new pg.Pool({
    connectionString,
    // Prisma 6's connect timeout. In node-postgres it also caps the wait for
    // a free connection, which Prisma 6 allowed 10s for.
    connectionTimeoutMillis: 5_000,
    // Prisma 6's default; node-postgres would close idle connections after 10s.
    idleTimeoutMillis: 300_000,
  });
  const adapter = new PrismaPg(pool, { disposeExternalPool: true });
  return { prisma: new PrismaClient({ adapter, log }), pool };
}
