import type { LockConnection, LockConnectionPool } from '../../src/lib/advisory-lock.js';

/**
 * Advisory locks as Postgres implements them: a lock is owned by the
 * connection that took it, only that connection can release it, and closing
 * the connection releases everything it holds. `connect()` always hands out
 * the connection that has been idle longest, so code that asks for one twice
 * gets two different ones.
 */
export class FakeLockConnectionPool implements LockConnectionPool {
  readonly heldBy = new Map<string, FakeLockConnection>();
  readonly idle: FakeLockConnection[] = [];
  destroyed = 0;

  constructor(size = 2) {
    for (let i = 0; i < size; i += 1) this.idle.push(new FakeLockConnection(this));
  }

  connect(): Promise<FakeLockConnection> {
    const connection = this.idle.shift();
    return connection
      ? Promise.resolve(connection)
      : Promise.reject(new Error('timeout exceeded when trying to connect'));
  }
}

export class FakeLockConnection implements LockConnection {
  failUnlock = false;
  readonly errorListeners = new Set<(error: Error) => void>();

  constructor(private readonly pool: FakeLockConnectionPool) {}

  query(sql: string, params: unknown[]): Promise<{ rows: Record<string, unknown>[] }> {
    const key = String(params[0]);
    const holder = this.pool.heldBy.get(key);
    if (sql.includes('pg_try_advisory_lock')) {
      const locked = holder === undefined || holder === this;
      if (locked) this.pool.heldBy.set(key, this);
      return Promise.resolve({ rows: [{ locked }] });
    }
    if (this.failUnlock) return Promise.reject(new Error('Connection terminated unexpectedly'));
    if (holder === this) this.pool.heldBy.delete(key);
    return Promise.resolve({ rows: [{ pg_advisory_unlock: holder === this }] });
  }

  on(_event: 'error', listener: (error: Error) => void): void {
    this.errorListeners.add(listener);
  }

  off(_event: 'error', listener: (error: Error) => void): void {
    this.errorListeners.delete(listener);
  }

  release(destroy = false): void {
    if (!destroy) {
      this.pool.idle.push(this);
      return;
    }
    this.pool.destroyed += 1;
    for (const [key, holder] of this.pool.heldBy) {
      if (holder === this) this.pool.heldBy.delete(key);
    }
  }
}
