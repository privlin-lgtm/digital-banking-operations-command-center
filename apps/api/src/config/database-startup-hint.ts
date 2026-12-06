/**
 * Prisma sets `errorCode` when the client connects eagerly, but the first
 * `$queryRaw` on a lazily connecting client throws a
 * PrismaClientInitializationError without one (seen on Prisma 6.19.3), so
 * fall back to the stable leading sentence of each message.
 */
const MESSAGE_CODES: ReadonlyArray<[RegExp, string]> = [
  [/Authentication failed against database server/, 'P1000'],
  [/Can't reach database server/, 'P1001'],
  [/Database `[^`]*` does not exist/, 'P1003'],
];

function prismaConnectionErrorCode(error: unknown): string | undefined {
  if (!(error instanceof Error)) return undefined;
  if ('errorCode' in error && typeof error.errorCode === 'string') return error.errorCode;
  return MESSAGE_CODES.find(([pattern]) => pattern.test(error.message))?.[1];
}

/**
 * Turns the Prisma connection errors a developer actually hits on first
 * run into one actionable sentence, logged next to the raw error at
 * startup. The raw Prisma message ("Authentication failed against database
 * server ...") says what failed but not why, and the usual why on this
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
  const code = prismaConnectionErrorCode(error);
  if (!code) return undefined;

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

  switch (code) {
    case 'P1000':
      return (
        `Postgres at ${where} rejected the username or password in DATABASE_URL (apps/api/.env). ` +
        `${composeHint} If DATABASE_URL says 5432, a different Postgres (for example a native Windows service) may be answering there. ` +
        'See README > Quickstart.'
      );
    case 'P1001':
      return (
        `Nothing answered at ${where}. Start the database with \`docker compose up -d postgres\` and check DATABASE_URL in apps/api/.env. ` +
        `${composeHint} See README > Quickstart.`
      );
    case 'P1003':
      return `The database ${database} does not exist at ${where}. Run \`npm run db:migrate\` to create it.`;
    default:
      return undefined;
  }
}
