import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { db, pool } from './client.js';

export async function runMigrations() {
  console.log('Running database migrations from ./server/db/migrations...');
  await migrate(db, { migrationsFolder: './server/db/migrations' });
  console.log('Migrations applied successfully.');
}

// Allow direct execution via tsx server/db/migrate.ts
if (process.argv[1] && process.argv[1].includes('migrate')) {
  runMigrations()
    .then(async () => {
      await pool.end();
      process.exit(0);
    })
    .catch(async (err) => {
      console.error('Migration failed:', err);
      await pool.end();
      process.exit(1);
    });
}
