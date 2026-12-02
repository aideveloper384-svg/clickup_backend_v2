import React, { Dispatch, SetStateAction, useEffect, useRef } from "react";
import { TaskRowEditableCell } from "./TaskTableRow";
import { useOnClickOutside } from "@/hooks/useOnClickOutside";
import { StatusIcon } from "./StatusIcon";
import { Icons } from "@/icons/icons";
import { useUpdateTaskForm } from "@/app/(dashboard)/_hooks/useUpdateTaskForm";
import { useUpdateTask } from "@/hooks/useUpdateTask";
import { useTaskFormContext } from "@/context/FormProviders/TaskFormProvider";
import { TaskStatus } from "../../[id]/home/types";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import useGetCurrentWorkspace from "@/hooks/useGetCurrentWorkspace";
import { useData } from "@/context/DataProvider/DataProvider";
import {
  getCustomStatuses,
  updateTaskExtendedFields,
} from "@/lib/supabase/taskLifecycle";
import { statusFromDb, statusGroupToDbStatus } from "@/lib/supabase/mappers";

type EditStatusProps = {
  setTaskRowEditableCell?: Dispatch<SetStateAction<TaskRowEditableCell>>;
  setStatusMenuOpen?: Dispatch<SetStateAction<boolean>>;
};

export const EditStatus = ({
  setTaskRowEditableCell,
  setStatusMenuOpen,
}: EditStatusProps) => {
  const statusRef = useRef(null);
  const { updateTaskForm } = useUpdateTaskForm();
  const { mutate, isSuccess } = useUpdateTask();
  const { formData } = useTaskFormContext();
  const { workspaceId } = useGetCurrentWorkspace();
  const { listId } = useData();
  const queryClient = useQueryClient();

  const { data: customStatuses = [] } = useQuery({
    queryKey: ["customStatuses", workspaceId, listId],
    queryFn: () => getCustomStatuses(workspaceId as string, listId || undefined),
    enabled: Boolean(workspaceId),
  });

  useOnClickOutside(statusRef, () => {
    if (setTaskRowEditableCell) setTaskRowEditableCell("");
    else if (setStatusMenuOpen) setStatusMenuOpen(false);
  });

  useEffect(() => {
    if (isSuccess && setTaskRowEditableCell) {
      setTaskRowEditableCell("");
    }
  }, [isSuccess, setTaskRowEditableCell]);

  useEffect(() => {
    if (isSuccess && setStatusMenuOpen) {
      setStatusMenuOpen(false);
    }
  }, [isSuccess, setStatusMenuOpen]);

  const closePopup = () => {
    if (setTaskRowEditableCell) setTaskRowEditableCell("");
    else if (setStatusMenuOpen) setStatusMenuOpen(false);
  };

  return (
    <div
      className="absolute top-8 z-20 bg-white dark:bg-cu-elevated border border-cu-border rounded-lg shadow-customPopupTableShadow w-fit min-w-[160px] p-2"
      ref={statusRef}
    >
      {Object.keys(TaskStatus).map((key) => {
        const statusValue = TaskStatus[key as keyof typeof TaskStatus];
        const isSelected = formData.status === statusValue && !formData.statusId;

        return (
          <div
            key={key}
            className="flex flex-row px-2 py-1 gap-2 hover:bg-zinc-100 dark:hover:bg-cu-hover rounded-lg justify-between cursor-pointer"
            onClick={async (e) => {
              e.stopPropagation();
              updateTaskForm("status", statusValue);
              mutate();
              if (formData.id && (formData.statusId || formData.statusLabel)) {
                await updateTaskExtendedFields(formData.id, {
                  statusId: null,
                  statusLabel: "",
                });
                queryClient.invalidateQueries({ queryKey: ["tasks"] });
              }
            }}
          >
            <div className="flex flex-row gap-2 items-center">
              <StatusIcon taskStatus={statusValue} />
              <p
                className={`text-xs uppercase font-semibold text-nowrap ${
                  isSelected ? "text-cu-text" : "text-gray-600 dark:text-cu-text-secondary"
                }`}
              >
                {statusValue}
              </p>
            </div>
            {isSelected && <Icons.IoMdCheckmark color="indigo" />}
          </div>
        );
      })}

      {customStatuses.length > 0 && (
        <>
          <div className="my-1 border-t border-cu-border pt-1 px-2 text-[10px] font-semibold uppercase tracking-wider text-cu-text-muted">
            Custom
          </div>
          {customStatuses.map((cs) => {
            const isSelected = formData.statusId === cs.id;
            return (
              <div
                key={cs.id}
                className="flex flex-row px-2 py-1 gap-2 hover:bg-zinc-100 dark:hover:bg-cu-hover rounded-lg justify-between cursor-pointer"
                onClick={async (e) => {
                  e.stopPropagation();
                  if (!formData.id) return;
                  const mappedStatus = statusFromDb(
                    statusGroupToDbStatus(cs.statusGroup)
                  );
                  await updateTaskExtendedFields(formData.id, {
                    status: mappedStatus,
                    statusId: cs.id,
                    statusGroup: cs.statusGroup,
                    statusLabel: cs.name,
                  });
                  await Promise.all([
                    queryClient.invalidateQueries({ queryKey: ["tasks"] }),
                    queryClient.invalidateQueries({ queryKey: ["task", formData.id] }),
                  ]);
                  closePopup();
                }}
              >
                <div className="flex flex-row gap-2 items-center">
                  <span
                    className="h-2.5 w-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: cs.color }}
                  />
                  <span className="text-xs uppercase font-semibold text-nowrap text-cu-text">
                    {cs.name}
                  </span>
                </div>
                {isSelected && <Icons.IoMdCheckmark color="indigo" />}
              </div>
            );
          })}
        </>
      )}
    </div>
  );
};
