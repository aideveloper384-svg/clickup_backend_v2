"use client";

import { useEffect, useState } from "react";
import { Icons } from "@/icons/icons";
import SearchModal from "./components/SearchModal/SearchModal";

export default function SearchBar() {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [shortcut, setShortcut] = useState("Ctrl K");

  useEffect(() => {
    if (
      typeof navigator !== "undefined" &&
      /Mac|iPhone|iPad/i.test(navigator.platform)
    ) {
      setShortcut("⌘ K");
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setIsModalOpen((prev) => !prev);
      } else if (event.key === "Escape") {
        setIsModalOpen(false);
      }
    };

    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  const openModal = () => setIsModalOpen(true);
  const closeModal = () => setIsModalOpen(false);

  return (
    <>
      <div className="flex flex-1 items-center justify-center min-w-0 max-w-md">
        <button
          type="button"
          onClick={openModal}
          aria-label="Search workspace"
          className="hidden sm:flex items-center justify-between w-full h-7 px-3 rounded-lg bg-white/10 hover:bg-white/15 border border-white/10 text-cu-topbar-text transition-colors"
        >
          <span className="flex items-center gap-2 min-w-0">
            <Icons.SearchIcon className="text-[14px] shrink-0 text-cu-topbar-muted" />
            <span className="truncate text-xs text-cu-topbar-muted">
              Search tasks, lists, spaces...
            </span>
          </span>
          <span className="ml-2 shrink-0 rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-medium text-cu-topbar-muted">
            {shortcut}
          </span>
        </button>

        <button
          type="button"
          onClick={openModal}
          aria-label="Search workspace"
          className="flex sm:hidden h-7 w-7 items-center justify-center rounded-md bg-white/10 hover:bg-white/15 text-cu-topbar-text transition-colors"
        >
          <Icons.SearchIcon className="text-[14px]" />
        </button>
      </div>

      {isModalOpen && (
        <div
          className="fixed inset-0 flex items-start justify-center bg-black/50 p-3 sm:pt-20 z-50"
          onClick={closeModal}
        >
          <div
            className="bg-cu-elevated text-cu-text rounded-xl w-full max-w-[640px] max-h-[80vh] flex flex-col shadow-custom border border-cu-border overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <SearchModal onClose={closeModal} />
          </div>
        </div>
      )}
    </>
  );
}
