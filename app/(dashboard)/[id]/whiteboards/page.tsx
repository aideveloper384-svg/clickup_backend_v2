"use client";
import { Icons } from "@/icons/icons";
import { NotYetImplementedState } from "../../_components/ShellStates/NotYetImplementedState";

export default function WhiteboardsPage() {
  return (
    <NotYetImplementedState
      hubName="Whiteboards"
      tierLabel="Free Forever / Unlimited"
      icon={<Icons.WhiteboardIcon />}
      description="Visual brainstorming canvases for diagramming and converting sticky notes into workspace tasks."
      requiredCapabilities={[
        "Postgres whiteboards & canvas_elements persistence with workspace RLS",
        "Canvas serialization and task-conversion actions",
      ]}
    />
  );
}
