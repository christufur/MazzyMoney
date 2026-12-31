// Direct Postgres access for the read queries that have to be fast. READ ONLY by convention:
// writes go through `prisma`, which is what tells the response cache that data changed.
//
// Prisma's DateTime columns are `timestamp` without a zone holding UTC. Queries here return dates
// as text (`iso()` / `::date::text`) and take them as text, so no driver or server time zone can shift them.
import { SQL } from 'bun';

/** Prisma's URL carries options (`?schema=public`) that Postgres itself does not know. */
const connectionString = (process.env.DATABASE_URL ?? '').replace(/\?.*$/, '');

export const sql = new SQL(connectionString, { max: 8, idleTimeout: 60 });

/** A Date as the UTC text a `timestamp` column compares against. */
export const ts = (date: Date) => date.toISOString().replace('Z', '');
