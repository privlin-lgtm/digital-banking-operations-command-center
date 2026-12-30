/** The parts of a node-postgres pool this needs, so tests can use a fake. */
export interface LockConnection {
  query(sql: string, params: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
  on(event: 'error', listener: (error: Error) => void): unknown;
  off(event: 'error', listener: (error: Error) => void): unknown;
  /** `true` closes the connection instead of returning it to the pool. */
  release(destroy?: boolean): void;
}

export interface LockConnectionPool {
  connect(): Promise<LockConnection>;
}

/**
 * Runs `fn` only if this process gets the Postgres advisory lock `lockKey`,
 * and skips it (without error) if another connection holds it. See ADR-0008.
 *
 * A session-level advisory lock belongs to the connection that took it: only
 * that connection can release it. So one connection is reserved from the pool
 * for the whole run. Taking and releasing the lock through ordinary pooled
 * queries can use two different connections, which leaves the lock held and
 * every later run skipped until that connection happens to close.
 */
export async function withAdvisoryLock(
  pool: LockConnectionPool,
  lockKey: bigint,
  fn: () => Promise<void>,
): Promise<void> {
  const connection = await pool.connect();
  // While a connection is checked out the pool does not listen for its
  // errors, and an unhandled 'error' event would crash the process. Losing
  // the connection surfaces below, when the unlock query fails.
  const ignoreError = (): void => {};
  connection.on('error', ignoreError);

  let clean = false;
  try {
    const { rows } = await connection.query('SELECT pg_try_advisory_lock($1) AS locked', [
      lockKey.toString(),
    ]);
    if (rows[0]?.locked !== true) {
      clean = true;
      return;
    }
    try {
      await fn();
    } finally {
      clean = await connection.query('SELECT pg_advisory_unlock($1)', [lockKey.toString()]).then(
        () => true,
        () => false,
      );
    }
  } finally {
    connection.off('error', ignoreError);
    // Closing the connection makes Postgres drop any lock it still holds.
    connection.release(!clean);
  }
}
