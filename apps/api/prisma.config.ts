// Prisma CLI config (replaces the deprecated `prisma` block in package.json).
// Prisma does not load .env on its own, so load it here: `prisma migrate`,
// `prisma db seed` and friends still read DATABASE_URL from apps/api/.env.
import 'dotenv/config';
import { defineConfig } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    seed: 'tsx prisma/seed.ts',
  },
  datasource: {
    // Not Prisma's env() helper: that throws when the variable is unset, and
    // `prisma generate` runs in CI and in the Docker build without one.
    url: process.env.DATABASE_URL ?? '',
  },
});
