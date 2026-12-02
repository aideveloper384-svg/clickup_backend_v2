"use client";

import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { DocBlock, blocksToHtml, blocksToMarkdown, blocksToPdf, containsBlockedMarkup, linkPreview, mentionChoices, parseBlocks, serializeBlocks, slashBlock } from "@/lib/docs/blocks";
import { createClient } from "@/lib/supabase/client";
import { listWorkspaceProfiles } from "@/lib/supabase/data";
import { DocRecord, addInlineComment, createTaskFromDocSelection, listInlineComments } from "@/lib/supabase/docs";

const COMMANDS = ["heading", "bullet", "number", "check", "table", "columns", "callout", "code", "latex"] as const;

export default function DocBlockEditor({
  body,
  canEdit,
  canComment,
  workspaceId,
  docId,
  pageId,
  docs,
  onBody,
  onSave,
}: {
  body: string;
  canEdit: boolean;
  canComment: boolean;
  workspaceId: string;
  docId: string;
  pageId: string;
  docs: DocRecord[];
  onBody: (value: string) => void;
  onSave: (value: string) => void;
}) {
  const blocks = useMemo(() => parseBlocks(body), [body]);
  const [draft, setDraft] = useState("");
  const [mentionQuery, setMentionQuery] = useState("");
  const [comment, setComment] = useState("");
  const [selectionQuote, setSelectionQuote] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    const remember = () => {
      const selection = window.getSelection();
      const quote = selection?.toString().trim() ?? "";
      const node = selection?.anchorNode;
      const root = node instanceof Element ? node : node?.parentElement;
      if (quote && root?.closest("[data-testid='doc-print']")) setSelectionQuote(quote);
    };
    document.addEventListener("selectionchange", remember);
    return () => document.removeEventListener("selectionchange", remember);
  }, []);
  const people = useQuery({
    queryKey: ["docMentionPeople", workspaceId],
    queryFn: () => listWorkspaceProfiles(workspaceId),
    enabled: Boolean(workspaceId && mentionQuery),
  });
  const tasks = useQuery({
    queryKey: ["docMentionTasks", workspaceId, mentionQuery],
    queryFn: async () => {
      const supabase = createClient();
      const { data: spaces, error: spaceError } = await supabase.from("spaces").select("id").eq("workspace_id", workspaceId);
      if (spaceError) throw new Error(spaceError.message);
      const spaceIds = (spaces ?? []).map((space) => String(space.id));
      if (spaceIds.length === 0) return [];
      const { data: lists, error: listError } = await supabase.from("lists").select("id").in("space_id", spaceIds);
      if (listError) throw new Error(listError.message);
      const listIds = (lists ?? []).map((list) => String(list.id));
      if (listIds.length === 0) return [];
      const needle = mentionQuery.replace(/[%_,]/g, "");
      const { data, error: taskError } = await supabase
        .from("tasks")
        .select("id, task_name")
        .in("list_id", listIds)
        .is("deleted_at", null)
        .ilike("task_name", `%${needle}%`)
        .limit(8);
      if (taskError) throw new Error(taskError.message);
      return data ?? [];
    },
    enabled: Boolean(workspaceId && mentionQuery),
  });
  const comments = useQuery({
    queryKey: ["docInlineComments", pageId],
    queryFn: () => listInlineComments(pageId),
    enabled: Boolean(pageId),
  });

  const commit = (next: DocBlock[]) => {
    const stored = serializeBlocks(next);
    onBody(stored);
    onSave(stored);
  };

  const insert = (block: DocBlock) => {
    if (!canEdit) return;
    commit([...blocks, block]);
    setDraft("");
    setMentionQuery("");
  };

  const download = (filename: string, content: Blob) => {
    const url = URL.createObjectURL(content);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  };
  const quotes = (comments.data ?? []).map((item) => item.quote);
  const selectedText = () => selectionQuote || window.getSelection()?.toString().trim() || "";
  const choices = mentionChoices(
    mentionQuery,
    (people.data ?? []).map((person) => ({ id: person.id, label: person.signUpFullName || person.signUpEmail })),
    (tasks.data ?? []).map((task) => ({ id: String(task.id), label: String(task.task_name) })),
    docs.map((doc) => ({ id: doc.id, label: doc.title })),
  );

  return (
    <div className="space-y-2">
      <div data-testid="doc-print" className="space-y-2">
        {blocks.map((block, index) => (
          <BlockView key={`${block.type}-${index}`} block={block} quotes={quotes} />
        ))}
      </div>
      <input
        data-testid="doc-page-body"
        aria-label="Page body"
        value={draft}
        disabled={!canEdit}
        placeholder="Type / for blocks or @ to mention"
        className="h-9 w-full rounded border border-cu-border px-2 text-sm"
        onChange={(event) => {
          const value = event.target.value;
          setDraft(value);
          setMentionQuery(value.startsWith("@") ? value.slice(1) : "");
        }}
        onPaste={(event) => {
          const pasted = event.clipboardData.getData("text");
          const preview = linkPreview(pasted);
          if (!preview) return;
          event.preventDefault();
          insert({ type: "link", ...preview });
        }}
        onBlur={() => {
          if (!canEdit || !draft) return;
          if (containsBlockedMarkup(draft)) {
            setError("Script and iframe markup is not allowed.");
            return;
          }
          if (draft.startsWith("/") || draft.startsWith("@")) return;
          const preview = linkPreview(draft);
          if (preview) insert({ type: "link", ...preview });
          else insert({ type: "paragraph", text: draft });
        }}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || !canEdit) return;
          const command = draft.trim().replace(/^\//, "");
          const block = slashBlock(command);
          if (block) {
            event.preventDefault();
            insert(block);
          }
        }}
      />
      {draft.startsWith("/") ? (
        <div className="flex flex-wrap gap-1">
          {COMMANDS.filter((command) => command.startsWith(draft.slice(1)) || draft === "/").map((command) => (
            <button key={command} type="button" data-testid={`slash-${command}`} className="rounded border border-cu-border px-2 py-1 text-xs" onMouseDown={(event) => event.preventDefault()} onClick={() => { const block = slashBlock(command, command === "heading" ? "Heading" : ""); if (block) insert(block); }}>
              /{command}
            </button>
          ))}
        </div>
      ) : null}
      {mentionQuery ? (
        <div className="rounded border border-cu-border p-2 text-xs">
          {choices.users.map((person) => (
            <button key={person.id} type="button" data-testid="mention-user" data-id={person.id} onMouseDown={(event) => event.preventDefault()} onClick={() => insert({ type: "mention", kind: "user", id: person.id, label: person.label })}>{person.label}</button>
          ))}
          {choices.tasks.map((task) => (
            <button key={task.id} type="button" data-testid="mention-task" data-id={task.id} onMouseDown={(event) => event.preventDefault()} onClick={() => insert({ type: "mention", kind: "task", id: task.id, label: task.label })}>{task.label}</button>
          ))}
          {choices.docs.map((doc) => (
            <button key={doc.id} type="button" data-testid="mention-doc" data-id={doc.id} onMouseDown={(event) => event.preventDefault()} onClick={() => insert({ type: "mention", kind: "doc", id: doc.id, label: doc.label })}>{doc.label}</button>
          ))}
        </div>
      ) : null}
      <div className="flex flex-wrap gap-1 text-xs">
        <button type="button" data-testid="doc-comment-add" disabled={!canComment} onClick={() => {
          const quote = selectedText() || blockLabel(blocks[0] || { type: "paragraph", text: "" });
          if (!quote.trim() || !comment.trim()) return;
          void addInlineComment(pageId, quote, comment).then(() => {
            setComment("");
            return comments.refetch();
          }).catch((caught) => setError(caught instanceof Error ? caught.message : "Could not add the comment."));
        }}>Add comment</button>
        <input data-testid="doc-inline-comment" aria-label="Inline comment" value={comment} disabled={!canComment} onChange={(event) => setComment(event.target.value)} className="h-8 rounded border border-cu-border px-2" />
        <button type="button" data-testid="doc-convert-task" disabled={!canEdit} onClick={() => {
          const quote = selectedText() || blockLabel(blocks[0] || { type: "paragraph", text: "" });
          if (!quote.trim()) return;
          void createTaskFromDocSelection(workspaceId, docId, pageId, quote.trim()).catch((caught) => setError(caught instanceof Error ? caught.message : "Could not create the task."));
        }}>Convert to task</button>
        <button type="button" data-testid="doc-export-md" onClick={() => download("page.md", new Blob([blocksToMarkdown(blocks)], { type: "text/markdown" }))}>Markdown</button>
        <button type="button" data-testid="doc-export-html" onClick={() => download("page.html", new Blob([blocksToHtml(blocks)], { type: "text/html" }))}>HTML</button>
        <button type="button" data-testid="doc-export-pdf" onClick={() => download("page.pdf", new Blob([blocksToPdf(docs.find((doc) => doc.id === docId)?.title || "Doc", blocks)]))}>PDF</button>
        <button type="button" onClick={() => window.print()}>Print</button>
      </div>
      {(comments.data ?? []).map((item) => (
        <p key={item.id} data-testid="doc-inline-comment-item" className="text-xs text-cu-text-secondary">“{item.quote}” {item.body}</p>
      ))}
      {error ? <p className="text-xs text-red-600" role="alert">{error}</p> : null}
    </div>
  );
}

function BlockView({ block, quotes }: { block: DocBlock; quotes: string[] }) {
  if (block.type === "heading") return <h2 data-testid="doc-block-heading" className="text-xl font-semibold">{anchored(block.text || "Heading", quotes)}</h2>;
  if (block.type === "bullet") return <ul data-testid="doc-block-bullet" className="list-disc pl-5"><li>{anchored(block.text, quotes)}</li></ul>;
  if (block.type === "number") return <ol data-testid="doc-block-number" className="list-decimal pl-5"><li>{anchored(block.text, quotes)}</li></ol>;
  if (block.type === "check") return <label data-testid="doc-block-check" className="flex gap-2 text-sm"><input type="checkbox" checked={block.checked} readOnly />{anchored(block.text, quotes)}</label>;
  if (block.type === "table") return <table data-testid="doc-block-table" className="text-sm">{block.rows.map((row, index) => <tr key={index}>{row.map((cell, cellIndex) => <td key={cellIndex} className="border border-cu-border px-2">{anchored(cell, quotes)}</td>)}</tr>)}</table>;
  if (block.type === "columns") return <div data-testid="doc-block-columns" className="grid grid-cols-2 gap-2">{block.columns.map((column, index) => <p key={index} className="rounded border border-cu-border p-2 text-sm">{anchored(column, quotes)}</p>)}</div>;
  if (block.type === "callout") return <aside data-testid="doc-block-callout" className="rounded bg-cu-accent-soft p-2 text-sm">{anchored(block.text, quotes)}</aside>;
  if (block.type === "code") return <pre data-testid="doc-block-code" className="rounded bg-cu-page p-2 text-xs">{anchored(block.text, quotes)}</pre>;
  if (block.type === "latex") return <p data-testid="doc-block-latex" className="font-mono text-sm">{anchored(block.text, quotes)}</p>;
  if (block.type === "mention") return <span data-testid={`doc-mention-${block.kind}`} data-id={block.id} data-label={block.label}>@{block.label}</span>;
  if (block.type === "link") return <a data-testid="doc-link-preview" href={block.url} className="text-sm text-cu-accent">{block.title}</a>;
  return <p className="text-sm">{anchored(block.text, quotes)}</p>;
}

function anchored(text: string, quotes: string[]) {
  const quote = quotes.find((item) => item && text.includes(item));
  if (!quote) return text;
  const index = text.indexOf(quote);
  return <>{text.slice(0, index)}<mark data-testid="doc-comment-anchor">{quote}</mark>{text.slice(index + quote.length)}</>;
}

function blockLabel(block: DocBlock): string {
  if (block.type === "table") return block.rows.flat().join(" ");
  if (block.type === "columns") return block.columns.join(" ");
  if (block.type === "mention") return block.label;
  if (block.type === "link") return block.title;
  return block.text;
}
