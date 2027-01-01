import { parseDatabaseUrl } from './database-url'

describe('parseDatabaseUrl', () => {
  it('turns the Prisma URL into libpq variables, decoding what the URL escapes', () => {
    const { environment, schema } = parseDatabaseUrl('postgresql://us%40er:p%40ss%2Fword@db:5433/media%20db')

    expect(environment).toEqual({
      PGHOST: 'db',
      PGPORT: '5433',
      PGDATABASE: 'media db',
      PGUSER: 'us@er',
      PGPASSWORD: 'p@ss/word',
    })
    expect(schema).toBe('public')
  })

  it('leaves out what the URL does not have', () => {
    expect(parseDatabaseUrl('postgresql://db/app').environment).toEqual({ PGHOST: 'db', PGDATABASE: 'app' })
  })

  it('follows the schema and sslmode parameters and ignores the ones only Prisma knows', () => {
    const { environment, schema } = parseDatabaseUrl('postgres://db/app?schema=rss&sslmode=require&connection_limit=5')

    expect(schema).toBe('rss')
    expect(environment).toEqual({ PGHOST: 'db', PGDATABASE: 'app', PGSSLMODE: 'require' })
  })

  it('answers the password as written and as decoded, to keep both out of the log', () => {
    expect(parseDatabaseUrl('postgresql://u:p%40ss@db/app').secrets).toEqual(['p%40ss', 'p@ss'])
  })

  it.each([undefined, '', 'postgresql://u:s3cret@db:port/app'])('refuses %p without repeating it', (url) => {
    const parse = () => parseDatabaseUrl(url)

    expect(parse).toThrow('DATABASE_URL')
    expect(parse).not.toThrow('s3cret')
  })
})
