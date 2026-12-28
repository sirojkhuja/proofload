import { sql } from 'kysely';
import { z } from 'zod';
import type { Db } from './db.ts';

export const LIMITS = {
  /** Vercel refuses requests and answers over 4.5 MB. A revision is never larger than a request. */
  requestBytes: 4_000_000,
  answerBytes: 3_000_000,
  itemBytes: 1_000_000,
  itemsPerRequest: 500,
  itemsPerUser: 3_000,
  bytesPerUser: 30_000_000,
} as const;

const itemSchema = z.object({
  id: z.string().regex(/^(draft|attempt|done):[A-Za-z0-9:_-]{1,120}$/),
  changedAt: z.iso.datetime(),
  /** JSON, or null when the item was deleted. */
  data: z.string().max(LIMITS.itemBytes).nullable(),
});
export const syncRequestSchema = z.object({
  /** The account this browser's work belongs to. Another tab may have signed in to another one. */
  user: z.string(),
  /** The last revision this browser has seen. Zero asks for everything. */
  since: z.number().int().min(0),
  changes: z.array(itemSchema).max(LIMITS.itemsPerRequest),
});
export type SyncItem = z.infer<typeof itemSchema>;
export type SyncRequest = z.infer<typeof syncRequestSchema>;
export interface SyncResponse {
  revision: number;
  changes: SyncItem[];
  /** Whether to ask again for the rest. */
  more: boolean;
}

export class AccountFull extends Error {}

/** Saves the changes of one browser and returns what other browsers changed. The latest change wins. */
export async function sync(
  db: Db,
  userId: string,
  { since, changes }: Pick<SyncRequest, 'since' | 'changes'>,
): Promise<SyncResponse> {
  const saved = changes.length > 0 ? await save(db, userId, changes) : new Set<string>();

  // Take whole revisions only, so the browser can continue after the last one.
  const { rows: revisions } = await sql<{ revision: number; total: string }>`
    select "revision",
      sum(sum(octet_length(coalesce("data", '')) + 200)) over (order by "revision") as "total"
    from "item" where "userId" = ${userId} and "revision" > ${since}
    group by "revision" order by "revision"`.execute(db);
  const taken = revisions.filter((r, i) => i === 0 || Number(r.total) < LIMITS.answerBytes);
  const last = taken.at(-1)?.revision;
  if (last === undefined) return { revision: since, changes: [], more: false };
  const found = await db
    .selectFrom('item')
    .select(['id', 'changedAt', 'data', 'revision'])
    .where('userId', '=', userId)
    .where('revision', '>', since)
    .where('revision', '<=', last)
    .orderBy('id')
    .execute();
  return {
    revision: last,
    changes: found
      .filter((item) => !saved.has(`${item.id} ${item.changedAt}`))
      .map(({ id, changedAt, data }) => ({ id, changedAt, data })),
    more: taken.length < revisions.length,
  };
}

/** Returns what was saved. An item with a later change on the server is left alone. */
async function save(db: Db, userId: string, changes: SyncItem[]): Promise<Set<string>> {
  const now = new Date().toISOString();
  // One entry per item, and no times in the future: those would win over every later change.
  const items = new Map<string, SyncItem>();
  for (const change of changes) {
    const time = new Date(change.changedAt).toISOString();
    items.set(change.id, { ...change, changedAt: time < now ? time : now });
  }
  return db.transaction().execute(async (tx) => {
    // This row also makes changes of the same user wait for each other.
    const { value: revision } = await tx
      .insertInto('revision')
      .values({ userId, value: 1 })
      .onConflict((c) =>
        c.column('userId').doUpdateSet({ value: sql<number>`"revision"."value" + 1` }),
      )
      .returning('value')
      .executeTakeFirstOrThrow();
    const saved = await tx
      .insertInto('item')
      .values([...items.values()].map((item) => ({ ...item, userId, revision })))
      .onConflict((c) =>
        c
          .columns(['userId', 'id'])
          .doUpdateSet((e) => ({
            changedAt: e.ref('excluded.changedAt'),
            revision: e.ref('excluded.revision'),
            data: e.ref('excluded.data'),
          }))
          .whereRef('excluded.changedAt', '>', 'item.changedAt'),
      )
      .returning(['id', 'changedAt'])
      .execute();
    const { rows } = await sql<{ items: string; bytes: string | null }>`
      select count(*) as "items", sum(octet_length("data")) as "bytes"
      from "item" where "userId" = ${userId}`.execute(tx);
    const [total] = rows;
    if (Number(total.items) > LIMITS.itemsPerUser || Number(total.bytes) > LIMITS.bytesPerUser) {
      throw new AccountFull();
    }
    return new Set(saved.map((s) => `${s.id} ${s.changedAt}`));
  });
}
