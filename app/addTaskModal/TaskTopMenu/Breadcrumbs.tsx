import { useEffect, useState } from "react";
import { getTaskLocation } from "@/app/server-actions/task/getTaskLocation";
import { getTaskBreadcrumbNames } from "@/lib/supabase/data";
import useGetCurrentWorkspace from "@/hooks/useGetCurrentWorkspace";

import { useParams } from "next/navigation";
import Skeleton from "react-loading-skeleton";

const Breadcrumbs = () => {
  const { workspaceId } = useGetCurrentWorkspace();
  const [names, setNames] = useState({
    spaceName: "",
    listName: "",
    taskName: "",
  });
  const params = useParams();
  const taskId = params.taskId as string;

  useEffect(() => {
    if (!workspaceId || !taskId) return;

    let active = true;
    const fetchData = async () => {
      try {
        const location = await getTaskLocation(taskId);
        if (!active || !location) return;

        const result = await getTaskBreadcrumbNames(
          location.workspaceId,
          location.spaceId,
          location.listId,
          location.taskId
        );
        if (active) setNames(result);
      } catch (error) {
        console.error("Could not load task breadcrumbs:", error);
      }
    };

    fetchData();
    return () => {
      active = false;
    };
  }, [workspaceId, taskId]);

  return (
    <div className="flex items-center gap-2">
      <div>
        {names.spaceName || (
          <Skeleton width={120} height={16} borderRadius={4} />
        )}
      </div>
      <div>/</div>
      <div>
        {names.listName || (
          <Skeleton width={120} height={16} borderRadius={4} />
        )}
      </div>
      <div>/</div>
      <div className="font-medium text-gray-900">
        {names.taskName || (
          <Skeleton width={120} height={16} borderRadius={4} />
        )}
      </div>
    </div>
  );
};

export default Breadcrumbs;
