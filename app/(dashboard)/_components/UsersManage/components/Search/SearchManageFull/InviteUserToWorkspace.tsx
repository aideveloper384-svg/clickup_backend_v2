"use client";

import { useForm } from "react-hook-form";
import { Icons } from "@/icons/icons";
import { getWorkspaceById } from "@/app/server-actions/workspace/getWorkspaceById";
import { getOwnProfile, inviteToWorkspace } from "@/lib/supabase/data";
import { Role } from "@/app/server-actions/types";
import { sendInvitationEmail } from "./utils/sendEmail";
import { useMutation, useQueryClient } from "@tanstack/react-query";

interface InviteFormProps {
  openModal: () => void;
  buttonText: string;
  modalIsOpen: boolean;
}

const InviteForm: React.FC<InviteFormProps> = ({
  openModal,
  buttonText,
  modalIsOpen,
}) => {
  const {
    register,
    handleSubmit,
    formState: { errors },
    reset,
  } = useForm<{ email: string }>();

  const queryClient = useQueryClient();

  const inviteUserMutation = useMutation({
    mutationFn: async (email: string) => {
      const profile = await getOwnProfile();
      if (!profile) throw new Error("You must be signed in to invite users.");
      if (!profile.activeWorkspace) {
        throw new Error("No active workspace is selected.");
      }

      const workspace = await getWorkspaceById(profile.activeWorkspace);
      if (!workspace) throw new Error("Workspace not found");

      const role = buttonText as Role;
      await inviteToWorkspace({ email, role, workspaceId: workspace.id });
      await sendInvitationEmail(
        email,
        profile.signUpFullName,
        profile.signUpEmail,
        workspace.name
      );
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["users"] });
      queryClient.invalidateQueries({ queryKey: ["user2workspace"] });
      reset();
    },
    onError: (error) => {
      console.error("Invitation error:", error);
    },
  });

  const onSubmit = (data: { email: string }) => {
    inviteUserMutation.mutate(data.email);
  };

  return (
    <form
      onSubmit={handleSubmit(onSubmit)}
      className="flex w-full items-center h-[34px] pl-[15px]"
    >
      <div
        className={`flex w-full h-full border px-[15px] focus-within:border-gray-500 rounded-l ${
          errors.email ? "border-red-500" : "border-gray-300"
        }`}
      >
        <input
          type="text"
          placeholder="Invite by email"
          className="text-[14px] w-full h-full font-normal text-black bg-transparent outline-none"
          {...register("email", {
            required: "Email is required",
            pattern: {
              value: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
              message: "Invalid email address",
            },
          })}
        />
      </div>
      <button
        type="button"
        onClick={openModal}
        className="flex items-center px-[15px] h-full border-t border-b border-gray-300"
      >
        <div className="flex justify-center items-center w-[88px] gap-1 font-sans text-sm text-black">
          <div className="truncate max-w-[72px]">{buttonText}</div>
          <Icons.PlayWorkspace
            className={`text-[12px] text-black ${
              modalIsOpen ? "-rotate-90" : "rotate-90"
            }`}
          />
        </div>
      </button>
      <button
        type="submit"
        className="flex items-center px-[30px] text-sm font-medium text-white h-full bg-violet-700 rounded-r"
        disabled={inviteUserMutation.isPending}
      >
        {inviteUserMutation.isPending ? "Inviting..." : "Invite"}
      </button>
    </form>
  );
};

export default InviteForm;
