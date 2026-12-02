const BLOCKED_TAG =
  /<\s*(script|style|iframe|object|embed|svg|link|meta|form|math)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi;
const BLOCKED_VOID =
  /<\s*(script|style|iframe|object|embed|svg|link|meta|form|math)\b[^>]*\/?\s*>/gi;
const EVENT_HANDLER = /\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi;
const DANGEROUS_URL =
  /\s(?:href|src|xlink:href)\s*=\s*("\s*(?:javascript|data):[^"]*"|'\s*(?:javascript|data):[^']*')/gi;

export function sanitizeRichText(input: string): string {
  let html = String(input ?? "");
  for (let pass = 0; pass < 3; pass += 1) {
    const next = html
      .replace(BLOCKED_TAG, "")
      .replace(BLOCKED_VOID, "")
      .replace(EVENT_HANDLER, "")
      .replace(DANGEROUS_URL, "");
    if (next === html) break;
    html = next;
  }
  return html;
}

export function plainTextFromHtml(input: string): string {
  return sanitizeRichText(input)
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}

function escapeText(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function renderCommentHtml(input: string): string {
  const clean = sanitizeRichText(input);
  return clean.replace(
    /@\[(user|task|doc):([0-9a-f-]{36})(?::([^\]]*))?\]/gi,
    (_match, kind: string, id: string, label?: string) => {
      const safeKind = kind.toLowerCase();
      const safeLabel = escapeText((label || safeKind).trim() || safeKind);
      return `<span class="mention-chip" data-mention="${safeKind}" data-id="${id}">@${safeLabel}</span>`;
    }
  );
}
