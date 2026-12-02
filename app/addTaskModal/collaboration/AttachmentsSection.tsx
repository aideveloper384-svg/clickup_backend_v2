"use client";

import { useState } from "react";
import { useParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { findTaskLocation } from "@/lib/supabase/data";
import { attachmentKind } from "@/lib/collaboration/files";
import {
  addAnnotation,
  createAttachmentSignedUrl,
  deleteTaskAttachment,
  listAnnotations,
  listAttachmentVersions,
  listAttachments,
  uploadTaskAttachment,
  type AttachmentRecord,
} from "@/lib/supabase/collaboration";

async function downloadAll(files: AttachmentRecord[]) {
  for (const file of files) {
    const url = await createAttachmentSignedUrl(file.storagePath);
    const response = await fetch(url);
    if (!response.ok) throw new Error("Could not download a file.");
    const blob = await response.blob();
    const objectUrl = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = objectUrl;
    anchor.download = file.fileName;
    anchor.click();
    URL.revokeObjectURL(objectUrl);
  }
}

function Preview({ file }: { file: AttachmentRecord }) {
  const kind = attachmentKind(file.mimeType);
  const { data: url } = useQuery({
    queryKey: ["signedFile", file.storagePath],
    queryFn: () => createAttachmentSignedUrl(file.storagePath),
  });
  const { data: text } = useQuery({
    queryKey: ["fileText", file.storagePath],
    queryFn: async () => {
      if (!url || kind !== "code") return "";
      const response = await fetch(url);
      return (await response.text()).slice(0, 8000);
    },
    enabled: Boolean(url) && kind === "code",
  });
  if (!url) return null;
  if (kind === "image") return <img src={url} alt={file.fileName} className="max-h-48 w-full rounded-md object-contain bg-gray-50" />;
  if (kind === "pdf") return <iframe title={file.fileName} src={url} className="h-56 w-full rounded-md border border-gray-200" />;
  if (kind === "video") return <video src={url} controls className="max-h-56 w-full rounded-md" />;
  if (kind === "code") return <pre className="max-h-48 overflow-auto rounded-md bg-gray-900 p-2 text-xs text-gray-100">{text}</pre>;
  return null;
}

export default function AttachmentsSection() {
  const params = useParams();
  const taskId = String(params.taskId ?? "");
  const queryClient = useQueryClient();
  const [error, setError] = useState("");
  const [dragging, setDragging] = useState(false);
  const [note, setNote] = useState("");
  const [page, setPage] = useState(1);
  const [pinTarget, setPinTarget] = useState<string | null>(null);
  const [openVersions, setOpenVersions] = useState<string | null>(null);

  const locationQuery = useQuery({
    queryKey: ["taskLocation", taskId],
    queryFn: () => findTaskLocation(taskId),
    enabled: Boolean(taskId),
  });
  const { data: files = [] } = useQuery({
    queryKey: ["taskAttachments", taskId],
    queryFn: () => listAttachments(taskId),
    enabled: Boolean(taskId),
  });
  const ids = files.map((file) => file.id);
  const { data: notes = [] } = useQuery({
    queryKey: ["taskAnnotations", taskId, ids.join(",")],
    queryFn: () => listAnnotations(ids),
    enabled: ids.length > 0,
  });
  const { data: versions = [] } = useQuery({
    queryKey: ["attachmentVersions", openVersions],
    queryFn: () => listAttachmentVersions(openVersions || ""),
    enabled: Boolean(openVersions),
  });

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ["taskAttachments", taskId] });
    await queryClient.invalidateQueries({ queryKey: ["taskAnnotations", taskId] });
    await queryClient.invalidateQueries({ queryKey: ["taskActivity", taskId] });
  };

  const upload = async (list: FileList | File[] | null) => {
    const file = list?.[0];
    if (!file || !locationQuery.data) return;
    setError("");
    try {
      await uploadTaskAttachment({
        workspaceId: locationQuery.data.workspaceId,
        taskId,
        file,
      });
      await refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Upload failed.");
    }
  };

  return (
    <section className="mb-10" aria-labelledby="attachments-heading">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <h2 id="attachments-heading" className="text-base font-semibold text-gray-900">Attachments</h2>
        <button
          type="button"
          data-testid="download-all"
          className="ml-auto rounded-md border border-gray-200 px-2 py-1 text-xs"
          onClick={() => void downloadAll(files).catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Download failed."))}
        >
          Download all
        </button>
      </div>
      <label
        data-testid="attachment-dropzone"
        className={`flex min-h-16 cursor-pointer items-center justify-center rounded-lg border border-dashed px-3 text-center text-xs text-gray-500 ${dragging ? "border-indigo-400 bg-indigo-50" : "border-gray-300"}`}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          void upload(event.dataTransfer.files);
        }}
      >
        Drop files here or browse. Images, PDF, video, and code up to 25 MB.
        <input
          data-testid="attachment-input"
          className="sr-only"
          type="file"
          onChange={(event) => void upload(event.target.files)}
        />
      </label>
      {error ? <p data-testid="attachment-error" className="mt-2 text-xs text-red-600" role="alert">{error}</p> : null}
      <ul className="mt-3 space-y-3">
        {files.map((file) => (
          <li key={file.id} data-testid="attachment-item" className="rounded-lg border border-gray-200 p-2">
            <div className="mb-2 flex flex-wrap items-center gap-2 text-sm">
              <span className="font-medium break-all">{file.fileName}</span>
              <span className="text-xs text-gray-500">v{file.version} · {Math.ceil(file.sizeBytes / 1024)} KB</span>
              <button type="button" className="text-xs text-indigo-700" onClick={() => void createAttachmentSignedUrl(file.storagePath).then((url) => window.open(url, "_blank", "noopener"))}>Open</button>
              <button type="button" className="text-xs text-gray-600" onClick={() => setOpenVersions(file.id)}>Versions</button>
              <button type="button" className="text-xs text-gray-600" onClick={() => setPinTarget(file.id)}>Proof</button>
              <button
                type="button"
                data-testid="attachment-delete"
                className="ml-auto text-xs text-red-600"
                onClick={() => void deleteTaskAttachment(file).then(refresh).catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Could not delete the file."))}
              >
                Delete
              </button>
            </div>
            <div
              className="relative"
              onClick={(event) => {
                if (pinTarget !== file.id) return;
                const bounds = event.currentTarget.getBoundingClientRect();
                const x = ((event.clientX - bounds.left) / bounds.width) * 100;
                const y = ((event.clientY - bounds.top) / bounds.height) * 100;
                if (!note.trim()) return;
                void addAnnotation({
                  attachmentId: file.id,
                  pageNumber: page,
                  xPct: Math.min(100, Math.max(0, x)),
                  yPct: Math.min(100, Math.max(0, y)),
                  body: note,
                }).then(() => {
                  setNote("");
                  return queryClient.invalidateQueries({ queryKey: ["taskAnnotations", taskId] });
                });
              }}
            >
              <Preview file={file} />
              {notes.filter((item) => item.attachmentId === file.id).map((item) => (
                <span
                  key={item.id}
                  title={item.body}
                  className="absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-rose-500"
                  style={{ left: `${item.xPct}%`, top: `${item.yPct}%` }}
                />
              ))}
            </div>
            {openVersions === file.id ? (
              <ul className="mt-2 text-xs text-gray-600">
                <li>Current v{file.version}</li>
                {versions.map((version) => (
                  <li key={version.id}>v{version.version} · {version.createdAt.slice(0, 16).replace("T", " ")}</li>
                ))}
              </ul>
            ) : null}
            {notes.filter((item) => item.attachmentId === file.id).map((item) => (
              <p key={item.id} className="mt-1 text-xs text-gray-600">Pin p{item.pageNumber}: {item.body}</p>
            ))}
          </li>
        ))}
      </ul>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <input
          aria-label="Proofing note"
          data-testid="proof-note"
          className="h-9 min-w-0 flex-1 rounded-md border border-gray-200 px-2 text-sm"
          placeholder="Pinned note"
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
        <input aria-label="Proofing page" type="number" min={1} className="h-9 w-16 rounded-md border border-gray-200 px-2 text-sm" value={page} onChange={(event) => setPage(Number(event.target.value) || 1)} />
        <button
          type="button"
          data-testid="proof-add"
          className="h-9 rounded-md border border-gray-200 px-2 text-xs"
          onClick={() => {
            const file = files.find((item) => item.id === pinTarget) ?? files[0];
            if (!file || !note.trim()) return;
            void addAnnotation({ attachmentId: file.id, pageNumber: page, xPct: 50, yPct: 50, body: note })
              .then(() => {
                setNote("");
                return queryClient.invalidateQueries({ queryKey: ["taskAnnotations", taskId] });
              })
              .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Could not pin the note."));
          }}
        >
          Pin note
        </button>
      </div>
    </section>
  );
}
