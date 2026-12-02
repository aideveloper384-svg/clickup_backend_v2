"use client";

import React from "react";
import Link from "next/link";
import { Icons } from "@/icons/icons";
import { HiOutlineLockClosed } from "react-icons/hi2";

interface PermissionDeniedStateProps {
  title?: string;
  description?: string;
  backHref?: string;
  backLabel?: string;
}

export function PermissionDeniedState({
  title = "Permission Denied",
  description = "You do not have permission to view or manage this resource in the current workspace.",
  backHref,
  backLabel = "Back to Home",
}: PermissionDeniedStateProps) {
  return (
    <div className="flex flex-1 items-center justify-center p-6 font-sans">
      <div className="w-full max-w-md rounded-xl border border-cu-border bg-cu-elevated p-6 text-center shadow-sm">
        <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-red-500/10 text-red-500">
          <HiOutlineLockClosed className="text-[20px]" />
        </div>
        <h2 className="text-base font-semibold text-cu-text">{title}</h2>
        <p className="mt-1.5 text-xs leading-relaxed text-cu-text-secondary">
          {description}
        </p>
        {backHref && (
          <Link
            href={backHref}
            className="mt-5 inline-flex items-center justify-center gap-1.5 rounded-lg bg-cu-accent px-4 py-2 text-xs font-semibold text-white hover:bg-cu-accent-hover transition-colors"
          >
            <Icons.ArrowLeft className="text-[14px]" />
            {backLabel}
          </Link>
        )}
      </div>
    </div>
  );
}
