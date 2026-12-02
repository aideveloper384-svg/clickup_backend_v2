"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { attachSyncedBlock, createSyncedBlock, listPageSynced, listSyncedBlocks, updateSyncedBlock } from "@/lib/supabase/collabDocs";

export default function SyncedBlocks({
  pageId,
  workspaceId,
  canEdit,
}: {
  pageId: string;
  workspaceId: string;
  canEdit: boolean;
}) {
  const queryClient = useQueryClient();
  const [error, setError] = useState("");
  const blocks = useQuery({
    queryKey: ["syncedBlocks", workspaceId],
    queryFn: () => listSyncedBlocks(workspaceId),
    enabled: Boolean(workspaceId),
  });
  const links = useQuery({
    queryKey: ["pageSynced", pageId],
    queryFn: () => listPageSynced(pageId),
    enabled: Boolean(pageId),
  });
  const refresh = () => Promise.all([
    queryClient.invalidateQueries({ queryKey: ["syncedBlocks", workspaceId] }),
    queryClient.invalidateQueries({ queryKey: ["pageSynced", pageId] }),
  ]);
  const linked = new Set(links.data ?? []);
  const visible = (blocks.data ?? []).filter((block) => linked.has(block.id));
  const available = (blocks.data ?? []).filter((block) => !linked.has(block.id));

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1 text-xs">
        <button type="button" data-testid="synced-create" disabled={!canEdit || !pageId} onClick={() => {
          void createSyncedBlock(workspaceId, pageId).then(() => refresh()).catch((caught) => setError(caught instanceof Error ? caught.message : "Could not create the synced block."));
        }}>Add synced block</button>
        {available.map((block) => (
          <button key={block.id} type="button" data-testid="synced-attach" data-id={block.id} disabled={!canEdit} onClick={() => {
            void attachSyncedBlock(pageId, block.id).then(() => refresh()).catch((caught) => setError(caught instanceof Error ? caught.message : "Could not attach the synced block."));
          }}>Use {block.body.slice(0, 24) || "synced block"}</button>
        ))}
      </div>
      {visible.map((block) => (
        <textarea
          key={`${block.id}-${block.body}`}
          data-testid="synced-body"
          data-id={block.id}
          aria-label="Synced block"
          defaultValue={block.body}
          disabled={!canEdit}
          onBlur={(event) => {
            void updateSyncedBlock(block.id, event.target.value).then(() => refresh()).catch((caught) => setError(caught instanceof Error ? caught.message : "Could not update the synced block."));
          }}
          className="h-16 w-full rounded border border-cu-border p-2 text-sm"
        />
      ))}
      {error ? <p className="text-xs text-red-600" role="alert">{error}</p> : null}
    </div>
  );
}
