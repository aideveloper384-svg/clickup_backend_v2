"use client";
import React, { useState } from "react";
import { Icons } from "../../../../icons/icons";
import ButtonVariant1 from "../../../../components/ButtonVariant1";
import ViewBarNavTop from "./ViewBarNavTop";

interface Props {
  setSubBarNavHeaderActive: React.Dispatch<React.SetStateAction<boolean>>;
  subBarNavHeaderActive: boolean;
  setSubBarNavFilterActive: React.Dispatch<React.SetStateAction<boolean>>;
  activeView?: string;
  onSelectView?: (view: string) => void;
}

const SubBarNavTop = ({
  setSubBarNavHeaderActive,
  subBarNavHeaderActive,
  setSubBarNavFilterActive,
  activeView: controlledActiveView,
  onSelectView,
}: Props) => {
  const [internalActiveView, setInternalActiveView] = useState<string>("list");
  const activeButton = controlledActiveView ?? internalActiveView;

  const selectView = (view: string) => {
    setInternalActiveView(view);
    onSelectView?.(view);
  };

  return (
    <nav
      className={`text-cu-text-secondary bg-cu-page border-cu-border border-b font-sans font-medium flex flex-wrap items-center justify-between gap-2 transition-all duration-300 ${
        subBarNavHeaderActive ? "px-4 sm:px-8" : "px-3 sm:px-4"
      }`}
    >
      <div className="flex items-center min-w-0 h-11 text-sm capitalize overflow-x-auto gap-1.5">
        <ButtonVariant1
          testId="view-tab-list"
          onClick={() => selectView("list")}
          isActive={activeButton === "list"}
        >
          <Icons.ListUlicon className="text-[14px]" />
          list
        </ButtonVariant1>
        <ButtonVariant1
          testId="view-tab-board"
          onClick={() => selectView("board")}
          isActive={activeButton === "board"}
        >
          <Icons.BoardIcon className="text-[14px]" />
          board
        </ButtonVariant1>
        <ButtonVariant1
          testId="view-tab-calendar"
          onClick={() => selectView("calendar")}
          isActive={activeButton === "calendar"}
        >
          <Icons.CalendarIcon
            className="text-[14px]"
            style={{ strokeWidth: "2.4px" }}
          />
          calendar
        </ButtonVariant1>
        <ButtonVariant1
          testId="view-tab-gantt"
          onClick={() => selectView("gantt")}
          isActive={activeButton === "gantt"}
        >
          <Icons.GantIcon className="text-[14px]" />
          gantt
        </ButtonVariant1>
        <ButtonVariant1
          testId="view-tab-table"
          onClick={() => selectView("table")}
          isActive={activeButton === "table"}
        >
          <Icons.TeableIcon className="text-[14px]" />
          table
        </ButtonVariant1>
      </div>
      <ViewBarNavTop
        activeButton={activeButton}
        setSubBarNavHeaderActive={setSubBarNavHeaderActive}
        subBarNavHeaderActive={subBarNavHeaderActive}
        setSubBarNavFilterActive={setSubBarNavFilterActive}
      />
    </nav>
  );
};

export default SubBarNavTop;
