import { createDatabaseClient, type DatabaseClient } from './database-client.js';
import { loadEnv } from './env.js';

const globalForPrisma = globalThis as unknown as { database?: DatabaseClient };

const database =
  globalForPrisma.database ??
  createDatabaseClient(
    loadEnv().DATABASE_URL,
    loadEnv().NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
  );

export const { prisma, pool } = database;

if (loadEnv().NODE_ENV !== 'production') {
  globalForPrisma.database = database;
}
