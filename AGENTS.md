BankOps Control Center: one real API (`apps/api`), a Next.js console (`apps/web`) and shared types (`packages/shared`). The 12 bank services are seeded data, not code: see `docs/architecture/adr/0003-simulated-fleet-not-real-microservices.md`.

## Before reporting done

`npm run format:check`, `npm run lint`, `npm run typecheck`, `npm test`. On a fresh checkout run `npm ci` and `npm run db:generate` first. Unit tests need no database.

## Rules

- Next.js here is version 16. Read the guide in `node_modules/next/dist/docs/` before changing `apps/web`.
- New migration: from `apps/api`, run `npx prisma migrate dev --create-only`, delete any line that drops the BRIN indexes on `metrics.recordedAt` or `audit_logs.createdAt`, then apply with `npx prisma migrate deploy`. Not `migrate dev`, whatever its output says: it creates and applies a second migration that drops them. Never edit an applied migration.
- Tests use the hand-written fakes in `apps/api/tests/fakes`, never a mocked Prisma client.
- A route change also changes `apps/api/openapi.yaml`.
- Ask before `npm run db:seed:history`, `npm run db:reset -w @bankops/api` or `docker compose down -v`: each deletes data.
- Never read `.env` files.
- Never push to `master`. Merge commits only, no force-push or rebase.
