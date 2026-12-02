export type MentionKind = "user" | "task" | "doc";

export type Mention = {
  kind: MentionKind;
  id: string;
  label: string;
};

const MENTION = /@\[(user|task|doc):([0-9a-f-]{36})(?::([^\]]*))?\]/gi;

export function mentionToken(mention: Mention) {
  const label = mention.label.replace(/[\[\]]/g, "").trim();
  return `@[${mention.kind}:${mention.id}${label ? `:${label}` : ""}]`;
}

export function parseMentions(input: string): Mention[] {
  const mentions: Mention[] = [];
  const text = String(input ?? "");
  for (const match of text.matchAll(MENTION)) {
    mentions.push({
      kind: match[1].toLowerCase() as MentionKind,
      id: match[2],
      label: (match[3] || match[1]).trim(),
    });
  }
  return mentions;
}

export function canScheduleComments(plan: string | null | undefined) {
  return plan === "unlimited" || plan === "business" || plan === "enterprise";
}
