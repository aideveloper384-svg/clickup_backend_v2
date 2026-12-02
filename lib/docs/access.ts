export type DocAccess = "view" | "comment" | "edit";

export function canUpdateDocBody(access: DocAccess | null): boolean {
  return access === "edit";
}

export function privateDocVisible(userId: string, creatorId: string, grantedUserIds: string[]): boolean {
  return userId === creatorId || grantedUserIds.includes(userId);
}

export function docMatchesSearch(title: string, pageText: string[], query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  if (title.toLowerCase().includes(needle)) return true;
  return pageText.some((text) => text.toLowerCase().includes(needle));
}
