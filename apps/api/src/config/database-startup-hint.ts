/**
 * What went wrong while connecting, from an error thrown by a Prisma query.
 *
 * The driver adapter describes it in `meta.driverAdapterError.cause.kind`,
 * for raw and model queries alike. The error `code` is no use here: a raw
 * query (which is what startup runs) always reports the generic P2010.
 * A connection timeout comes from node-postgres itself, as a plain Error.
 * (Shapes checked against Prisma 7.10.1 and a live Postgres 16.)
 */
function connectionFailureKind(error: unknown): string | undefined {
  if (!(error instanceof Error)) return undefined;
  if (
    /connection timeout|timeout expired|timeout exceeded when trying to connect/.test(error.message)
  ) {
    return 'DatabaseNotReachable';
  }
  const { meta } = error as { meta?: { driverAdapterError?: { cause?: { kind?: unknown } } } };
  const kind = meta?.driverAdapterError?.cause?.kind;
  return typeof kind === 'string' ? kind : undefined;
}

/**
 * Turns the Prisma connection errors a developer actually hits on first
 * run into one actionable sentence, logged next to the raw error at
 * startup. The raw message ("password authentication failed for user ...")
 * says what failed but not why, and the usual why on this
 * project is a native Postgres holding 5432 while the Docker Compose one
 * listens on 5433 (see docker-compose.yml and the README quickstart).
 *
 * Never echoes the password: only host, port and database name are read
 * from DATABASE_URL.
 */
export function explainDatabaseStartupError(
  error: unknown,
  databaseUrl: string,
): string | undefined {
  const kind = connectionFailureKind(error);
  if (!kind) return undefined;

  let where = 'the host in DATABASE_URL';
  let database = 'named in DATABASE_URL';
  try {
    const url = new URL(databaseUrl);
    where = `${url.hostname}:${url.port || '5432'}`;
    database = `"${url.pathname.replace(/^\//, '') || 'postgres'}"`;
  } catch {
    // Leave the generic wording; env validation already checked it is non-empty.
  }

  const composeHint =
    'The Docker Compose Postgres listens on localhost:5433 and its password is POSTGRES_PASSWORD from the root .env.';

  switch (kind) {
    case 'AuthenticationFailed':
      return (
        `Postgres at ${where} rejected the username or password in DATABASE_URL (apps/api/.env). ` +
        `${composeHint} If DATABASE_URL says 5432, a different Postgres (for example a native Windows service) may be answering there. ` +
        'See README > Quickstart.'
      );
    case 'DatabaseNotReachable':
      return (
        `Nothing answered at ${where}. Start the database with \`docker compose up -d postgres\` and check DATABASE_URL in apps/api/.env. ` +
        `${composeHint} See README > Quickstart.`
      );
    case 'DatabaseDoesNotExist':
      return `The database ${database} does not exist at ${where}. Run \`npm run db:migrate\` to create it.`;
    default:
      return undefined;
  }
}
