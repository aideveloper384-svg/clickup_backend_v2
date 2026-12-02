"use client";
import { Icons } from "@/icons/icons";
import { NotYetImplementedState } from "../../_components/ShellStates/NotYetImplementedState";

export default function DashboardsPage() {
  return (
    <NotYetImplementedState
      hubName="Dashboards"
      tierLabel="Free Forever / Unlimited"
      icon={<Icons.DashboardTopIcon />}
      description="Customizable workspace reporting dashboards with task velocity, workload, and status breakdown widgets."
      requiredCapabilities={[
        "Postgres dashboards & dashboard_widgets tables with workspace RLS",
        "Live SQL aggregation queries over tasks and time estimates",
      ]}
    />
  );
}
