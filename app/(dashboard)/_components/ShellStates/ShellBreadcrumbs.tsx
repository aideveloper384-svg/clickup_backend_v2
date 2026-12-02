"use client";

import React from "react";
import Link from "next/link";
import { Icons } from "@/icons/icons";

export interface BreadcrumbItem {
  label: string;
  href?: string;
  icon?: React.ReactNode;
}

interface ShellBreadcrumbsProps {
  items: BreadcrumbItem[];
  className?: string;
}

export function ShellBreadcrumbs({
  items,
  className = "",
}: ShellBreadcrumbsProps) {
  if (items.length === 0) return null;

  return (
    <nav
      aria-label="Breadcrumb"
      className={`flex items-center gap-1.5 min-w-0 text-[13px] font-sans ${className}`}
    >
      {items.map((item, idx) => {
        const isLast = idx === items.length - 1;
        return (
          <React.Fragment key={`${item.label}-${idx}`}>
            {idx > 0 && (
              <span
                aria-hidden="true"
                className="text-cu-text-muted select-none shrink-0"
              >
                /
              </span>
            )}
            {item.href && !isLast ? (
              <Link
                href={item.href}
                className="flex items-center gap-1.5 min-w-0 max-w-[160px] sm:max-w-[220px] px-1.5 py-0.5 rounded-md text-cu-text-secondary hover:text-cu-text hover:bg-cu-hover transition-colors"
              >
                {item.icon && <span className="shrink-0">{item.icon}</span>}
                <span className="truncate">{item.label}</span>
              </Link>
            ) : (
              <span
                aria-current={isLast ? "page" : undefined}
                className={`flex items-center gap-1.5 min-w-0 px-1.5 py-0.5 rounded-md ${
                  isLast
                    ? "font-semibold text-cu-text"
                    : "text-cu-text-secondary"
                }`}
              >
                {item.icon && <span className="shrink-0">{item.icon}</span>}
                <span className="truncate">{item.label}</span>
              </span>
            )}
          </React.Fragment>
        );
      })}
    </nav>
  );
}

export function WorkspaceBadgeIcon({ name }: { name?: string }) {
  const initial = (name || "W").trim().charAt(0).toUpperCase() || "W";
  return (
    <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded bg-emerald-600 text-[10px] font-bold text-white">
      {initial}
    </span>
  );
}

export function ListBadgeIcon() {
  return <Icons.ListOutline className="text-[14px] text-cu-text-secondary" />;
}
