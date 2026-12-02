"use client";

import React from "react";
import { useParams, usePathname, useRouter } from "next/navigation";
import { useUserProfile } from "@/hooks/useUserProfile";
import useGetCurrentWorkspace from "@/hooks/useGetCurrentWorkspace";
import buttonsSettingMenu from "./components/buttonsSettingMenu";
import ButtonProfil from "./components/ButtonProfil";

export default function ButtonRender() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useParams();
  const { workspaceId: activeWorkspaceId } = useGetCurrentWorkspace();
  const workspaceId =
    (typeof params?.id === "string" && params.id) || activeWorkspaceId || "";
  const { userData } = useUserProfile();

  const visibleButtons = [
    { ...buttonsSettingMenu[4], path: "setting/profile" },
    { ...buttonsSettingMenu[5], label: "People", path: "setting/users" },
  ];

  const handleButtonClick = (targetPath: string) => {
    if (!workspaceId) return;
    router.push(`/${workspaceId}/${targetPath}`);
  };

  return (
    <div className="flex flex-col rounded-lg w-full h-auto py-2">
      <div className="px-4 py-1.5 font-sans text-[11px] uppercase font-semibold text-cu-text-muted truncate">
        {userData?.signUpFullName || "Personal"}
      </div>
      {visibleButtons.map((button) => (
        <ButtonProfil
          key={button.path}
          label={button.label}
          icon={button.icon}
          active={pathname.includes(button.path)}
          onClick={() => handleButtonClick(button.path)}
        />
      ))}
    </div>
  );
}
