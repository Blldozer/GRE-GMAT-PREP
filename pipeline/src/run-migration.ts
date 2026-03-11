import { readFileSync } from 'fs'
import { resolve } from 'path'
import postgres from 'postgres'
import dotenv from 'dotenv'

dotenv.config({ path: resolve(import.meta.dirname, '../../.env') })

// Connect via Supabase's Postgres connection pooler (port 6543)
// Connection string format: postgresql://postgres.[project-ref]:[password]@[host]:6543/postgres
const projectRef = 'rrxztyfzanxrphylsshx'
const dbPassword = process.env.SUPABASE_DB_PASSWORD

if (!dbPassword) {
  console.error('Missing SUPABASE_DB_PASSWORD in .env')
  console.error('Add it from: Supabase Dashboard → Settings → Database → Connection string')
  console.error('')
  console.error('Alternatively, paste the SQL directly in the Supabase Dashboard SQL Editor:')
  console.error(resolve(import.meta.dirname, '../../supabase/migrations/001_initial_schema.sql'))
  process.exit(1)
}

const sql = postgres(`postgresql://postgres:${dbPassword}@db.${projectRef}.supabase.co:5432/postgres`, {
  ssl: 'require',
  max: 1,
})

const migrationFile = process.argv[2] || '001_initial_schema.sql'
const migrationPath = resolve(import.meta.dirname, '../../supabase/migrations', migrationFile)
const migration = readFileSync(migrationPath, 'utf-8')

console.log('Running migration...')

try {
  await sql.unsafe(migration)
  console.log('✓ Migration completed successfully')

  // Verify tables were created
  const tables = await sql`
    SELECT table_name FROM information_schema.tables
    WHERE table_schema = 'public'
    ORDER BY table_name
  `
  console.log(`\nTables created (${tables.length}):`)
  for (const t of tables) {
    console.log(`  - ${t.table_name}`)
  }
} catch (err: any) {
  console.error('Migration failed:', err.message)
  if (err.message.includes('already exists')) {
    console.log('\nTables may already exist. Run with DROP TABLE IF EXISTS first, or check Supabase Dashboard.')
  }
  process.exit(1)
} finally {
  await sql.end()
}
