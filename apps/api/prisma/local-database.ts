const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

/**
 * Returns `url` if it points at a database on this machine, and throws
 * otherwise. Run before anything that deletes data in bulk.
 *
 * It checks the address only: a tunnel that forwards a local port to a
 * remote database still looks local.
 */
export function requireLocalDatabaseUrl(url: string | undefined): string {
  if (!url || !URL.canParse(url)) {
    throw new Error('Refusing to delete data: DATABASE_URL is missing or is not a valid URL.');
  }

  const { hostname, searchParams } = new URL(url);
  // A `host` parameter overrides the host in the address; a path is a local socket.
  const override = searchParams.getAll('host').filter((host) => !host.startsWith('/'));
  const remote = [hostname, ...override].find((host) => !LOCAL_HOSTS.has(host.toLowerCase()));
  if (remote !== undefined) {
    throw new Error(
      `Refusing to delete data: DATABASE_URL points at "${remote}", which is not on this machine.`,
    );
  }
  return url;
}
