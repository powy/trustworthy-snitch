import { eq } from 'drizzle-orm';
import type { Database } from '../../core/database/database.js';
import { sessions } from '../../db/schema.js';

export type NewSession = Readonly<{
  userId: string;
  tokenHash: Buffer;
  expiresAt: Date;
}>;

export type StoredSession = Readonly<{ userId: string; expiresAt: Date }>;

export async function insertSession(
  db: Database,
  session: NewSession,
): Promise<void> {
  await db.insert(sessions).values(session);
}

export async function findSessionByTokenHash(
  db: Database,
  tokenHash: Buffer,
): Promise<StoredSession | null> {
  const [row] = await db
    .select({ userId: sessions.userId, expiresAt: sessions.expiresAt })
    .from(sessions)
    .where(eq(sessions.tokenHash, tokenHash));
  return row ?? null;
}

export async function deleteSessionByTokenHash(
  db: Database,
  tokenHash: Buffer,
): Promise<void> {
  await db.delete(sessions).where(eq(sessions.tokenHash, tokenHash));
}
