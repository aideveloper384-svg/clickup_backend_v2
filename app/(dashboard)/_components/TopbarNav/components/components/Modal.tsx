import React, { ReactNode } from "react";

interface ModalProps {
  isModalOpen: boolean;
  closeModal: () => void;
  children: ReactNode;
  width: string;
  height: string;
  sClassName?: string;
}

const Modal: React.FC<ModalProps> = ({
  isModalOpen,
  closeModal,
  children,
  width,
  height,
  sClassName = "",
}) => {
  if (!isModalOpen) return null;

  return (
    <div
      className="fixed inset-0 flex items-start justify-center bg-black/50 p-3 sm:p-4 z-50 overflow-y-auto"
      onClick={closeModal}
    >
      <div
        className={`bg-cu-elevated text-cu-text rounded-xl shadow-custom border border-cu-border w-full ${sClassName}`}
        style={{ maxWidth: width, height }}
        onClick={(e) => e.stopPropagation()}
      >
        {children}
      </div>
    </div>
  );
};

export default Modal;
