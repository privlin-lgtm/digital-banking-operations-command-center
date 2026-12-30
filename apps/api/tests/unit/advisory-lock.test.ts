import { describe, expect, it } from 'vitest';
import { withAdvisoryLock } from '../../src/lib/advisory-lock.js';
import { FakeLockConnectionPool } from '../fakes/fake-lock-connection-pool.js';

const KEY = 42n;

describe('withAdvisoryLock', () => {
  it('holds the lock while the work runs and releases it afterwards', async () => {
    const pool = new FakeLockConnectionPool();
    let heldDuringWork = false;
    await withAdvisoryLock(pool, KEY, async () => {
      heldDuringWork = pool.heldBy.has('42');
    });
    expect(heldDuringWork).toBe(true);
    expect(pool.heldBy.size).toBe(0);
    expect(pool.idle).toHaveLength(2);
  });

  it('runs every time, not just the first', async () => {
    const pool = new FakeLockConnectionPool(3);
    let runs = 0;
    for (let i = 0; i < 5; i += 1) {
      await withAdvisoryLock(pool, KEY, async () => {
        runs += 1;
      });
    }
    expect(runs).toBe(5);
  });

  it('skips the work while another connection holds the lock', async () => {
    const pool = new FakeLockConnectionPool();
    let innerRan = false;
    await withAdvisoryLock(pool, KEY, () =>
      withAdvisoryLock(pool, KEY, async () => {
        innerRan = true;
      }),
    );
    expect(innerRan).toBe(false);
    expect(pool.idle).toHaveLength(2);
    expect(pool.destroyed).toBe(0);
  });

  it('releases the lock and passes the error on when the work fails', async () => {
    const pool = new FakeLockConnectionPool();
    await expect(
      withAdvisoryLock(pool, KEY, () => Promise.reject(new Error('tick failed'))),
    ).rejects.toThrow('tick failed');
    expect(pool.heldBy.size).toBe(0);
    expect(pool.idle).toHaveLength(2);
  });

  it('closes the connection if the release fails, so the lock cannot be left held', async () => {
    const pool = new FakeLockConnectionPool();
    pool.idle[0]!.failUnlock = true;
    await withAdvisoryLock(pool, KEY, () => Promise.resolve());
    expect(pool.destroyed).toBe(1);
    expect(pool.heldBy.size).toBe(0);
  });

  it('listens for connection errors only while it holds the connection', async () => {
    const pool = new FakeLockConnectionPool(1);
    const connection = pool.idle[0]!;
    let listening = 0;
    await withAdvisoryLock(pool, KEY, async () => {
      listening = connection.errorListeners.size;
    });
    expect(listening).toBe(1);
    expect(connection.errorListeners.size).toBe(0);
  });
});
