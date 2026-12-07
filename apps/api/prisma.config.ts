// Prisma CLI config (replaces the deprecated `prisma` block in package.json).
// Once this file exists Prisma no longer loads .env on its own, so load it
// here: `prisma migrate`, `prisma db seed` and friends still read
// DATABASE_URL from apps/api/.env.
import 'dotenv/config';
import { defineConfig } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    seed: 'tsx prisma/seed.ts',
  },
});
