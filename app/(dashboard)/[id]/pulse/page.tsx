"use client";
import { Icons } from "@/icons/icons";
import { NotYetImplementedState } from "../../_components/ShellStates/NotYetImplementedState";

export default function PulsePage() {
  return (
    <NotYetImplementedState
      hubName="Pulse"
      tierLabel="Unlimited"
      icon={<Icons.SignalIcon />}
      description="Real-time team activity feed showing who is online and active task updates across the workspace."
      requiredCapabilities={[
        "Workspace activity audit feed backed by Postgres + Supabase Realtime",
        "Presence channel scoped to authenticated workspace members",
      ]}
    />
  );
}
