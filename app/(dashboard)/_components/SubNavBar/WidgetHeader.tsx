import React from "react";

type Props = {
  children: React.ReactNode;
  className?: string;
};

const WidgetHeader = ({ children, className = "" }: Props) => {
  return (
    <div
      className={`min-h-[48px] px-3 sm:px-4 py-2 flex items-center bg-cu-page border-cu-border border-b text-cu-text font-sans text-sm shrink-0 ${className}`}
    >
      {children}
    </div>
  );
};

export default WidgetHeader;
