export function assertIsolatedTestDatabase(connectionString: string | undefined): void {
  if (!connectionString) throw new Error('Test DATABASE_URL is required');
  const url = new URL(connectionString);
  if (!['localhost', '127.0.0.1', 'db'].includes(url.hostname) || !/(?:_test|test_|audit)/i.test(url.pathname)) {
    throw new Error('Refusing to reset a database outside an isolated local test environment');
  }
}
