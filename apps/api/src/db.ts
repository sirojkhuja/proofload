import type { BetterAuthOptions } from 'better-auth';
import { getMigrations } from 'better-auth/db/migration';
import { sql, type Kysely } from 'kysely';

export interface Tables {
  user: { id: string; name: string; email: string };
  /** One draft, attempt or finished lesson. Its content is only read by the learner's browser. */
  item: {
    userId: string;
    id: string;
    /** When the learner changed it, as an ISO time in UTC. */
    changedAt: string;
    /** Counts up for each user, so a browser can ask for everything after what it has. */
    revision: number;
    /** JSON, or null when the item was deleted. */
    data: string | null;
  };
  revision: { userId: string; value: number };
}
export type Db = Kysely<Tables>;

/** Creates missing tables and columns. Safe to run again. */
export async function migrate(db: Db, options: BetterAuthOptions): Promise<void> {
  await (await getMigrations(options)).runMigrations();
  await sql`
    create table if not exists "revision" (
      "userId" text primary key references "user" ("id") on delete cascade,
      "value" integer not null
    )`.execute(db);
  await sql`
    create table if not exists "item" (
      "userId" text not null references "user" ("id") on delete cascade,
      "id" text not null,
      "changedAt" text collate "C" not null,
      "revision" integer not null,
      "data" text,
      primary key ("userId", "id")
    )`.execute(db);
  await sql`
    create index if not exists "item_by_revision" on "item" ("userId", "revision")`.execute(db);
}
