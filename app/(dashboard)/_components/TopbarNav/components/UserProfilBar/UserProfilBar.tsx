"use client";

import React, { useEffect, useRef, useState } from "react";
import { Icons } from "@/icons/icons";
import UserProfilModal from "./components/UserProfilModal/UserProfilModal";
import useFetchUserInitial from "./components/useFetchUserInitial";

export default function UserProfilBar() {
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const { userInitial } = useFetchUserInitial();
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onClickOutside = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setIsModalOpen(false);
      }
    };
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, []);

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        aria-label="Open profile menu"
        aria-expanded={isModalOpen}
        onClick={() => setIsModalOpen((prev) => !prev)}
        className="relative flex items-center gap-1 bg-white/10 hover:bg-white/15 rounded-full border border-transparent hover:border-white/25 h-7 pl-1 pr-1.5 transition-colors"
      >
        <span className="relative flex justify-center items-center h-5 w-5 bg-sky-500 rounded-full font-semibold text-white text-[11px] font-sans">
          {userInitial || "U"}
          <span className="absolute -bottom-0.5 -right-0.5 h-2 w-2 bg-emerald-500 rounded-full border border-cu-topbar" />
        </span>
        <Icons.ArrowDownIcon className="text-[10px] text-cu-topbar-muted" />
      </button>

      {isModalOpen && (
        <div className="absolute right-0 top-full mt-2 w-72 max-w-[calc(100vw-24px)] bg-cu-elevated text-cu-text rounded-xl shadow-2xl border border-cu-border z-50 overflow-hidden">
          <UserProfilModal onClose={() => setIsModalOpen(false)} />
        </div>
      )}
    </div>
  );
}
