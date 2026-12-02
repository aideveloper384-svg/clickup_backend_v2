"use client";

import React from "react";

interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
  className?: string;
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  className = "",
}: EmptyStateProps) {
  return (
    <div
      className={`flex flex-col items-center justify-center rounded-xl border border-dashed border-cu-border-strong bg-cu-surface px-6 py-10 text-center font-sans ${className}`}
    >
      {icon && (
        <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-cu-elevated border border-cu-border text-cu-text-secondary">
          {icon}
        </div>
      )}
      <h3 className="text-sm font-semibold text-cu-text">{title}</h3>
      <p className="mt-1 max-w-md text-xs leading-relaxed text-cu-text-secondary">
        {description}
      </p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
