import React from "react";

interface ButtonProps {
  label: string;
  icon: React.ReactElement;
  active: boolean;
  onClick: () => void;
}

const ButtonProfil: React.FC<ButtonProps> = ({
  label,
  icon,
  active,
  onClick,
}) => {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`group/button flex items-center rounded-md h-8 mx-2 px-2.5 w-auto min-w-0 transition-colors ${
        active
          ? "bg-cu-accent-soft text-cu-accent-text font-medium"
          : "text-cu-text-secondary hover:bg-cu-hover hover:text-cu-text"
      }`}
    >
      <div className="flex w-full justify-between items-center">
        <div className="flex justify-center items-center h-8 w-6 shrink-0">
          {React.cloneElement(icon, {
            className: active ? "text-cu-accent-text" : "text-cu-text-secondary",
          })}
        </div>
        <div className="flex justify-start items-center flex-1 min-w-0 ml-1">
          <span className="block text-sm font-sans truncate">{label}</span>
        </div>
      </div>
    </button>
  );
};

export default ButtonProfil;
