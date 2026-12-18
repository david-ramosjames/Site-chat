import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { submissionBlockKeys, type BlockKind } from "@/lib/blocklist";

type BlockKey = { kind: BlockKind | string; normalized: string };

export async function findBlockedMatch(
  clientId: string,
  input: {
    name?: string | null;
    phone?: string | null;
    email?: string | null;
    answers?: Record<string, unknown> | null;
  }
) {
  const keys = submissionBlockKeys(input);
  if (!keys.length) return null;
  return prisma.blockedLead.findFirst({
    where: { clientId, OR: keys },
    select: { id: true, kind: true, value: true },
  });
}

/** Existing leads for a newly blocked person stop counting (status spam). */
export async function markMatchingLeadsSpam(clientId: string, keys: BlockKey[]) {
  const parts: Prisma.Sql[] = [];
  for (const key of keys) {
    if (key.kind === "email") {
      parts.push(Prisma.sql`lower(trim(COALESCE(email, ''))) = ${key.normalized}`);
    } else if (key.kind === "phone") {
      parts.push(
        Prisma.sql`right(regexp_replace(COALESCE(phone, ''), '[^0-9]', '', 'g'), 10) = ${key.normalized}`
      );
    } else if (key.kind === "name") {
      parts.push(
        Prisma.sql`lower(regexp_replace(trim(COALESCE(name, '')), '\\s+', ' ', 'g')) = ${key.normalized}`
      );
    }
  }
  if (!parts.length) return;
  const whereOr = Prisma.join(parts, " OR ");
  await prisma.$executeRaw`
    UPDATE "Lead"
    SET status = 'spam', "updatedAt" = NOW()
    WHERE "clientId" = ${clientId}
      AND status <> 'spam'
      AND (${whereOr})
  `;
}
