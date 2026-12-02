import * as Y from "yjs";

export const MEETING_TEMPLATE = "Attendees\n\nAgenda\n\nAction items\n";

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let index = 0; index < bytes.length; index += 1) binary += String.fromCharCode(bytes[index]);
  return btoa(binary);
}

export function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

export function applyLocalText(text: Y.Text, next: string) {
  const prev = text.toString();
  if (prev === next) return;
  let start = 0;
  while (start < prev.length && start < next.length && prev[start] === next[start]) start += 1;
  let prevEnd = prev.length;
  let nextEnd = next.length;
  while (prevEnd > start && nextEnd > start && prev[prevEnd - 1] === next[nextEnd - 1]) {
    prevEnd -= 1;
    nextEnd -= 1;
  }
  if (prevEnd > start) text.delete(start, prevEnd - start);
  if (nextEnd > start) text.insert(start, next.slice(start, nextEnd));
}

export function textFromUpdateLog(encoded: string[]): string {
  const doc = new Y.Doc();
  for (const item of encoded) Y.applyUpdate(doc, base64ToBytes(item));
  return doc.getText("body").toString();
}

export function mergedDocument(encoded: string[], htmlSnapshot: string): string {
  void htmlSnapshot;
  return textFromUpdateLog(encoded);
}

export function diffText(current: string, previous: string) {
  const currentLines = current.split("\n");
  const previousLines = previous.split("\n");
  return {
    added: currentLines.filter((line) => line && !previousLines.includes(line)),
    removed: previousLines.filter((line) => line && !currentLines.includes(line)),
  };
}

export function restoredHistory<T extends { id: string; body: string }>(versions: T[], restoreId: string) {
  const target = versions.find((version) => version.id === restoreId);
  return {
    body: target?.body ?? "",
    remainingIds: versions.map((version) => version.id),
  };
}

export type SheetCell = { row: number; col: number; value: string; updatedAt: string };

export function mergeSheetCells(existing: SheetCell[], incoming: SheetCell): SheetCell[] {
  const current = existing.find((cell) => cell.row === incoming.row && cell.col === incoming.col);
  const rest = existing.filter((cell) => !(cell.row === incoming.row && cell.col === incoming.col));
  if (!current || incoming.updatedAt >= current.updatedAt) return [...rest, incoming];
  return [...rest, current];
}
