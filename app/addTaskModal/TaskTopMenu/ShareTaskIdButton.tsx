"use client";

import { useParams } from "next/navigation";
import React from "react";
import { useTaskById } from "@/hooks/useTaskById";

const ShareTaskIdButton = () => {
  const params = useParams();
  const taskId = params.taskId as string;
  const { data: task } = useTaskById(taskId);
  const displayId = task?.customId || taskId;

  const handleCopyToClipboard = () => {
    if (displayId) {
      navigator.clipboard.writeText(displayId).catch((error) => {
        console.error("Failed to copy task ID: ", error);
      });
    }
  };

  return (
    <button
      className="flex items-center justify-center hover:bg-gray-100 dark:hover:bg-gray-800 px-[7px] py-[3px] rounded"
      onClick={handleCopyToClipboard}
      title="Copy Task ID"
      data-testid="share-task-id-btn"
    >
      <div className="flex items-center text-xs font-sans font-mono font-medium text-gray-600 dark:text-gray-300">
        {displayId}
      </div>
    </button>
  );
};

export default ShareTaskIdButton;
