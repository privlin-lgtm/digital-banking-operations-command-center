// Runs before `prisma migrate reset` (see db:reset in package.json).
import 'dotenv/config';
import { requireLocalDatabaseUrl } from './local-database.js';

try {
  requireLocalDatabaseUrl(process.env.DATABASE_URL);
} catch (error) {
  console.error((error as Error).message);
  process.exitCode = 1;
}
