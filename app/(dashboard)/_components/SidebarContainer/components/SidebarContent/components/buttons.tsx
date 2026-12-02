"use client";

import { Icons } from "@/icons/icons";
import React from "react";

export interface SidebarNavItem {
  label: string;
  path: string;
  icon: React.ReactElement;
  implemented: boolean;
}

const buttons: SidebarNavItem[] = [
  {
    label: "Home",
    path: "home",
    icon: <Icons.HomeIcon className="text-[17px]" />,
    implemented: true,
  },
  {
    label: "Inbox",
    path: "inbox",
    icon: <Icons.InboxIcon className="text-[17px]" />,
    implemented: false,
  },
  {
    label: "Docs",
    path: "docs",
    icon: <Icons.DocIcon className="text-[17px]" />,
    implemented: false,
  },
  {
    label: "Dashboards",
    path: "dashboards",
    icon: <Icons.DashboardTopIcon className="text-[17px]" />,
    implemented: false,
  },
  {
    label: "Whiteboards",
    path: "whiteboards",
    icon: <Icons.WhiteboardIcon className="text-[17px]" />,
    implemented: false,
  },
  {
    label: "Pulse",
    path: "pulse",
    icon: <Icons.SignalIcon className="text-[17px]" />,
    implemented: false,
  },
  {
    label: "Goals",
    path: "goals",
    icon: <Icons.TrophyIcon className="text-[17px]" />,
    implemented: false,
  },
  {
    label: "Timesheets",
    path: "timesheets",
    icon: <Icons.StopWatchIcon className="text-[17px]" />,
    implemented: false,
  },
];

export default buttons;
