"use client";
import React, { useState } from "react";
import SubBarNavTop from "./SubBarNavTop";
import SubBarNavHeader from "./SubBarNavHeader";
import SubBarNavFilters from "./SubBarNavFilters";

interface ViewsBarContainerProps {
  spaceName?: string;
  activeView?: string;
  onSelectView?: (view: string) => void;
}

const ViewsBarContainer = ({
  spaceName = "Everything",
  activeView = "list",
  onSelectView,
}: ViewsBarContainerProps) => {
  const [subBarNavHeaderActive, setSubBarNavHeaderActive] = useState(false);
  const [subBarNavFilterActive, setSubBarNavFilterActive] = useState(false);

  return (
    <div className="min-w-0">
      <SubBarNavHeader
        spaceName={spaceName}
        subBarNavHeaderActive={subBarNavHeaderActive}
      />
      <SubBarNavTop
        subBarNavHeaderActive={subBarNavHeaderActive}
        setSubBarNavHeaderActive={setSubBarNavHeaderActive}
        setSubBarNavFilterActive={setSubBarNavFilterActive}
        activeView={activeView}
        onSelectView={onSelectView}
      />
      <SubBarNavFilters
        subBarNavFilterActive={subBarNavFilterActive}
        subBarNavHeaderActive={subBarNavHeaderActive}
      />
    </div>
  );
};

export default ViewsBarContainer;
