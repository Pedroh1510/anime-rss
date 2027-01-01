export interface DatabaseConnection {
  /** libpq variables, for pg_dump. */
  environment: Record<string, string>
  schema: string
  /** The password as written in the URL and as decoded: neither may reach the log. */
  secrets: string[]
}

function parseUrl(databaseUrl: string | undefined): URL {
  try {
    return new URL(databaseUrl ?? '')
  } catch {
    // The original error carries the URL, password included.
    throw new Error('DATABASE_URL is missing or is not a valid URL')
  }
}

/**
 * Splits the URL Prisma uses, whose parameters libpq would refuse, into what pg_dump needs.
 * @example parseDatabaseUrl('postgresql://user:pass@db:5432/app').environment.PGHOST // 'db'
 */
export function parseDatabaseUrl(databaseUrl: string | undefined): DatabaseConnection {
  const url = parseUrl(databaseUrl)
  const password = decodeURIComponent(url.password)
  const variables = {
    PGHOST: url.hostname,
    PGPORT: url.port,
    PGDATABASE: decodeURIComponent(url.pathname.slice(1)),
    PGUSER: decodeURIComponent(url.username),
    PGPASSWORD: password,
    PGSSLMODE: url.searchParams.get('sslmode'),
  }
  return {
    environment: Object.fromEntries(Object.entries(variables).filter(([, value]) => value)),
    schema: url.searchParams.get('schema') ?? 'public',
    secrets: [url.password, password],
  }
}
