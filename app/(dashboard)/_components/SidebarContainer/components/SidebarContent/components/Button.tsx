import React from "react";

interface ButtonProps {
  label: string;
  icon: React.ReactElement;
  active: boolean;
  implemented?: boolean;
  onClick: () => void;
  width: number;
}

const Button: React.FC<ButtonProps> = ({
  label,
  icon,
  active,
  implemented = true,
  onClick,
  width,
}) => {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`group/button flex items-center rounded-md h-8 w-full px-2 mb-0.5 min-w-0 transition-colors ${
        width < 180 ? "justify-center" : ""
      } ${
        active
          ? "bg-cu-accent-soft text-cu-accent-text font-medium"
          : "text-cu-text-secondary hover:bg-cu-hover hover:text-cu-text"
      }`}
    >
      <div className="flex w-full justify-between items-center gap-2 min-w-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            className={`flex justify-center items-center w-5 h-5 shrink-0 ${
              active
                ? "text-cu-accent-text"
                : "text-cu-text-secondary group-hover/button:text-cu-text"
            }`}
          >
            {icon}
          </span>
          {width >= 180 && (
            <span className="block text-[13px] font-sans truncate">
              {label}
            </span>
          )}
        </div>
        {width >= 180 && !implemented && (
          <span className="shrink-0 text-[10px] font-medium text-cu-text-muted opacity-0 group-hover/button:opacity-100 transition-opacity">
            NYI
          </span>
        )}
      </div>
    </button>
  );
};

export default Button;
