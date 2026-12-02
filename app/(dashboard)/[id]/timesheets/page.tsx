"use client";
import { Icons } from "@/icons/icons";
import { NotYetImplementedState } from "../../_components/ShellStates/NotYetImplementedState";

export default function TimesheetsPage() {
  return (
    <NotYetImplementedState
      hubName="Timesheets"
      tierLabel="Business"
      icon={<Icons.StopWatchIcon />}
      description="Weekly time tracking logs, billable hours, and per-member time entry reporting across tasks."
      requiredCapabilities={[
        "Postgres time_entries table linked to tasks and auth.uid()",
        "Start/stop timer and weekly timesheet aggregation queries",
      ]}
    />
  );
}
