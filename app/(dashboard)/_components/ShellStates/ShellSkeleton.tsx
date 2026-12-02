"use client";

import React from "react";

function PulseBlock({ className = "" }: { className?: string }) {
  return (
    <div
      className={`animate-pulse rounded-md bg-cu-hover ${className}`}
      aria-hidden="true"
    />
  );
}

export function ListViewSkeleton() {
  return (
    <div className="p-4 sm:p-6 space-y-5 w-full max-w-6xl">
      <div className="flex items-center gap-3">
        <PulseBlock className="h-7 w-7 rounded-lg" />
        <PulseBlock className="h-5 w-44" />
      </div>

      <div className="rounded-xl border border-cu-border bg-cu-surface overflow-hidden">
        <div className="flex items-center gap-4 border-b border-cu-border bg-cu-elevated px-4 py-3">
          <PulseBlock className="h-3 w-24 flex-1" />
          <PulseBlock className="h-3 w-20 hidden sm:block" />
          <PulseBlock className="h-3 w-16 hidden sm:block" />
          <PulseBlock className="h-3 w-16" />
        </div>
        <div className="divide-y divide-cu-border">
          {Array.from({ length: 4 }).map((_, index) => (
            <div
              key={index}
              className="flex items-center gap-4 px-4 py-3.5 bg-cu-page"
            >
              <PulseBlock className="h-2.5 w-2.5 rounded-full shrink-0" />
              <PulseBlock className="h-4 w-48 flex-1" />
              <PulseBlock className="h-5 w-16 rounded-full hidden sm:block" />
              <PulseBlock className="h-5 w-20 rounded-full" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function SidebarTreeSkeleton() {
  return (
    <div className="space-y-2 px-2 py-2" aria-label="Loading spaces">
      {Array.from({ length: 3 }).map((_, index) => (
        <div key={index} className="flex items-center gap-2 px-1 py-1">
          <PulseBlock className="h-5 w-5 rounded shrink-0" />
          <PulseBlock className="h-3.5 flex-1" />
        </div>
      ))}
    </div>
  );
}
