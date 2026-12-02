"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import DocBlockEditor from "../../_components/Docs/DocBlockEditor";
import DocCollab from "../../_components/Docs/DocCollab";
import SyncedBlocks from "../../_components/Docs/SyncedBlocks";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import WidgetHeader from "../../_components/SubNavBar/WidgetHeader";
import { ShellBreadcrumbs, WorkspaceBadgeIcon } from "../../_components/ShellStates/ShellBreadcrumbs";
import useGetCurrentWorkspace from "@/hooks/useGetCurrentWorkspace";
import { useGetWorkspaceById } from "@/hooks/useGetWorkspaceById";
import { useCurrentAuthUser } from "@/hooks/useCurrentAuthUser";
import { docMatchesSearch } from "@/lib/docs/access";
import {
  DocRecord,
  createDoc,
  createDocFromTemplate,
  createDocPage,
  currentDocAccess,
  deleteDoc,
  grantDocAccess,
  issueDocShare,
  listDocPages,
  listDocText,
  listDocs,
  loadNotepad,
  revokeDocShare,
  saveDocTemplate,
  saveNotepad,
  savePageVersion,
  signedDocCover,
  updateDoc,
  updateDocPage,
  uploadDocCover,
} from "@/lib/supabase/docs";

type FilterId = "all" | "mine" | "private" | "wiki" | "meeting";

export default function DocsPage() {
  const params = useParams();
  const { workspaceId: activeWorkspaceId } = useGetCurrentWorkspace();
  const workspaceId = (typeof params?.id === "string" && params.id) || activeWorkspaceId || "";
  const requestedDoc = useSearchParams().get("doc") || "";
  const { data: workspace } = useGetWorkspaceById(workspaceId);
  const { userId } = useCurrentAuthUser();
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<FilterId>("all");
  const [search, setSearch] = useState("");
  const [tag, setTag] = useState("");
  const [title, setTitle] = useState("");
  const [selectedId, setSelectedId] = useState(requestedDoc);
  const [pageId, setPageId] = useState("");
  const [pageTitle, setPageTitle] = useState("");
  const [body, setBody] = useState("");
  const bodyRef = useRef(body);
  const writeBody = (value: string) => {
    bodyRef.current = value;
    setBody(value);
  };
  const [grantUser, setGrantUser] = useState("");
  const [grantAccess, setGrantAccess] = useState<"view" | "comment" | "edit">("view");
  const [notice, setNotice] = useState("");
  const [createError, setCreateError] = useState("");
  const startDoc = () => {
    if (!workspaceId) {
      setCreateError("Choose a workspace before creating a doc.");
      return;
    }
    void createDoc(workspaceId, title.trim() || "Untitled").then((doc) => {
      setTitle("");
      setSelectedId(doc.id);
      setCreateError("");
      return refreshDocs();
    }).catch((caught) => {
      setCreateError(caught instanceof Error ? caught.message : "Could not create the doc.");
      return refreshDocs();
    });
  };
  const [note, setNote] = useState("");
  const noteDirty = useRef(false);
  const [coverUrl, setCoverUrl] = useState("");

  const docs = useQuery({
    queryKey: ["docs", workspaceId],
    queryFn: () => listDocs(workspaceId),
    enabled: Boolean(workspaceId),
  });
  const pages = useQuery({
    queryKey: ["docPages", selectedId],
    queryFn: () => listDocPages(selectedId),
    enabled: Boolean(selectedId),
  });
  const noteQuery = useQuery({
    queryKey: ["notepad", workspaceId, userId],
    queryFn: () => loadNotepad(workspaceId),
    enabled: Boolean(workspaceId && userId),
  });
  useEffect(() => {
    if (noteQuery.data !== undefined && !noteDirty.current) setNote(noteQuery.data);
  }, [noteQuery.data]);

  const textQuery = useQuery({
    queryKey: ["docText", workspaceId, search],
    queryFn: () => listDocText(workspaceId),
    enabled: Boolean(workspaceId && search.trim()),
  });
  const access = useQuery({
    queryKey: ["docAccess", selectedId],
    queryFn: () => currentDocAccess(selectedId),
    enabled: Boolean(selectedId),
  });
  const selected = (docs.data ?? []).find((doc) => doc.id === selectedId) ?? null;
  const selectedPage = (pages.data ?? []).find((page) => page.id === pageId) ?? pages.data?.[0] ?? null;
  useEffect(() => {
    if (!selectedPage) return;
    setPageId(selectedPage.id);
    setPageTitle(selectedPage.title);
    writeBody(selectedPage.bodyText);
  }, [selectedPage?.id, selectedPage?.title, selectedPage?.bodyText]);
  useEffect(() => {
    if (!selected?.coverPath) {
      setCoverUrl("");
      return;
    }
    void signedDocCover(selected.coverPath).then(setCoverUrl).catch(() => setCoverUrl(""));
  }, [selected?.coverPath]);

  const pageText = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const row of textQuery.data ?? []) {
      map.set(row.docId, [...(map.get(row.docId) ?? []), row.text]);
    }
    return map;
  }, [textQuery.data]);
  const visible = (docs.data ?? []).filter((doc) => {
    if (doc.isTemplate) return false;
    if (filter === "mine" && doc.createdBy !== userId) return false;
    if (filter === "private" && doc.visibility !== "private") return false;
    if (filter === "wiki" && doc.kind !== "wiki") return false;
    if (filter === "meeting" && doc.kind !== "meeting_notes") return false;
    if (tag && !doc.tags.some((item) => item.toLowerCase().includes(tag.toLowerCase()))) return false;
    const texts = pageText.get(doc.id) ?? (selected?.id === doc.id ? (pages.data ?? []).map((page) => `${page.title} ${page.bodyText}`) : []);
    return docMatchesSearch(doc.title, texts, search);
  });
  const templates = (docs.data ?? []).filter((doc) => doc.isTemplate);
  const canEdit = access.data === "edit";
  const canComment = access.data === "comment" || access.data === "edit";

  const refreshDocs = () => queryClient.invalidateQueries({ queryKey: ["docs", workspaceId] });
  const refreshPages = () => queryClient.invalidateQueries({ queryKey: ["docPages", selectedId] });

  return (
    <div className="flex min-w-0 flex-1 flex-col bg-cu-page">
      <WidgetHeader>
        <ShellBreadcrumbs
          items={[
            { label: workspace?.name || "Workspace", href: workspaceId ? `/${workspaceId}/home` : "/", icon: <WorkspaceBadgeIcon name={workspace?.name} /> },
            { label: "Docs" },
          ]}
        />
      </WidgetHeader>
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-semibold">Docs</h1>
          <form className="flex min-w-0 flex-1 items-center justify-end gap-2 sm:max-w-md" onSubmit={(event) => {
            event.preventDefault();
            startDoc();
          }}>
            <input data-testid="docs-title" aria-label="New doc title" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Name (optional)" className="h-9 min-w-0 flex-1 rounded border border-cu-border px-2 text-sm" />
            <button type="submit" data-testid="docs-create" className="h-9 shrink-0 rounded bg-cu-accent px-3 text-sm font-semibold text-white">New Doc</button>
          </form>
        </div>
        {createError ? <p data-testid="docs-error" className="rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{createError}</p> : null}
        <section className="space-y-3">
          <input data-testid="docs-search" aria-label="Search docs" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search docs" className="h-9 w-full rounded border border-cu-border px-2 text-sm" />
          <div className="flex flex-wrap gap-1">
            {([
              ["all", "All"],
              ["mine", "My docs"],
              ["private", "Private"],
              ["wiki", "Wikis"],
              ["meeting", "Meeting notes"],
            ] as const).map(([id, label]) => (
              <button key={id} type="button" data-testid={`docs-filter-${id}`} className={`rounded-full px-3 py-1 text-xs ${filter === id ? "bg-cu-accent text-white" : "border border-cu-border"}`} onClick={() => setFilter(id)}>{label}</button>
            ))}
          </div>
          <input data-testid="docs-tag" aria-label="Tag filter" value={tag} onChange={(event) => setTag(event.target.value)} placeholder="Tag" className="h-8 w-full max-w-xs rounded border border-cu-border px-2 text-xs" />
          {visible.length === 0 ? (
            <div className="rounded-lg border border-dashed border-cu-border bg-cu-surface p-8 text-center">
              <p className="text-sm text-cu-text-secondary">No docs yet.</p>
              <button type="button" className="mt-3 h-9 rounded bg-cu-accent px-3 text-sm font-semibold text-white" onClick={startDoc}>New Doc</button>
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {visible.map((doc) => (
                <DocCard key={doc.id} doc={doc} selected={doc.id === selectedId} onOpen={() => setSelectedId(doc.id)} />
              ))}
            </div>
          )}
          {templates.length > 0 ? <p className="text-xs text-cu-text-muted">Templates</p> : null}
          {templates.map((doc) => (
            <button key={doc.id} type="button" data-testid="docs-template" className="block text-xs text-cu-text-secondary" onClick={() => void createDocFromTemplate(doc.id).then((created) => { setSelectedId(created.id); return refreshDocs(); }).catch((caught) => setNotice(caught instanceof Error ? caught.message : "Could not use the template."))}>
              Use {doc.title}
            </button>
          ))}
        </section>
        <section className="space-y-3 rounded-lg border border-cu-border bg-cu-surface p-3">
          {selected ? (
            <DocEditor
              doc={selected}
              pages={pages.data ?? []}
              pageId={selectedPage?.id ?? ""}
              pageTitle={pageTitle}
              body={body}
              canEdit={canEdit}
              canComment={canComment}
              workspaceId={workspaceId}
              docs={docs.data ?? []}
              coverUrl={coverUrl}
              grantUser={grantUser}
              grantAccess={grantAccess}
              notice={notice}
              onPageTitle={setPageTitle}
              onBody={writeBody}
              onGrantUser={setGrantUser}
              onGrantAccess={setGrantAccess}
              onSelectPage={(id) => {
                const page = (pages.data ?? []).find((item) => item.id === id);
                if (!page) return;
                setPageId(page.id);
                setPageTitle(page.title);
                setBody(page.bodyText);
              }}
              onRenameDoc={(next) => void updateDoc(selected.id, { title: next }).then(refreshDocs)}
              onDelete={() => void deleteDoc(selected.id).then(() => { setSelectedId(""); return refreshDocs(); })}
              onKind={(kind) => void updateDoc(selected.id, { kind }).then(refreshDocs)}
              onVisibility={(visibility) => void updateDoc(selected.id, { visibility }).then(refreshDocs)}
              onVerified={(wikiVerified) => void updateDoc(selected.id, { wikiVerified }).then(refreshDocs)}
              onTags={(tags) => void updateDoc(selected.id, { tags }).then(refreshDocs)}
              onAddPage={() => void createDocPage(selected.id, "Nested page", selectedPage?.id ?? null, (pages.data ?? []).length).then(refreshPages)}
              onSavePage={(value) => {
                if (!selectedPage || !canEdit) return;
                const next = value ?? bodyRef.current;
                void updateDocPage(selectedPage.id, { title: pageTitle, bodyText: next })
                  .then(() => savePageVersion(selectedPage.id, next))
                  .then(refreshPages)
                  .catch((caught) => setNotice(caught instanceof Error ? caught.message : "Could not save the page."));
              }}
              onReparent={(parentPageId) => selectedPage && void updateDocPage(selectedPage.id, { parentPageId }).then(refreshPages)}
              onMove={(direction) => {
                if (!selectedPage) return;
                const ordered = [...(pages.data ?? [])].sort((a, b) => a.position - b.position);
                const index = ordered.findIndex((page) => page.id === selectedPage.id);
                const swap = ordered[index + direction];
                if (!swap) return;
                void Promise.all([
                  updateDocPage(selectedPage.id, { position: swap.position }),
                  updateDocPage(swap.id, { position: selectedPage.position }),
                ]).then(refreshPages);
              }}
              onGrant={() => void grantDocAccess(selected.id, grantUser, grantAccess).then(() => setNotice("Permission saved"))}
              onShare={() => void issueDocShare(selected.id).then((token) => setNotice(`/share/doc/${token}`))}
              onRevoke={() => void revokeDocShare(selected.id).then(() => setNotice("Share revoked"))}
              onCover={(file) => void uploadDocCover(selected.id, file).then(() => refreshDocs())}
              onTemplate={() => void saveDocTemplate(selected, pages.data ?? []).then(() => refreshDocs())}
            />
          ) : <p className="text-sm text-cu-text-muted">Create a doc to see its pages.</p>}
          <label className="block text-xs text-cu-text-secondary">Notepad
            <textarea data-testid="notepad-body" aria-label="Notepad" value={note} onChange={(event) => { noteDirty.current = true; setNote(event.target.value); }} onBlur={(event) => { if (workspaceId) void saveNotepad(workspaceId, event.target.value); }} className="mt-1 h-24 w-full rounded border border-cu-border p-2 text-sm" />
          </label>
        </section>
      </div>
    </div>
  );
}

function DocEditor({
  doc, pages, pageId, pageTitle, body, canEdit, canComment, workspaceId, docs, coverUrl, grantUser, grantAccess, notice,
  onPageTitle, onBody, onGrantUser, onGrantAccess, onSelectPage, onRenameDoc, onDelete, onKind, onVisibility, onVerified, onTags, onAddPage, onSavePage, onReparent, onMove, onGrant, onShare, onRevoke, onCover, onTemplate,
}: {
  doc: DocRecord;
  pages: { id: string; title: string; parentPageId: string | null; position: number }[];
  pageId: string;
  pageTitle: string;
  body: string;
  canEdit: boolean;
  coverUrl: string;
  grantUser: string;
  grantAccess: "view" | "comment" | "edit";
  notice: string;
  onPageTitle: (value: string) => void;
  onBody: (value: string) => void;
  onGrantUser: (value: string) => void;
  onGrantAccess: (value: "view" | "comment" | "edit") => void;
  onSelectPage: (id: string) => void;
  onRenameDoc: (title: string) => void;
  onDelete: () => void;
  onKind: (kind: DocRecord["kind"]) => void;
  onVisibility: (visibility: DocRecord["visibility"]) => void;
  onVerified: (value: boolean) => void;
  onTags: (tags: string[]) => void;
  onAddPage: () => void;
  onSavePage: (value?: string) => void;
  canComment: boolean;
  workspaceId: string;
  docs: DocRecord[];
  onReparent: (parentPageId: string | null) => void;
  onMove: (direction: -1 | 1) => void;
  onGrant: () => void;
  onShare: () => void;
  onRevoke: () => void;
  onCover: (file: File) => void;
  onTemplate: () => void;
}) {
  return (
    <div className="space-y-2">
      <input data-testid="docs-rename" aria-label="Doc title" defaultValue={doc.title} key={doc.id} disabled={!canEdit} className="h-9 w-full rounded border border-cu-border px-2 text-lg" onBlur={(event) => onRenameDoc(event.target.value.trim() || doc.title)} />
      {coverUrl ? <img alt="" src={coverUrl} className="h-24 w-full rounded object-cover" /> : null}
      <div className="flex flex-wrap gap-1 text-xs">
        <select data-testid="docs-kind" aria-label="Doc kind" disabled={!canEdit} value={doc.kind} onChange={(event) => onKind(event.target.value as DocRecord["kind"])} className="h-8 rounded border border-cu-border">
          <option value="doc">Doc</option>
          <option value="wiki">Wiki</option>
          <option value="meeting_notes">Meeting notes</option>
        </select>
        <select data-testid="docs-visibility" aria-label="Doc visibility" disabled={!canEdit} value={doc.visibility} onChange={(event) => onVisibility(event.target.value as DocRecord["visibility"])} className="h-8 rounded border border-cu-border">
          <option value="private">Private</option>
          <option value="protected">Protected</option>
          <option value="public">Public</option>
        </select>
        {doc.kind === "wiki" ? <label className="flex items-center gap-1"><input data-testid="docs-verified" type="checkbox" disabled={!canEdit} checked={doc.wikiVerified} onChange={(event) => onVerified(event.target.checked)} />Verified</label> : null}
        <button type="button" disabled={!canEdit} onClick={onDelete}>Delete</button>
        <button type="button" data-testid="docs-template-save" disabled={!canEdit} onClick={onTemplate}>Save template</button>
        <button type="button" disabled={!canEdit} onClick={onShare}>Share</button>
        <button type="button" disabled={!canEdit} onClick={onRevoke}>Revoke</button>
        <label>Cover<input data-testid="docs-cover" type="file" accept="image/png,image/jpeg,image/gif,image/webp" disabled={!canEdit} className="ml-1" onChange={(event) => { const file = event.target.files?.[0]; if (file) onCover(file); }} /></label>
        <input data-testid="docs-tags" aria-label="Doc tags" disabled={!canEdit} defaultValue={doc.tags.join(", ")} className="h-8 rounded border border-cu-border px-2" onBlur={(event) => onTags(event.target.value.split(",").map((item) => item.trim()).filter(Boolean))} />
      </div>
      <div className="grid gap-3 lg:grid-cols-[220px_minmax(0,1fr)]">
        <aside className="space-y-1" data-testid="doc-tree">
          {pages.map((page) => (
            <button key={page.id} type="button" data-testid="doc-page" data-title={page.title} className={`block w-full rounded px-2 py-1 text-left text-sm ${page.id === pageId ? "bg-cu-accent-soft" : ""}`} onClick={() => onSelectPage(page.id)}>
              {page.parentPageId ? "↳ " : ""}{page.title}
            </button>
          ))}
          <button type="button" data-testid="doc-page-add" disabled={!canEdit} className="text-xs text-cu-accent" onClick={onAddPage}>Add page</button>
        </aside>
        <div className="min-w-0 space-y-2">
          <input data-testid="doc-page-title" aria-label="Page title" value={pageTitle} disabled={!canEdit} onChange={(event) => onPageTitle(event.target.value)} className="h-8 w-full rounded border border-cu-border px-2 text-sm" />
          <DocCollab key={pageId} pageId={pageId} workspaceId={workspaceId} canEdit={canEdit} docKind={doc.kind} />
          <SyncedBlocks key={`synced-${pageId}`} pageId={pageId} workspaceId={workspaceId} canEdit={canEdit} />
          <DocBlockEditor body={body} canEdit={canEdit} canComment={canComment} workspaceId={workspaceId} docId={doc.id} pageId={pageId} docs={docs} onBody={onBody} onSave={onSavePage} />
        </div>
      </div>
      <div className="flex flex-wrap gap-1 text-xs">
        <button type="button" data-testid="doc-page-save" disabled={!canEdit} onClick={() => onSavePage()}>Save page</button>
        <button type="button" data-testid="doc-page-up" disabled={!canEdit} onClick={() => onMove(-1)}>Move up</button>
        <button type="button" disabled={!canEdit} onClick={() => onMove(1)}>Move down</button>
        <select aria-label="Reparent page" disabled={!canEdit} value="" onChange={(event) => onReparent(event.target.value || null)} className="h-8 rounded border border-cu-border">
          <option value="">Reparent to root</option>
          {pages.filter((page) => page.id !== pageId).map((page) => <option key={page.id} value={page.id}>{page.title}</option>)}
        </select>
      </div>
      <div className="flex flex-wrap gap-1 text-xs">
        <input data-testid="docs-grant-user" aria-label="Grant user" value={grantUser} disabled={!canEdit} onChange={(event) => onGrantUser(event.target.value)} placeholder="User id" className="h-8 rounded border border-cu-border px-2" />
        <select data-testid="docs-grant-access" aria-label="Grant access" disabled={!canEdit} value={grantAccess} onChange={(event) => onGrantAccess(event.target.value as "view" | "comment" | "edit")} className="h-8 rounded border border-cu-border">
          <option value="view">View</option>
          <option value="comment">Comment</option>
          <option value="edit">Edit</option>
        </select>
        <button type="button" data-testid="docs-grant-save" disabled={!canEdit} onClick={onGrant}>Save permission</button>
      </div>
      {notice ? <p className="text-xs text-cu-text-muted">{notice}</p> : null}
    </div>
  );
}

function DocCard({ doc, selected, onOpen }: { doc: DocRecord; selected: boolean; onOpen: () => void }) {
  const [cover, setCover] = useState("");
  useEffect(() => {
    if (!doc.coverPath) {
      setCover("");
      return;
    }
    void signedDocCover(doc.coverPath).then(setCover).catch(() => setCover(""));
  }, [doc.coverPath]);
  const kind = doc.kind === "wiki" ? "Wiki" : doc.kind === "meeting_notes" ? "Meeting notes" : "Doc";
  const updated = doc.updatedAt ? new Date(doc.updatedAt).toLocaleString() : "";
  return (
    <button type="button" data-testid="docs-item" data-title={doc.title} onClick={onOpen} className={`overflow-hidden rounded-lg border text-left ${selected ? "border-cu-accent" : "border-cu-border"} bg-cu-surface`}>
      {cover ? <img alt="" src={cover} className="h-20 w-full object-cover" /> : <div data-testid="doc-card-cover" className="h-20 w-full bg-cu-accent-soft" />}
      <span className="block px-3 py-2">
        <span className="block text-sm font-semibold">
          {doc.title}
          {doc.kind === "wiki" && doc.wikiVerified ? " · Verified" : ""}
          {doc.kind === "meeting_notes" ? " · Notes" : ""}
        </span>
        <span className="mt-1 flex flex-wrap gap-2 text-xs text-cu-text-secondary">
          <span>{kind}</span>
          <time dateTime={doc.updatedAt}>{updated}</time>
        </span>
      </span>
    </button>
  );
}
