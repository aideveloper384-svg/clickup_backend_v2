"use client";
import React, { useState } from "react";
import ItemModal from "./components/ItemModal";
import { Icons } from "@/icons/icons";
import Modal from "../components/Modal";

const ItemBar: React.FC = () => {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const openModal = () => setIsModalOpen(true);
  const closeModal = () => setIsModalOpen(false);
  const defaultTab = "Task";

  return (
    <>
      <button
        type="button"
        onClick={openModal}
        aria-label="Quick create"
        className="flex items-center gap-1.5 h-7 px-2.5 rounded-lg bg-cu-accent hover:bg-cu-accent-hover text-white text-xs font-semibold transition-colors shrink-0"
      >
        <Icons.PlusCircleIcon className="text-[14px]" />
        <span className="hidden sm:inline">New</span>
      </button>
      <Modal
        isModalOpen={isModalOpen}
        closeModal={closeModal}
        width="620px"
        height="fit-content"
        sClassName="mt-10 sm:mt-20"
      >
        <ItemModal onClose={closeModal} defaultTab={defaultTab} />
      </Modal>
    </>
  );
};

export default ItemBar;
