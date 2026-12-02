import { createClient } from "./client";
import { requireCurrentUserId } from "./auth";
import {
  ATTACHMENT_BUCKET,
  commitAttachmentRecord,
  deleteAttachmentEverywhere,
  safeStorageFileName,
  SIGNED_URL_TTL_SECONDS,
  validateAttachment,
} from "@/lib/collaboration/files";
import type { CustomFieldType } from "@/lib/collaboration/fields";
import type { DependencyRelation } from "@/lib/collaboration/dependencies";
import { parseMentions } from "@/lib/collaboration/mentions";
import { plainTextFromHtml, sanitizeRichText } from "@/lib/collaboration/sanitize";

type AnyRow = Record<string, unknown>;

function rows<T = AnyRow>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

function assertOk(error: { message?: string } | null, fallback: string) {
  if (error) throw new Error(error.message || fallback);
}

export type TaskChrome = {
  detailLayout: "default" | "focus" | "sidebar";
  coverStoragePath: string | null;
};

export type CustomFieldRecord = {
  id: string;
  workspaceId: string;
  spaceId: string | null;
  listId: string | null;
  taskType: string | null;
  name: string;
  fieldType: CustomFieldType;
  config: Record<string, unknown>;
  position: number;
  isPinned: boolean;
  isRequired: boolean;
  hideFromGuests: boolean;
};

export type CustomFieldOptionRecord = {
  id: string;
  fieldId: string;
  label: string;
  color: string;
  position: number;
};

export type CustomFieldValueRecord = {
  id: string;
  fieldId: string;
  taskId: string;
  value: unknown;
};

export type DependencyRecord = {
  id: string;
  workspaceId: string;
  sourceTaskId: string;
  targetTaskId: string | null;
  docRef: string | null;
  relationType: DependencyRelation;
};

export type CommentRecord = {
  id: string;
  workspaceId: string;
  taskId: string;
  parentCommentId: string | null;
  authorId: string;
  bodyHtml: string;
  bodyText: string;
  assigneeId: string | null;
  resolvedAt: string | null;
  resolvedBy: string | null;
  scheduledSendAt: string | null;
  sentAt: string | null;
  createdAt: string;
};

export type ReactionRecord = {
  id: string;
  commentId: string;
  userId: string;
  emoji: string;
};

export type ActivityRecord = {
  id: string;
  actorId: string | null;
  action: string;
  payload: Record<string, unknown>;
  createdAt: string;
};

export type AttachmentRecord = {
  id: string;
  workspaceId: string;
  taskId: string;
  storagePath: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  version: number;
  createdAt: string;
};

export type AttachmentVersionRecord = {
  id: string;
  attachmentId: string;
  storagePath: string;
  version: number;
  mimeType: string | null;
  sizeBytes: number | null;
  createdAt: string;
};

export type AnnotationRecord = {
  id: string;
  attachmentId: string;
  authorId: string | null;
  pageNumber: number;
  xPct: number;
  yPct: number;
  body: string;
  createdAt: string;
};

export type TaskSummary = {
  id: string;
  taskName: string;
  status: string;
  parentTaskId: string | null;
  startDate: string | null;
  dueDate: string | null;
  listId: string;
};

function mapField(row: AnyRow): CustomFieldRecord {
  return {
    id: String(row.id),
    workspaceId: String(row.workspace_id),
    spaceId: row.space_id ? String(row.space_id) : null,
    listId: row.list_id ? String(row.list_id) : null,
    taskType: row.task_type ? String(row.task_type) : null,
    name: String(row.name),
    fieldType: String(row.field_type) as CustomFieldType,
    config: (row.config as Record<string, unknown>) ?? {},
    position: Number(row.position ?? 0),
    isPinned: Boolean(row.is_pinned),
    isRequired: Boolean(row.is_required),
    hideFromGuests: Boolean(row.hide_from_guests),
  };
}

function mapComment(row: AnyRow): CommentRecord {
  return {
    id: String(row.id),
    workspaceId: String(row.workspace_id),
    taskId: String(row.task_id),
    parentCommentId: row.parent_comment_id ? String(row.parent_comment_id) : null,
    authorId: String(row.author_id),
    bodyHtml: String(row.body_html ?? ""),
    bodyText: String(row.body_text ?? ""),
    assigneeId: row.assignee_id ? String(row.assignee_id) : null,
    resolvedAt: row.resolved_at ? String(row.resolved_at) : null,
    resolvedBy: row.resolved_by ? String(row.resolved_by) : null,
    scheduledSendAt: row.scheduled_send_at ? String(row.scheduled_send_at) : null,
    sentAt: row.sent_at ? String(row.sent_at) : null,
    createdAt: String(row.created_at),
  };
}

export async function getTaskChrome(taskId: string): Promise<TaskChrome | null> {
  if (!taskId) return null;
  const supabase = createClient();
  const { data, error } = await supabase
    .from("tasks")
    .select("detail_layout, cover_storage_path")
    .eq("id", taskId)
    .maybeSingle();
  assertOk(error, "Could not load the task.");
  if (!data) return null;
  const layout = String(data.detail_layout || "default");
  return {
    detailLayout: layout === "focus" || layout === "sidebar" ? layout : "default",
    coverStoragePath: data.cover_storage_path ? String(data.cover_storage_path) : null,
  };
}

export async function updateTaskChrome(
  taskId: string,
  patch: Partial<TaskChrome>
) {
  const dbPatch: AnyRow = {};
  if (patch.detailLayout) dbPatch.detail_layout = patch.detailLayout;
  if (patch.coverStoragePath !== undefined) dbPatch.cover_storage_path = patch.coverStoragePath;
  const supabase = createClient();
  const { error } = await supabase.from("tasks").update(dbPatch).eq("id", taskId);
  assertOk(error, "Could not update the task layout.");
}

export async function getWorkspacePlan(workspaceId: string) {
  if (!workspaceId) return "free";
  const supabase = createClient();
  const { data, error } = await supabase
    .from("workspaces")
    .select("plan")
    .eq("id", workspaceId)
    .maybeSingle();
  assertOk(error, "Could not load the workspace plan.");
  return String(data?.plan || "free");
}

export async function listTaskSummaries(listId: string): Promise<TaskSummary[]> {
  if (!listId) return [];
  const supabase = createClient();
  const { data, error } = await supabase
    .from("tasks")
    .select("id, task_name, status, parent_task_id, start_date, due_date, list_id")
    .eq("list_id", listId)
    .is("deleted_at", null)
    .order("position", { ascending: true });
  assertOk(error, "Could not load tasks.");
  return rows(data).map((row) => ({
    id: String(row.id),
    taskName: String(row.task_name),
    status: String(row.status),
    parentTaskId: row.parent_task_id ? String(row.parent_task_id) : null,
    startDate: row.start_date ? String(row.start_date) : null,
    dueDate: row.due_date ? String(row.due_date) : null,
    listId: String(row.list_id),
  }));
}

export async function listCustomFields(input: {
  workspaceId: string;
  listId?: string | null;
  spaceId?: string | null;
}): Promise<CustomFieldRecord[]> {
  if (!input.workspaceId) return [];
  const supabase = createClient();
  const { data, error } = await supabase
    .from("custom_field_definitions")
    .select("*")
    .eq("workspace_id", input.workspaceId)
    .order("is_pinned", { ascending: false })
    .order("position", { ascending: true });
  assertOk(error, "Could not load custom fields.");
  return rows(data)
    .map(mapField)
    .filter((field) => {
      if (field.listId && field.listId !== input.listId) return false;
      if (!field.listId && field.spaceId && field.spaceId !== input.spaceId) return false;
      if (field.taskType && field.taskType !== "task") return false;
      return true;
    });
}

export async function createCustomField(input: {
  workspaceId: string;
  spaceId?: string | null;
  listId?: string | null;
  taskType?: string | null;
  name: string;
  fieldType: CustomFieldType;
  config?: Record<string, unknown>;
  isPinned?: boolean;
  isRequired?: boolean;
  hideFromGuests?: boolean;
  options?: string[];
}) {
  if (!input.workspaceId) throw new Error("Workspace is still loading.");
  const userId = await requireCurrentUserId();
  const supabase = createClient();
  const { data: last } = await supabase
    .from("custom_field_definitions")
    .select("position")
    .eq("workspace_id", input.workspaceId)
    .order("position", { ascending: false })
    .limit(1)
    .maybeSingle();
  const { data, error } = await supabase
    .from("custom_field_definitions")
    .insert({
      workspace_id: input.workspaceId,
      space_id: input.spaceId ?? null,
      list_id: input.listId ?? null,
      task_type: input.taskType ?? null,
      name: input.name.trim(),
      field_type: input.fieldType,
      config: input.config ?? {},
      position: Number(last?.position ?? 0) + 1,
      is_pinned: Boolean(input.isPinned),
      is_required: Boolean(input.isRequired),
      hide_from_guests: Boolean(input.hideFromGuests),
      created_by: userId,
    })
    .select("*")
    .single();
  assertOk(error, "Could not create the custom field.");
  const field = mapField(data as AnyRow);
  const labels = (input.options ?? []).map((label) => label.trim()).filter(Boolean);
  if (labels.length) {
    const { error: optionError } = await supabase.from("custom_field_options").insert(
      labels.map((label, index) => ({
        field_id: field.id,
        label,
        position: index,
      }))
    );
    assertOk(optionError, "Could not save field options.");
  }
  return field;
}

export async function updateCustomField(
  fieldId: string,
  patch: Partial<Pick<CustomFieldRecord, "name" | "isPinned" | "isRequired" | "hideFromGuests" | "position" | "config" | "taskType" | "listId" | "spaceId">>
) {
  const dbPatch: AnyRow = {};
  if (patch.name !== undefined) dbPatch.name = patch.name.trim();
  if (patch.isPinned !== undefined) dbPatch.is_pinned = patch.isPinned;
  if (patch.isRequired !== undefined) dbPatch.is_required = patch.isRequired;
  if (patch.hideFromGuests !== undefined) dbPatch.hide_from_guests = patch.hideFromGuests;
  if (patch.position !== undefined) dbPatch.position = patch.position;
  if (patch.config !== undefined) dbPatch.config = patch.config;
  if (patch.taskType !== undefined) dbPatch.task_type = patch.taskType;
  if (patch.listId !== undefined) dbPatch.list_id = patch.listId;
  if (patch.spaceId !== undefined) dbPatch.space_id = patch.spaceId;
  const supabase = createClient();
  const { error } = await supabase.from("custom_field_definitions").update(dbPatch).eq("id", fieldId);
  assertOk(error, "Could not update the custom field.");
}

export async function deleteCustomField(fieldId: string) {
  const supabase = createClient();
  const { error } = await supabase.from("custom_field_definitions").delete().eq("id", fieldId);
  assertOk(error, "Could not delete the custom field.");
}

export async function moveCustomField(field: CustomFieldRecord, direction: -1 | 1, siblings: CustomFieldRecord[]) {
  const ordered = [...siblings].sort((a, b) => a.position - b.position);
  const index = ordered.findIndex((item) => item.id === field.id);
  const swapWith = ordered[index + direction];
  if (!swapWith) return;
  await updateCustomField(field.id, { position: swapWith.position });
  await updateCustomField(swapWith.id, { position: field.position });
}

export async function listFieldOptions(fieldIds: string[]): Promise<CustomFieldOptionRecord[]> {
  if (fieldIds.length === 0) return [];
  const supabase = createClient();
  const { data, error } = await supabase
    .from("custom_field_options")
    .select("*")
    .in("field_id", fieldIds)
    .order("position", { ascending: true });
  assertOk(error, "Could not load field options.");
  return rows(data).map((row) => ({
    id: String(row.id),
    fieldId: String(row.field_id),
    label: String(row.label),
    color: String(row.color || "#656f7d"),
    position: Number(row.position ?? 0),
  }));
}

export async function listFieldValues(taskId: string): Promise<CustomFieldValueRecord[]> {
  if (!taskId) return [];
  const supabase = createClient();
  const { data, error } = await supabase
    .from("custom_field_values")
    .select("*")
    .eq("task_id", taskId);
  assertOk(error, "Could not load custom field values.");
  return rows(data).map((row) => ({
    id: String(row.id),
    fieldId: String(row.field_id),
    taskId: String(row.task_id),
    value: row.value,
  }));
}

export async function listValuesForFields(fieldIds: string[]): Promise<CustomFieldValueRecord[]> {
  if (fieldIds.length === 0) return [];
  const supabase = createClient();
  const { data, error } = await supabase
    .from("custom_field_values")
    .select("*")
    .in("field_id", fieldIds);
  assertOk(error, "Could not load column values.");
  return rows(data).map((row) => ({
    id: String(row.id),
    fieldId: String(row.field_id),
    taskId: String(row.task_id),
    value: row.value,
  }));
}

export async function upsertFieldValue(fieldId: string, taskId: string, value: unknown) {
  const userId = await requireCurrentUserId();
  const supabase = createClient();
  const { error } = await supabase.from("custom_field_values").upsert(
    {
      field_id: fieldId,
      task_id: taskId,
      value,
      updated_by: userId,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "field_id,task_id" }
  );
  assertOk(error, "Could not save the custom field value.");
}

export async function listDependencies(taskId: string): Promise<DependencyRecord[]> {
  if (!taskId) return [];
  const supabase = createClient();
  const { data, error } = await supabase
    .from("task_dependencies")
    .select("*")
    .or(`source_task_id.eq.${taskId},target_task_id.eq.${taskId}`)
    .order("created_at", { ascending: true });
  assertOk(error, "Could not load dependencies.");
  return rows(data).map((row) => ({
    id: String(row.id),
    workspaceId: String(row.workspace_id),
    sourceTaskId: String(row.source_task_id),
    targetTaskId: row.target_task_id ? String(row.target_task_id) : null,
    docRef: row.doc_ref ? String(row.doc_ref) : null,
    relationType: String(row.relation_type) as DependencyRelation,
  }));
}

export async function createDependency(input: {
  workspaceId: string;
  sourceTaskId: string;
  targetTaskId?: string | null;
  docRef?: string | null;
  relationType: DependencyRelation;
}) {
  if (!input.workspaceId) throw new Error("Workspace is still loading.");
  const userId = await requireCurrentUserId();
  const supabase = createClient();
  const { error } = await supabase.from("task_dependencies").insert({
    workspace_id: input.workspaceId,
    source_task_id: input.sourceTaskId,
    target_task_id: input.targetTaskId ?? null,
    doc_ref: input.docRef ?? null,
    relation_type: input.relationType,
    created_by: userId,
  });
  if (error) {
    if (/circular/i.test(error.message)) throw new Error("Circular task dependency");
    throw new Error(error.message || "Could not add the dependency.");
  }
}

export async function deleteDependency(dependencyId: string) {
  const supabase = createClient();
  const { error } = await supabase.from("task_dependencies").delete().eq("id", dependencyId);
  assertOk(error, "Could not remove the dependency.");
}

export async function listComments(taskId: string): Promise<CommentRecord[]> {
  if (!taskId) return [];
  const supabase = createClient();
  await supabase.rpc("dispatch_due_scheduled_comments");
  const { data, error } = await supabase
    .from("comments")
    .select("*")
    .eq("task_id", taskId)
    .is("deleted_at", null)
    .order("created_at", { ascending: true });
  assertOk(error, "Could not load comments.");
  return rows(data).map(mapComment);
}

export async function createComment(input: {
  workspaceId: string;
  taskId: string;
  parentCommentId?: string | null;
  bodyHtml: string;
  assigneeId?: string | null;
  scheduledSendAt?: string | null;
}) {
  const userId = await requireCurrentUserId();
  const bodyHtml = sanitizeRichText(input.bodyHtml);
  const bodyText = plainTextFromHtml(bodyHtml);
  if (!bodyText) throw new Error("Comment is empty.");
  const supabase = createClient();
  const { data, error } = await supabase
    .from("comments")
    .insert({
      workspace_id: input.workspaceId,
      task_id: input.taskId,
      parent_comment_id: input.parentCommentId ?? null,
      author_id: userId,
      body_html: bodyHtml,
      body_text: bodyText.slice(0, 10000),
      assignee_id: input.assigneeId ?? null,
      scheduled_send_at: input.scheduledSendAt ?? null,
    })
    .select("*")
    .single();
  assertOk(error, "Could not post the comment.");
  return mapComment(data as AnyRow);
}

export async function updateComment(
  commentId: string,
  patch: {
    bodyHtml?: string;
    assigneeId?: string | null;
    resolvedAt?: string | null;
    resolvedBy?: string | null;
    deletedAt?: string | null;
  }
) {
  const dbPatch: AnyRow = {};
  if (patch.bodyHtml !== undefined) {
    dbPatch.body_html = sanitizeRichText(patch.bodyHtml);
    dbPatch.body_text = plainTextFromHtml(dbPatch.body_html as string).slice(0, 10000);
  }
  if (patch.assigneeId !== undefined) dbPatch.assignee_id = patch.assigneeId;
  if (patch.resolvedAt !== undefined) dbPatch.resolved_at = patch.resolvedAt;
  if (patch.resolvedBy !== undefined) dbPatch.resolved_by = patch.resolvedBy;
  if (patch.deletedAt !== undefined) dbPatch.deleted_at = patch.deletedAt;
  const supabase = createClient();
  const { error } = await supabase.from("comments").update(dbPatch).eq("id", commentId);
  assertOk(error, "Could not update the comment.");
}

export async function listReactions(commentIds: string[]): Promise<ReactionRecord[]> {
  if (commentIds.length === 0) return [];
  const supabase = createClient();
  const { data, error } = await supabase
    .from("comment_reactions")
    .select("*")
    .in("comment_id", commentIds);
  assertOk(error, "Could not load reactions.");
  return rows(data).map((row) => ({
    id: String(row.id),
    commentId: String(row.comment_id),
    userId: String(row.user_id),
    emoji: String(row.emoji),
  }));
}

export async function toggleReaction(commentId: string, emoji: string, userId: string, existingId?: string) {
  const supabase = createClient();
  if (existingId) {
    const { error } = await supabase.from("comment_reactions").delete().eq("id", existingId);
    assertOk(error, "Could not remove the reaction.");
    return;
  }
  const { error } = await supabase.from("comment_reactions").insert({
    comment_id: commentId,
    user_id: userId,
    emoji,
  });
  assertOk(error, "Could not add the reaction.");
}

export async function listActivity(taskId: string): Promise<ActivityRecord[]> {
  if (!taskId) return [];
  const supabase = createClient();
  const { data, error } = await supabase
    .from("task_activity")
    .select("*")
    .eq("task_id", taskId)
    .order("created_at", { ascending: false })
    .limit(80);
  assertOk(error, "Could not load activity.");
  return rows(data).map((row) => ({
    id: String(row.id),
    actorId: row.actor_id ? String(row.actor_id) : null,
    action: String(row.action),
    payload: (row.payload as Record<string, unknown>) ?? {},
    createdAt: String(row.created_at),
  }));
}

export async function convertCommentToTask(input: {
  comment: CommentRecord;
  listId: string;
  workspaceId: string;
}) {
  const userId = await requireCurrentUserId();
  const taskName = (input.comment.bodyText || "Task from comment").slice(0, 200);
  const supabase = createClient();
  const { data, error } = await supabase
    .from("tasks")
    .insert({
      list_id: input.listId,
      creator_id: userId,
      task_name: taskName,
      status: "todo",
      details: `Created from comment ${input.comment.id}`,
    })
    .select("id, task_name")
    .single();
  assertOk(error, "Could not convert the comment to a task.");
  const taskId = String((data as AnyRow).id);
  await supabase.from("task_activity").insert({
    workspace_id: input.workspaceId,
    task_id: input.comment.taskId,
    actor_id: userId,
    action: "comment.converted",
    payload: { commentId: input.comment.id, taskId, mentions: parseMentions(input.comment.bodyHtml) },
  });
  return { id: taskId, taskName: String((data as AnyRow).task_name) };
}

export async function listAttachments(taskId: string): Promise<AttachmentRecord[]> {
  if (!taskId) return [];
  const supabase = createClient();
  const { data, error } = await supabase
    .from("attachments")
    .select("*")
    .eq("task_id", taskId)
    .order("created_at", { ascending: false });
  assertOk(error, "Could not load attachments.");
  return rows(data).map((row) => ({
    id: String(row.id),
    workspaceId: String(row.workspace_id),
    taskId: String(row.task_id),
    storagePath: String(row.storage_path),
    fileName: String(row.file_name),
    mimeType: String(row.mime_type),
    sizeBytes: Number(row.size_bytes),
    version: Number(row.version ?? 1),
    createdAt: String(row.created_at),
  }));
}

export async function listAttachmentVersions(attachmentId: string): Promise<AttachmentVersionRecord[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("attachment_versions")
    .select("*")
    .eq("attachment_id", attachmentId)
    .order("version", { ascending: false });
  assertOk(error, "Could not load file versions.");
  return rows(data).map((row) => ({
    id: String(row.id),
    attachmentId: String(row.attachment_id),
    storagePath: String(row.storage_path),
    version: Number(row.version),
    mimeType: row.mime_type ? String(row.mime_type) : null,
    sizeBytes: row.size_bytes == null ? null : Number(row.size_bytes),
    createdAt: String(row.created_at),
  }));
}

export async function createAttachmentSignedUrl(storagePath: string) {
  const supabase = createClient();
  const { data, error } = await supabase.storage
    .from(ATTACHMENT_BUCKET)
    .createSignedUrl(storagePath, SIGNED_URL_TTL_SECONDS);
  assertOk(error, "Could not create a signed file URL.");
  if (!data?.signedUrl) throw new Error("Could not create a signed file URL.");
  return data.signedUrl;
}

export async function uploadTaskAttachment(input: {
  workspaceId: string;
  taskId: string;
  file: File;
}) {
  const check = validateAttachment({
    name: input.file.name,
    type: input.file.type,
    size: input.file.size,
  });
  if (!check.ok) throw new Error(check.error);

  const userId = await requireCurrentUserId();
  const supabase = createClient();
  const fileName = safeStorageFileName(input.file.name);
  const storagePath = `${input.workspaceId}/${input.taskId}/${crypto.randomUUID()}/${fileName}`;
  const { data: existing, error: existingError } = await supabase
    .from("attachments")
    .select("*")
    .eq("task_id", input.taskId)
    .eq("file_name", fileName)
    .maybeSingle();
  assertOk(existingError, "Could not check existing files.");

  const { error: uploadError } = await supabase.storage
    .from(ATTACHMENT_BUCKET)
    .upload(storagePath, input.file, { contentType: input.file.type, upsert: false });
  if (uploadError) throw new Error(uploadError.message || "Upload failed.");

  await commitAttachmentRecord(
    { storagePath },
    {
      insertRecord: async () => {
        if (existing) {
          const { error: versionError } = await supabase.from("attachment_versions").insert({
            attachment_id: existing.id,
            storage_path: existing.storage_path,
            version: existing.version,
            mime_type: existing.mime_type,
            size_bytes: existing.size_bytes,
            uploaded_by: existing.uploaded_by,
          });
          if (versionError) throw new Error(versionError.message);
          const { error } = await supabase
            .from("attachments")
            .update({
              storage_path: storagePath,
              mime_type: input.file.type,
              size_bytes: input.file.size,
              version: Number(existing.version ?? 1) + 1,
              uploaded_by: userId,
            })
            .eq("id", existing.id);
          if (error) throw new Error(error.message);
          return;
        }
        const { error } = await supabase.from("attachments").insert({
          workspace_id: input.workspaceId,
          task_id: input.taskId,
          storage_path: storagePath,
          file_name: fileName,
          mime_type: input.file.type,
          size_bytes: input.file.size,
          version: 1,
          uploaded_by: userId,
        });
        if (error) throw new Error(error.message);
      },
      removeObject: async (path) => {
        await supabase.storage.from(ATTACHMENT_BUCKET).remove([path]);
      },
    },
    storagePath
  );
  return { storagePath, fileName };
}

export async function deleteTaskAttachment(attachment: AttachmentRecord) {
  const supabase = createClient();
  const versions = await listAttachmentVersions(attachment.id);
  const paths = [attachment.storagePath, ...versions.map((version) => version.storagePath)];
  await deleteAttachmentEverywhere(
    paths,
    async () => {
      const { error } = await supabase.from("attachments").delete().eq("id", attachment.id);
      if (error) throw new Error(error.message || "Could not delete the file record.");
    },
    async (objectPaths) => {
      const { error } = await supabase.storage.from(ATTACHMENT_BUCKET).remove(objectPaths);
      if (error) throw new Error(error.message || "Could not delete the stored file.");
    }
  );
}

export async function listAnnotations(attachmentIds: string[]): Promise<AnnotationRecord[]> {
  if (attachmentIds.length === 0) return [];
  const supabase = createClient();
  const { data, error } = await supabase
    .from("proofing_annotations")
    .select("*")
    .in("attachment_id", attachmentIds)
    .order("created_at", { ascending: true });
  assertOk(error, "Could not load proofing pins.");
  return rows(data).map((row) => ({
    id: String(row.id),
    attachmentId: String(row.attachment_id),
    authorId: row.author_id ? String(row.author_id) : null,
    pageNumber: Number(row.page_number ?? 1),
    xPct: Number(row.x_pct),
    yPct: Number(row.y_pct),
    body: String(row.body),
    createdAt: String(row.created_at),
  }));
}

export async function addAnnotation(input: {
  attachmentId: string;
  pageNumber: number;
  xPct: number;
  yPct: number;
  body: string;
}) {
  const userId = await requireCurrentUserId();
  const supabase = createClient();
  const { error } = await supabase.from("proofing_annotations").insert({
    attachment_id: input.attachmentId,
    author_id: userId,
    page_number: input.pageNumber,
    x_pct: input.xPct,
    y_pct: input.yPct,
    body: input.body.trim(),
  });
  assertOk(error, "Could not pin the note.");
}
