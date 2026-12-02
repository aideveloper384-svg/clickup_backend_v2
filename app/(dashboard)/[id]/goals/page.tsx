"use client";
import { Icons } from "@/icons/icons";
import { NotYetImplementedState } from "../../_components/ShellStates/NotYetImplementedState";

export default function GoalsPage() {
  return (
    <NotYetImplementedState
      hubName="Goals"
      tierLabel="Business"
      icon={<Icons.TrophyIcon />}
      description="OKRs and measurable targets linked directly to workspace tasks, lists, and numerical milestones."
      requiredCapabilities={[
        "Postgres goals & goal_targets tables with workspace RLS",
        "Automatic rollup progress from linked tasks",
      ]}
    />
  );
}
