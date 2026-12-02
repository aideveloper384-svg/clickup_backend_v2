"use client";
import { useState } from "react";
import TaskModal from "./TaskModal";
import TaskTopMenu from "./TaskTopMenu";
import { useRouter } from "next/navigation";

export default function AddTaskModal() {
  const [, setIsModalOpen] = useState(false);
  const [isMenuOpen, setIsMenuOpen] = useState(true);
  const router = useRouter();

  const closeModal = () => {
    setIsModalOpen(false);
    router.back();
  };

  const toggleMenu = () => setIsMenuOpen((prev) => !prev);

  return (
    <>
      <div>
        <div
          className="fixed inset-0 flex justify-center bg-gray-800 bg-opacity-50 z-50"
          onClick={closeModal}
        >
          <div
            data-testid="task-detail"
            className="static flex min-w-0 max-w-full flex-col bg-white rounded-xl w-full h-[90vh] mt-[5vh] shadow-custom border border-gray-200 overflow-hidden"
            style={{ maxWidth: "calc(-40px + 100vw)" }}
            onClick={(e) => e.stopPropagation()}
          >
            <TaskTopMenu onClose={closeModal} toggleMenu={toggleMenu} />
            <div className="flex-1 min-h-0">
              <TaskModal isMenuOpen={isMenuOpen} />
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
