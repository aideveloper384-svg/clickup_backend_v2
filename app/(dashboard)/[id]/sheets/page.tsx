"use client";

import { useState } from "react";
import { useParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import useGetCurrentWorkspace from "@/hooks/useGetCurrentWorkspace";
import { createSheet, listSheetCells, listSheets, resizeSheet, saveSheetCell, SheetRecord } from "@/lib/supabase/collabDocs";

export default function SheetsPage() {
  const params = useParams();
  const { workspaceId: activeWorkspaceId } = useGetCurrentWorkspace();
  const workspaceId = (typeof params?.id === "string" && params.id) || activeWorkspaceId || "";
  const queryClient = useQueryClient();
  const [title, setTitle] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [error, setError] = useState("");
  const sheets = useQuery({
    queryKey: ["sheets", workspaceId],
    queryFn: () => listSheets(workspaceId),
    enabled: Boolean(workspaceId),
  });
  const selected = (sheets.data ?? []).find((sheet) => sheet.id === selectedId) ?? (selectedId ? null : sheets.data?.[0] ?? null);
  const cells = useQuery({
    queryKey: ["sheetCells", selected?.id],
    queryFn: () => listSheetCells(selected?.id || ""),
    enabled: Boolean(selected?.id),
  });
  const refresh = () => Promise.all([
    queryClient.invalidateQueries({ queryKey: ["sheets", workspaceId] }),
    queryClient.invalidateQueries({ queryKey: ["sheetCells", selected?.id] }),
  ]);
  const valueAt = (row: number, col: number) => cells.data?.find((cell) => cell.row === row && cell.col === col)?.value ?? "";
  const resize = (sheet: SheetRecord, rowCount: number, colCount: number) => {
    void resizeSheet(sheet, rowCount, colCount).then(() => refresh()).catch((caught) => setError(caught instanceof Error ? caught.message : "Could not resize the sheet."));
  };

  return (
    <div className="flex min-w-0 flex-1 flex-col gap-3 bg-cu-page p-4">
      <h1 className="text-lg font-semibold">Sheets</h1>
      <form className="flex gap-2" onSubmit={(event) => {
        event.preventDefault();
        if (!title.trim() || !workspaceId) return;
        void createSheet(workspaceId, title.trim()).then((sheet) => {
          setTitle("");
          setSelectedId(sheet.id);
          return refresh();
        }).catch((caught) => setError(caught instanceof Error ? caught.message : "Could not create the sheet."));
      }}>
        <input data-testid="sheets-title" aria-label="Sheet title" value={title} onChange={(event) => setTitle(event.target.value)} className="h-8 min-w-0 flex-1 rounded border border-cu-border px-2 text-sm" />
        <button type="submit" data-testid="sheets-create" className="rounded bg-cu-accent px-2 text-xs font-semibold text-white">Create</button>
      </form>
      <div className="flex flex-wrap gap-1">
        {(sheets.data ?? []).map((sheet) => (
          <button key={sheet.id} type="button" data-testid="sheets-item" className="rounded border border-cu-border px-2 py-1 text-xs" onClick={() => setSelectedId(sheet.id)}>{sheet.title}</button>
        ))}
      </div>
      {selected ? (
        <div className="space-y-2">
          <div className="flex flex-wrap gap-1 text-xs">
            <button type="button" data-testid="sheet-add-row" onClick={() => resize(selected, selected.rowCount + 1, selected.colCount)}>Add row</button>
            <button type="button" data-testid="sheet-remove-row" onClick={() => resize(selected, Math.max(1, selected.rowCount - 1), selected.colCount)}>Remove row</button>
            <button type="button" data-testid="sheet-add-col" onClick={() => resize(selected, selected.rowCount, selected.colCount + 1)}>Add column</button>
            <button type="button" data-testid="sheet-remove-col" onClick={() => resize(selected, selected.rowCount, Math.max(1, selected.colCount - 1))}>Remove column</button>
          </div>
          <div className="grid gap-1" style={{ gridTemplateColumns: `repeat(${selected.colCount}, minmax(0, 8rem))` }}>
            {Array.from({ length: selected.rowCount }, (_, row) => (
              Array.from({ length: selected.colCount }, (_, col) => (
                <input
                  key={`${selected.id}-${row}-${col}-${valueAt(row, col)}`}
                  data-testid={`sheet-cell-${row}-${col}`}
                  aria-label={`Cell ${row + 1} ${col + 1}`}
                  defaultValue={valueAt(row, col)}
                  onBlur={(event) => {
                    void saveSheetCell(selected.id, row, col, event.target.value).catch((caught) => setError(caught instanceof Error ? caught.message : "Could not save the cell."));
                  }}
                  className="h-8 min-w-0 rounded border border-cu-border px-2 text-sm"
                />
              ))
            ))}
          </div>
        </div>
      ) : null}
      {error ? <p className="text-xs text-red-600" role="alert">{error}</p> : null}
    </div>
  );
}
