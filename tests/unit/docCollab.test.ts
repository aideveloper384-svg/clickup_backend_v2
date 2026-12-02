import * as Y from "yjs";
import { applyLocalText, bytesToBase64, diffText, MEETING_TEMPLATE, mergeSheetCells, mergedDocument, restoredHistory } from "@/lib/docs/collab";

describe("doc collaboration", () => {
  it("merges ALPHA and BETA and ignores an html snapshot", () => {
    const left = new Y.Doc();
    const right = new Y.Doc();
    left.transact(() => applyLocalText(left.getText("body"), "ALPHA"));
    right.transact(() => applyLocalText(right.getText("body"), "BETA"));
    const merged = mergedDocument(
      [bytesToBase64(Y.encodeStateAsUpdate(left)), bytesToBase64(Y.encodeStateAsUpdate(right))],
      "HTML SNAPSHOT ONLY",
    );
    expect(merged).toContain("ALPHA");
    expect(merged).toContain("BETA");
    expect(merged).not.toBe("HTML SNAPSHOT ONLY");
  });

  it("shows a version diff and restore keeps the later snapshot", () => {
    const versions = [
      { id: "v1", body: "VERSION ONE" },
      { id: "v2", body: "VERSION TWO" },
    ];
    const diff = diffText("VERSION TWO", "VERSION ONE");
    expect(diff.added).toContain("VERSION TWO");
    expect(diff.removed).toContain("VERSION ONE");
    const restored = restoredHistory(versions, "v1");
    expect(restored.body).toBe("VERSION ONE");
    expect(restored.remainingIds).toEqual(["v1", "v2"]);
    expect(MEETING_TEMPLATE).toContain("Attendees");
    expect(MEETING_TEMPLATE).toContain("Agenda");
    expect(MEETING_TEMPLATE).toContain("Action items");
  });

  it("keeps the other sheet cell when a later edit wins the same cell", () => {
    const existing = [
      { row: 0, col: 0, value: "CellA1", updatedAt: "2026-12-01T00:00:00.000Z" },
      { row: 0, col: 1, value: "CellB", updatedAt: "2026-12-01T00:00:01.000Z" },
    ];
    const merged = mergeSheetCells(existing, {
      row: 0,
      col: 0,
      value: "CellA2",
      updatedAt: "2026-12-01T00:00:02.000Z",
    });
    expect(merged.find((cell) => cell.col === 0)?.value).toBe("CellA2");
    expect(merged.find((cell) => cell.col === 1)?.value).toBe("CellB");
  });
});
