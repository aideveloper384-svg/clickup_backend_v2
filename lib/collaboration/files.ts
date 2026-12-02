export const MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024;
export const SIGNED_URL_TTL_SECONDS = 120;
export const ATTACHMENT_BUCKET = "task-attachments";

const IMAGE = new Set(["image/png", "image/jpeg", "image/gif", "image/webp"]);
const PDF = new Set(["application/pdf"]);
const VIDEO = new Set(["video/mp4", "video/webm", "video/quicktime"]);
const CODE = new Set([
  "text/plain",
  "text/markdown",
  "text/css",
  "text/javascript",
  "application/json",
  "text/csv",
  "application/xml",
  "text/xml",
  "text/x-python",
  "text/x-typescript",
  "text/x-java-source",
  "application/typescript",
]);

export type AttachmentKind = "image" | "pdf" | "video" | "code";

export function attachmentKind(mime: string): AttachmentKind | null {
  const type = mime.toLowerCase();
  if (IMAGE.has(type)) return "image";
  if (PDF.has(type)) return "pdf";
  if (VIDEO.has(type)) return "video";
  if (CODE.has(type)) return "code";
  return null;
}

export function validateAttachment(file: {
  name: string;
  type: string;
  size: number;
}): { ok: true; kind: AttachmentKind } | { ok: false; error: string } {
  const name = file.name?.trim() ?? "";
  if (!name) return { ok: false, error: "Choose a file to upload." };
  if (!Number.isFinite(file.size) || file.size <= 0) {
    return { ok: false, error: "The file is empty." };
  }
  if (file.size > MAX_ATTACHMENT_BYTES) {
    return { ok: false, error: "Files must be 25 MB or smaller." };
  }
  const kind = attachmentKind(file.type || "");
  if (!kind) return { ok: false, error: "This file type is not allowed." };
  return { ok: true, kind };
}

export function safeStorageFileName(name: string) {
  const cleaned = name.replace(/[^\w.\- ]+/g, "_").trim();
  return (cleaned || "file").slice(0, 180);
}

export async function commitAttachmentRecord<T>(
  record: T,
  deps: {
    insertRecord: (record: T) => Promise<void>;
    removeObject: (path: string) => Promise<void>;
  },
  storagePath: string
) {
  try {
    await deps.insertRecord(record);
  } catch (error) {
    await deps.removeObject(storagePath);
    throw error;
  }
}

export async function deleteAttachmentEverywhere(
  paths: string[],
  deleteRecord: () => Promise<void>,
  removeObjects: (paths: string[]) => Promise<void>
) {
  await removeObjects(paths.filter(Boolean));
  await deleteRecord();
}
