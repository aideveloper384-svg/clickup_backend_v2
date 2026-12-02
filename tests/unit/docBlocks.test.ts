import fs from "fs";
import { acceptDocument, blocksToHtml, blocksToMarkdown, blocksToPdf, linkPreview, mentionChoices, parseBlocks, slashBlock } from "@/lib/docs/blocks";

describe("doc blocks", () => {
  it("keeps a slash heading, rejects script, and exports the heading", () => {
    const heading = slashBlock("heading", "Launch");
    expect(heading).toEqual({ type: "heading", text: "Launch" });
    const stored = acceptDocument(JSON.stringify({ blocks: [heading] }));
    expect(stored.ok).toBe(true);
    if (!stored.ok) return;
    expect(parseBlocks(stored.body)[0]).toEqual({ type: "heading", text: "Launch" });
    expect(blocksToMarkdown(parseBlocks(stored.body))).toContain("# Launch");
    const pdf = Buffer.from(blocksToPdf("Launch", parseBlocks(stored.body))).toString("utf8");
    expect(pdf.startsWith("%PDF-1.4")).toBe(true);
    expect(pdf).toContain("Launch");
    expect(acceptDocument('<script>alert(1)</script>').ok).toBe(false);
    expect(linkPreview("https://example.com/plans")?.title).toBe("plans");
    expect(acceptDocument('<iframe src="https://example.com"></iframe>').ok).toBe(false);
  });

  it("round-trips every slash block", () => {
    const commands = ["heading", "bullet", "number", "check", "table", "columns", "callout", "code", "latex"] as const;
    const blocks = commands.map((command) => slashBlock(command, command));
    expect(blocks.every(Boolean)).toBe(true);
    const stored = acceptDocument(JSON.stringify({ blocks }));
    expect(stored.ok).toBe(true);
    if (!stored.ok) return;
    const parsed = parseBlocks(stored.body);
    expect(parsed.map((block) => block.type)).toEqual([...commands]);
    const markdown = blocksToMarkdown(parsed);
    expect(markdown).toContain("# heading");
    expect(markdown).toContain("- bullet");
    expect(markdown).toContain("1. number");
    expect(blocksToHtml(parsed)).toContain("<table>");
    expect(blocksToHtml(parsed)).not.toContain("<script");
  });

  it("reads user, task, and doc mentions back from the saved page", () => {
    const choices = mentionChoices("ada", [
      { id: "user-1", label: "Ada Lovelace" },
      { id: "user-2", label: "Grace Hopper" },
    ], [
      { id: "task-1", label: "Ship the plan" },
    ], [
      { id: "doc-1", label: "Ada notes" },
      { id: "doc-2", label: "Roadmap" },
    ]);
    expect(choices.users.map((person) => person.id)).toEqual(["user-1"]);
    expect(mentionChoices("ship", [], [{ id: "task-1", label: "Ship the plan" }], []).tasks).toEqual([{ id: "task-1", label: "Ship the plan" }]);
    expect(mentionChoices("roadmap", [], [], [{ id: "doc-2", label: "Roadmap" }]).docs).toEqual([{ id: "doc-2", label: "Roadmap" }]);
    const stored = acceptDocument(JSON.stringify({
      blocks: [
        { type: "mention", kind: "user", id: "user-1", label: "Ada Lovelace" },
        { type: "mention", kind: "task", id: "task-1", label: "Ship the plan" },
        { type: "mention", kind: "doc", id: "doc-1", label: "Ada notes" },
      ],
    }));
    expect(stored.ok).toBe(true);
    if (!stored.ok) return;
    expect(parseBlocks(stored.body)).toEqual([
      { type: "mention", kind: "user", id: "user-1", label: "Ada Lovelace" },
      { type: "mention", kind: "task", id: "task-1", label: "Ship the plan" },
      { type: "mention", kind: "doc", id: "doc-1", label: "Ada notes" },
    ]);
  });

  it("keeps the heading in a saved version row", () => {
    const stored = acceptDocument(JSON.stringify({ blocks: [slashBlock("heading", "Launch")] }));
    expect(stored.ok).toBe(true);
    if (!stored.ok) return;
    const version = { body_text: stored.body, created_by: "editor-1" };
    const readBack = parseBlocks(version.body_text);
    expect(readBack).toEqual([{ type: "heading", text: "Launch" }]);
    expect(version.created_by).toBe("editor-1");
  });

  it("print rules show the doc and leave the app shell hidden", () => {
    const css = fs.readFileSync("app/globals.css", "utf8");
    const start = css.indexOf("@media print");
    expect(start).toBeGreaterThan(-1);
    const print = css.slice(start);
    expect(print).toContain("body * { visibility: hidden; }");
    expect(print).toContain('[data-testid="doc-print"]');
    expect(print).toContain('[data-testid="doc-print"] *');
    expect(print.includes('[data-testid="app-shell"]')).toBe(false);
  });
});
