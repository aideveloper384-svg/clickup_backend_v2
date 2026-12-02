export type DocBlock =
  | { type: "paragraph" | "heading" | "bullet" | "number" | "callout" | "code" | "latex"; text: string }
  | { type: "check"; text: string; checked: boolean }
  | { type: "table"; rows: string[][] }
  | { type: "columns"; columns: string[] }
  | { type: "mention"; kind: "user" | "task" | "doc"; id: string; label: string }
  | { type: "link"; url: string; title: string };

const SLASH: Record<string, DocBlock["type"]> = {
  heading: "heading",
  bullet: "bullet",
  number: "number",
  check: "check",
  table: "table",
  columns: "columns",
  callout: "callout",
  code: "code",
  latex: "latex",
};

export function containsBlockedMarkup(value: string): boolean {
  return /<\s*script\b/i.test(value) || /<\s*iframe\b/i.test(value);
}

export function stripBlockedMarkup(value: string): string {
  return value
    .replace(/<\s*script\b[^>]*>[\s\S]*?<\s*\/\s*script\s*>/gi, "")
    .replace(/<\s*iframe\b[^>]*>[\s\S]*?<\s*\/\s*iframe\s*>/gi, "")
    .replace(/<\s*script\b[^>]*\/?\s*>/gi, "")
    .replace(/<\s*iframe\b[^>]*\/?\s*>/gi, "");
}

export function parseBlocks(raw: string): DocBlock[] {
  const text = String(raw ?? "").trim();
  if (!text) return [];
  if (text.startsWith("{")) {
    try {
      const parsed = JSON.parse(text) as { blocks?: DocBlock[] };
      if (Array.isArray(parsed.blocks)) return parsed.blocks.map(cleanBlock);
    } catch {
      /* plain text page */
    }
  }
  return [{ type: "paragraph", text: stripBlockedMarkup(text) }];
}

export function serializeBlocks(blocks: DocBlock[]): string {
  return JSON.stringify({ blocks: blocks.map(cleanBlock) });
}

export function acceptDocument(raw: string): { ok: true; body: string } | { ok: false; error: string } {
  if (containsBlockedMarkup(raw)) return { ok: false, error: "Script and iframe markup is not allowed." };
  const blocks = parseBlocks(raw).map(cleanBlock);
  const stored = serializeBlocks(blocks);
  if (containsBlockedMarkup(stored)) return { ok: false, error: "Script and iframe markup is not allowed." };
  return { ok: true, body: stored };
}

export function slashBlock(command: string, text = ""): DocBlock | null {
  const type = SLASH[command];
  if (!type) return null;
  if (type === "check") return { type: "check", text, checked: false };
  if (type === "table") return { type: "table", rows: [[text || "Cell", "Cell"], ["Cell", "Cell"]] };
  if (type === "columns") return { type: "columns", columns: [text || "Column", "Column"] };
  if (type === "heading" || type === "bullet" || type === "number" || type === "callout" || type === "code" || type === "latex") {
    return { type, text };
  }
  return null;
}

export function mentionChoices(
  query: string,
  people: { id: string; label: string }[],
  tasks: { id: string; label: string }[],
  docs: { id: string; label: string }[],
) {
  const needle = query.trim().toLowerCase();
  if (!needle) return { users: [], tasks: [], docs: [] };
  const matches = (label: string) => label.toLowerCase().includes(needle);
  return {
    users: people.filter((person) => matches(person.label)),
    tasks: tasks.filter((task) => matches(task.label)),
    docs: docs.filter((doc) => matches(doc.label)),
  };
}

export function linkPreview(url: string): { url: string; title: string } | null {
  if (!/^https:\/\//i.test(url.trim())) return null;
  try {
    const parsed = new URL(url.trim());
    const leaf = parsed.pathname.split("/").filter(Boolean).pop();
    return { url: parsed.toString(), title: decodeURIComponent(leaf || parsed.hostname) };
  } catch {
    return null;
  }
}

export function blocksToMarkdown(blocks: DocBlock[]): string {
  return blocks.map((block) => {
    if (block.type === "heading") return `# ${block.text}`;
    if (block.type === "bullet") return `- ${block.text}`;
    if (block.type === "number") return `1. ${block.text}`;
    if (block.type === "check") return `- [${block.checked ? "x" : " "}] ${block.text}`;
    if (block.type === "code") return "```\n" + block.text + "\n```";
    if (block.type === "latex") return `$$\n${block.text}\n$$`;
    if (block.type === "callout") return `> ${block.text}`;
    if (block.type === "table") return block.rows.map((row) => `| ${row.join(" | ")} |`).join("\n");
    if (block.type === "columns") return block.columns.join("\n\n");
    if (block.type === "mention") return `@${block.label}`;
    if (block.type === "link") return `[${block.title}](${block.url})`;
    return block.text;
  }).join("\n\n");
}

export function blocksToHtml(blocks: DocBlock[]): string {
  return blocks.map((block) => {
    const text = escapeHtml(blockText(block));
    if (block.type === "heading") return `<h1>${text}</h1>`;
    if (block.type === "bullet") return `<ul><li>${text}</li></ul>`;
    if (block.type === "number") return `<ol><li>${text}</li></ol>`;
    if (block.type === "code") return `<pre><code>${text}</code></pre>`;
    if (block.type === "latex") return `<p class="latex">${text}</p>`;
    if (block.type === "callout") return `<aside>${text}</aside>`;
    if (block.type === "table" && block.type === "table") {
      return `<table>${block.rows.map((row) => `<tr>${row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join("")}</tr>`).join("")}</table>`;
    }
    if (block.type === "columns") return `<div>${block.columns.map((column) => `<p>${escapeHtml(column)}</p>`).join("")}</div>`;
    if (block.type === "link") return `<a href="${escapeHtml(block.url)}">${escapeHtml(block.title)}</a>`;
    if (block.type === "mention") return `<span>@${escapeHtml(block.label)}</span>`;
    return `<p>${text}</p>`;
  }).join("");
}

export function blocksToPdf(title: string, blocks: DocBlock[]): Uint8Array {
  const lines = [title, ...blocks.map(blockText)].map(pdfEscape);
  const commands = ["BT", "/F1 12 Tf", "72 740 Td", ...lines.flatMap((line, index) => (index === 0 ? [`(${line}) Tj`] : ["0 -16 Td", `(${line}) Tj`])), "ET"].join("\n");
  const objects = [
    "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n",
    "2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n",
    "3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj\n",
    `4 0 obj << /Length ${commands.length} >> stream\n${commands}\nendstream endobj\n`,
    "5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n",
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  for (const object of objects) {
    offsets.push(pdf.length);
    pdf += object;
  }
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += "0000000000 65535 f \n";
  for (const offset of offsets.slice(1)) pdf += `${String(offset).padStart(10, "0")} 00000 n \n`;
  pdf += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  const bytes = new Uint8Array(pdf.length);
  for (let index = 0; index < pdf.length; index += 1) bytes[index] = pdf.charCodeAt(index) & 0xff;
  return bytes;
}

function blockText(block: DocBlock): string {
  if (block.type === "table") return block.rows.map((row) => row.join(" ")).join(" ");
  if (block.type === "columns") return block.columns.join(" ");
  if (block.type === "mention") return block.label;
  if (block.type === "link") return block.title;
  return block.text;
}

function cleanBlock(block: DocBlock): DocBlock {
  if (block.type === "table") return { type: "table", rows: block.rows.map((row) => row.map(stripBlockedMarkup)) };
  if (block.type === "columns") return { type: "columns", columns: block.columns.map(stripBlockedMarkup) };
  if (block.type === "mention") return { ...block, label: stripBlockedMarkup(block.label) };
  if (block.type === "link") return { ...block, title: stripBlockedMarkup(block.title), url: stripBlockedMarkup(block.url) };
  if (block.type === "check") return { ...block, text: stripBlockedMarkup(block.text) };
  return { ...block, text: stripBlockedMarkup(block.text) };
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char] || char));
}

function pdfEscape(value: string): string {
  return value.replace(/[()\\]/g, (char) => `\\${char}`).replace(/[^\x20-\x7E]/g, " ");
}
