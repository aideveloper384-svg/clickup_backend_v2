"use client";

import React, { useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import ViewsBarContainer from "@/app/(dashboard)/_components/SubNavBar/ViewsBarContainer";
import WidgetHeader from "@/app/(dashboard)/_components/SubNavBar/WidgetHeader";
import List from "@/app/HomeSpace/Components/ComponentsAssignedContent/List";
import { useData } from "@/context/DataProvider/DataProvider";
import useGetCurrentWorkspace from "@/hooks/useGetCurrentWorkspace";
import { useGetWorkspaceById } from "@/hooks/useGetWorkspaceById";
import { getListDetailsInWorkspace } from "@/lib/supabase/data";
import {
  ListBadgeIcon,
  ShellBreadcrumbs,
  WorkspaceBadgeIcon,
} from "@/app/(dashboard)/_components/ShellStates/ShellBreadcrumbs";
import { ListViewSkeleton } from "@/app/(dashboard)/_components/ShellStates/ShellSkeleton";
import { PermissionDeniedState } from "@/app/(dashboard)/_components/ShellStates/PermissionDeniedState";
import { ViewControlsProvider, useViewControls } from "@/app/(dashboard)/_components/Views/ViewControls";
import ViewToolbar from "@/app/(dashboard)/_components/Views/ViewToolbar";
import BoardView from "@/app/(dashboard)/_components/Views/BoardView";
import CalendarView from "@/app/(dashboard)/_components/Views/CalendarView";
import TableView from "@/app/(dashboard)/_components/Views/TableView";
import GanttView from "@/app/(dashboard)/_components/Views/GanttView";
import ExtraViews from "@/app/(dashboard)/_components/Views/ExtraViews";
import ViewGapBar from "@/app/(dashboard)/_components/Views/ViewGapBar";
import { useTasksQuery } from "@/hooks/useTaskQuery";
import { useCurrentAuthUser } from "@/hooks/useCurrentAuthUser";
import { applyViewQuery, defaultViewId } from "@/lib/views/viewState";
import { useCustomValues } from "@/app/(dashboard)/_components/Views/useCustomValues";

function AlternateView({ activeView }: { activeView: string }) {
  const { workspaceId } = useGetCurrentWorkspace();
  const { spaceId, listId } = useData();
  const controls = useViewControls();
  const { userId } = useCurrentAuthUser();
  const { data: tasks = [] } = useTasksQuery(workspaceId || "", spaceId, listId);
  const taskIds = tasks.map((task) => task.id).filter((id): id is string => Boolean(id));
  const customValues = useCustomValues(taskIds);
  const shown = applyViewQuery(
    tasks.map((task) => ({
      ...task,
      assigneeIds: (task.assignees ?? []).map((assignee) => assignee.id).filter(Boolean),
      tagNames: (task.tags ?? []).map((tag) => tag.name),
      customValues: customValues.data?.[task.id || ""] ?? {},
    })),
    controls ?? {
      filter: { status: "", priority: "", search: "" },
      sortField: "position",
      sortDirection: "asc",
      groupBy: "status",
    },
    { userId: userId ?? undefined }
  );
  if (activeView === "board") return <BoardView tasks={shown} />;
  if (activeView === "calendar") return <CalendarView tasks={shown} />;
  if (activeView === "table") return <TableView tasks={shown} />;
  if (activeView === "gantt") return <GanttView tasks={shown} />;
  if (["timeline", "workload", "map", "activity", "everything", "embed"].includes(activeView)) {
    return <ExtraViews view={activeView} tasks={shown} listId={listId} />;
  }
  return null;
}

function DefaultViewOpener({ onSelectView }: { onSelectView: (view: string) => void }) {
  const controls = useViewControls();
  const applied = useRef("");
  useEffect(() => {
    if (!controls || controls.selectedId) return;
    const id = defaultViewId(controls.savedViews);
    if (!id || applied.current === id) return;
    const view = controls.savedViews.find((item) => item.id === id);
    if (!view) return;
    applied.current = id;
    controls.applyView(view);
    onSelectView(view.viewType);
  }, [controls, onSelectView]);
  return null;
}

export default function Page() {
  const params = useParams();
  const { workspaceId: activeWorkspaceId } = useGetCurrentWorkspace();
  const workspaceId =
    (typeof params?.id === "string" && params.id) || activeWorkspaceId || "";
  const projectId = typeof params?.projectId === "string" ? params.projectId : "";
  const { data: workspace } = useGetWorkspaceById(workspaceId);
  const {
    spaceId,
    spaceName,
    listName,
    setSpaceId,
    setSpaceName,
    setListId,
    setListName,
  } = useData();

  const [activeView, setActiveView] = useState<string>("list");
  const [resolving, setResolving] = useState<boolean>(true);
  const [accessDenied, setAccessDenied] = useState<boolean>(false);

  useEffect(() => {
    let cancelled = false;
    if (!workspaceId || !projectId) {
      setResolving(false);
      return;
    }

    setResolving(true);
    setAccessDenied(false);
    getListDetailsInWorkspace(workspaceId, projectId)
      .then((details) => {
        if (cancelled) return;
        if (!details) {
          setAccessDenied(true);
          setResolving(false);
          return;
        }
        setSpaceId(details.spaceId);
        setSpaceName(details.spaceName);
        setListId(details.listId);
        setListName(details.listName);
        localStorage.setItem("spaceId", details.spaceId);
        localStorage.setItem("listId", details.listId);
        setResolving(false);
      })
      .catch(() => {
        if (!cancelled) {
          setAccessDenied(true);
          setResolving(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [workspaceId, projectId, setSpaceId, setSpaceName, setListId, setListName]);

  if (accessDenied) {
    return (
      <PermissionDeniedState
        title="List unavailable"
        description="This list does not exist or you do not have permission to access it in the current workspace."
        backHref={workspaceId ? `/${workspaceId}/home` : "/"}
      />
    );
  }

  return (
    <div className="flex flex-col flex-1 min-w-0 w-full bg-cu-page">
      <WidgetHeader className="justify-between gap-2">
        <ShellBreadcrumbs
          items={[
            {
              label: workspace?.name || "Workspace",
              href: workspaceId ? `/${workspaceId}/home` : "/",
              icon: <WorkspaceBadgeIcon name={workspace?.name} />,
            },
            ...(spaceName
              ? [
                  {
                    label: spaceName,
                    href:
                      workspaceId && spaceId
                        ? `/${workspaceId}/o/${spaceId}`
                        : undefined,
                  },
                ]
              : []),
            {
              label: listName || "Everything",
              icon: <ListBadgeIcon />,
            },
          ]}
        />
        <span className="shrink-0 rounded-md bg-cu-accent-soft px-2.5 py-1 text-xs font-semibold text-cu-accent-text">
          Everything
        </span>
      </WidgetHeader>

      <ViewControlsProvider workspaceId={workspaceId} listId={projectId}>
        <DefaultViewOpener onSelectView={setActiveView} />
        <ViewsBarContainer
          spaceName={listName || "Everything"}
          activeView={activeView}
          onSelectView={setActiveView}
        />
        <ViewToolbar activeView={activeView} onSelectView={setActiveView} />
        <ViewGapBar activeView={activeView} onSelectView={setActiveView} />

        {resolving ? (
          <ListViewSkeleton />
        ) : activeView === "list" ? (
          <div className="flex-1 min-w-0 overflow-x-auto">
            <List />
          </div>
        ) : (
          <AlternateView activeView={activeView} />
        )}
      </ViewControlsProvider>
    </div>
  );
}
