export const BLOCK_KINDS = ["name", "phone", "email"] as const;
export type BlockKind = (typeof BLOCK_KINDS)[number];

export type BlockEntry = { kind: string; normalized: string };

export function isBlockKind(value: string): value is BlockKind {
  return (BLOCK_KINDS as readonly string[]).includes(value);
}

/** Turn admin/visitor input into a stable lookup key. Null = reject. */
export function normalizeBlockValue(kind: BlockKind, raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (kind === "email") {
    const email = trimmed.toLowerCase();
    if (!email.includes("@") || email.length < 5) return null;
    return email;
  }

  if (kind === "phone") {
    let digits = trimmed.replace(/\D/g, "");
    if (!digits) return null;
    if (digits.length === 11 && digits.startsWith("1")) digits = digits.slice(1);
    if (digits.length < 7 || digits.length > 15) return null;
    return digits.length >= 10 ? digits.slice(-10) : digits;
  }

  const name = trimmed.toLowerCase().replace(/\s+/g, " ");
  if (name.length < 2) return null;
  return name;
}

export function contactBlockKeys(input: {
  name?: string | null;
  phone?: string | null;
  email?: string | null;
}): { kind: BlockKind; normalized: string }[] {
  return submissionBlockKeys(input);
}

const DATE_PREFIX = /^\d{4}-\d{2}-\d{2}/;

/** A phone answer, not a sentence or a date that happens to contain digits. */
export function isPhoneLike(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed || DATE_PREFIX.test(trimmed)) return false;
  const digits = trimmed.replace(/\D/g, "");
  if (digits.length < 7 || digits.length > 15) return false;
  const compact = trimmed.replace(/[\s().+\-]/g, "");
  return compact.length > 0 && digits.length / compact.length >= 0.8;
}

/**
 * Keys to check against the blocklist. Includes the mapped lead columns and
 * every chat answer, so an unmapped phone or email step still blocks.
 */
export function submissionBlockKeys(input: {
  name?: string | null;
  phone?: string | null;
  email?: string | null;
  answers?: Record<string, unknown> | null;
}): { kind: BlockKind; normalized: string }[] {
  const seen = new Set<string>();
  const keys: { kind: BlockKind; normalized: string }[] = [];
  const add = (kind: BlockKind, raw: string | null | undefined) => {
    if (!raw) return;
    const normalized = normalizeBlockValue(kind, raw);
    if (!normalized) return;
    const id = `${kind}:${normalized}`;
    if (seen.has(id)) return;
    seen.add(id);
    keys.push({ kind, normalized });
  };

  add("name", input.name);
  add("phone", input.phone);
  add("email", input.email);

  const answers = input.answers;
  if (answers && typeof answers === "object") {
    for (const value of Object.values(answers)) {
      if (typeof value !== "string") continue;
      const text = value.trim();
      if (!text) continue;
      if (text.includes("@")) add("email", text);
      if (isPhoneLike(text)) add("phone", text);
      else if (!text.includes("@") && text.length <= 200) add("name", text);
    }
  }
  return keys;
}

export function matchesBlocklist(
  entries: BlockEntry[],
  input: {
    name?: string | null;
    phone?: string | null;
    email?: string | null;
    answers?: Record<string, unknown> | null;
  }
): boolean {
  const keys = submissionBlockKeys(input);
  if (!keys.length || !entries.length) return false;
  return keys.some((key) =>
    entries.some((entry) => entry.kind === key.kind && entry.normalized === key.normalized)
  );
}
