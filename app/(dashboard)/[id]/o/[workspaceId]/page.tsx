"use client";
import { Icons } from "@/icons/icons";
import { NotYetImplementedState } from "../../../_components/ShellStates/NotYetImplementedState";

export default function SpaceOverviewPage() {
  return (
    <NotYetImplementedState
      hubName="Space Overview"
      tierLabel="Free Forever"
      icon={<Icons.DashboardIcon />}
      description="Space-level overview cards, folders, and list summaries. Select a List from the Spaces sidebar to view and manage live tasks."
      requiredCapabilities={[
        "Space-level folder aggregation and list summary cards",
        "Workload & recent activity widgets for this Space",
      ]}
    />
  );
}
