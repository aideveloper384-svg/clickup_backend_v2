import { createClient } from "@/lib/supabase/client";
import { requireCurrentUserId } from "@/lib/supabase/auth";

function assertOk(error: { message?: string } | null, fallback: string) {
  if (error) throw new Error(error.message || fallback);
}

export async function listYjsUpdates(pageId: string) {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("doc_yjs_updates")
    .select("id, update_b64, created_at")
    .eq("page_id", pageId)
    .order("created_at", { ascending: true });
  assertOk(error, "Could not load the document updates.");
  return (data ?? []).map((row) => ({ id: String(row.id), updateB64: String(row.update_b64), createdAt: String(row.created_at) }));
}

export async function appendYjsUpdate(pageId: string, updateB64: string) {
  const userId = await requireCurrentUserId();
  const supabase = createClient();
  const { error } = await supabase.from("doc_yjs_updates").insert({
    page_id: pageId,
    update_b64: updateB64,
    created_by: userId,
  });
  assertOk(error, "Could not append the document update.");
}

export async function listCollabVersions(pageId: string) {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("doc_page_versions")
    .select("id, body_text, created_at")
    .eq("page_id", pageId)
    .order("created_at", { ascending: true });
  assertOk(error, "Could not load version history.");
  return (data ?? []).map((row) => ({ id: String(row.id), body: String(row.body_text), createdAt: String(row.created_at) }));
}

export async function saveCollabSnapshot(pageId: string, bodyText: string) {
  const userId = await requireCurrentUserId();
  const supabase = createClient();
  const { error } = await supabase.from("doc_page_versions").insert({
    page_id: pageId,
    body_text: bodyText,
    created_by: userId,
  });
  assertOk(error, "Could not save the snapshot.");
}

export async function listSyncedBlocks(workspaceId: string) {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("doc_synced_blocks")
    .select("id, body_text")
    .eq("workspace_id", workspaceId)
    .order("updated_at", { ascending: false });
  assertOk(error, "Could not load synced blocks.");
  return (data ?? []).map((row) => ({ id: String(row.id), body: String(row.body_text ?? "") }));
}

export async function listPageSynced(pageId: string) {
  const supabase = createClient();
  const { data, error } = await supabase.from("doc_page_synced").select("block_id").eq("page_id", pageId);
  assertOk(error, "Could not load synced blocks for the page.");
  return (data ?? []).map((row) => String(row.block_id));
}

export async function createSyncedBlock(workspaceId: string, pageId: string) {
  const userId = await requireCurrentUserId();
  const supabase = createClient();
  const { error } = await supabase
    .from("doc_synced_blocks")
    .insert({ workspace_id: workspaceId, body_text: "", created_by: userId });
  assertOk(error, "Could not create the synced block.");
  const { data, error: readError } = await supabase
    .from("doc_synced_blocks")
    .select("id")
    .eq("workspace_id", workspaceId)
    .eq("created_by", userId)
    .order("updated_at", { ascending: false })
    .limit(1)
    .single();
  assertOk(readError, "Could not create the synced block.");
  const id = String(data?.id ?? "");
  if (!id) throw new Error("Could not create the synced block.");
  const { error: linkError } = await supabase.from("doc_page_synced").insert({
    page_id: pageId,
    block_id: id,
    created_by: userId,
  });
  assertOk(linkError, "Could not attach the synced block.");
  return id;
}

export async function attachSyncedBlock(pageId: string, blockId: string) {
  const userId = await requireCurrentUserId();
  const supabase = createClient();
  const { error } = await supabase.from("doc_page_synced").insert({
    page_id: pageId,
    block_id: blockId,
    created_by: userId,
  });
  assertOk(error, "Could not attach the synced block.");
}

export async function updateSyncedBlock(blockId: string, body: string) {
  const supabase = createClient();
  const { error } = await supabase
    .from("doc_synced_blocks")
    .update({ body_text: body, updated_at: new Date().toISOString() })
    .eq("id", blockId);
  assertOk(error, "Could not update the synced block.");
}

export type SheetRecord = { id: string; title: string; rowCount: number; colCount: number };
export type SheetCellRecord = { row: number; col: number; value: string; updatedAt: string };

export async function listSheets(workspaceId: string): Promise<SheetRecord[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("sheets")
    .select("id, title, row_count, col_count")
    .eq("workspace_id", workspaceId)
    .order("created_at", { ascending: false });
  assertOk(error, "Could not load sheets.");
  return (data ?? []).map((row) => ({
    id: String(row.id),
    title: String(row.title),
    rowCount: Number(row.row_count),
    colCount: Number(row.col_count),
  }));
}

export async function createSheet(workspaceId: string, title: string) {
  const userId = await requireCurrentUserId();
  const supabase = createClient();
  const { error } = await supabase.from("sheets").insert({
    workspace_id: workspaceId,
    title,
    created_by: userId,
  });
  assertOk(error, "Could not create the sheet.");
  const { data, error: readError } = await supabase
    .from("sheets")
    .select("id, title, row_count, col_count")
    .eq("workspace_id", workspaceId)
    .eq("title", title)
    .order("created_at", { ascending: false })
    .limit(1)
    .single();
  assertOk(readError, "Could not create the sheet.");
  return {
    id: String(data?.id ?? ""),
    title: String(data?.title ?? title),
    rowCount: Number(data?.row_count ?? 2),
    colCount: Number(data?.col_count ?? 2),
  };
}

export async function listSheetCells(sheetId: string): Promise<SheetCellRecord[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("sheet_cells")
    .select("row_index, col_index, value, updated_at")
    .eq("sheet_id", sheetId);
  assertOk(error, "Could not load sheet cells.");
  return (data ?? []).map((row) => ({
    row: Number(row.row_index),
    col: Number(row.col_index),
    value: String(row.value ?? ""),
    updatedAt: String(row.updated_at),
  }));
}

export async function saveSheetCell(sheetId: string, row: number, col: number, value: string) {
  const userId = await requireCurrentUserId();
  const supabase = createClient();
  const { error } = await supabase.from("sheet_cells").upsert(
    {
      sheet_id: sheetId,
      row_index: row,
      col_index: col,
      value,
      updated_by: userId,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "sheet_id,row_index,col_index" }
  );
  assertOk(error, "Could not save the cell.");
}

export async function resizeSheet(sheet: SheetRecord, rowCount: number, colCount: number) {
  const supabase = createClient();
  if (rowCount < sheet.rowCount) {
    const { error } = await supabase.from("sheet_cells").delete().eq("sheet_id", sheet.id).gte("row_index", rowCount);
    assertOk(error, "Could not remove the row.");
  }
  if (colCount < sheet.colCount) {
    const { error } = await supabase.from("sheet_cells").delete().eq("sheet_id", sheet.id).gte("col_index", colCount);
    assertOk(error, "Could not remove the column.");
  }
  const { error } = await supabase
    .from("sheets")
    .update({ row_count: rowCount, col_count: colCount, updated_at: new Date().toISOString() })
    .eq("id", sheet.id);
  assertOk(error, "Could not resize the sheet.");
}
