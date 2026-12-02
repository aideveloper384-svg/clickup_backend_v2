import { useUserProfileForm } from "@/context/FormProviders/UserProfileFormProvider";
import { updateUser } from "@/app/server-actions/user/updateUser";
import { useMutation } from "@tanstack/react-query";
import React from "react";
import { useUser } from "@/context/DataProvider/UserDataProvider";
import { createClient } from "@/lib/supabase/client";
import { friendlyErrorMessage } from "@/lib/supabase/auth";
import { useRouter } from "next/navigation";

const SettingSaveButton = () => {
  const { getValues, resetField } = useUserProfileForm();
  const { userId } = useUser();
  const router = useRouter();

  const { mutate, isPending } = useMutation({
    mutationFn: async () => {
      const { signUpFullName, password } = getValues();
      if (!userId) throw new Error("You must be signed in to save changes.");

      await updateUser(userId as string, undefined, signUpFullName);

      const supabase = createClient();
      const trimmedPassword = password?.trim();
      const { error } = await supabase.auth.updateUser({
        data: { full_name: signUpFullName },
        ...(trimmedPassword ? { password: trimmedPassword } : {}),
      });

      if (error) {
        const message = friendlyErrorMessage(error).toLowerCase();
        if (message.includes("reauthentication") || message.includes("recent login")) {
          alert("You must sign in again before changing your password.");
          setTimeout(async () => {
            await supabase.auth.signOut();
            router.push("/login");
          }, 2000);
          return;
        }
        alert("Could not update your account settings.");
        console.error("Account update error:", error);
      }
    },
    onSuccess: () => {
      resetField("password");
    },
    onError: (error) => {
      console.error("Błąd przy aktualizacji:", error);
    },
  });

  return (
    <div className="sticky bottom-0 flex justify-end w-auto pl-12 py-3 border-t border-gray-200 bg-white">
      <button
        className="px-[11px] max-w-fit border h-10 rounded-md bg-blue-600 font-sans text-sm/snug font-medium text-white disabled:opacity-50"
        onClick={() => mutate()}
        disabled={isPending}
      >
        {isPending ? "Saving..." : "Save changes"}
      </button>
    </div>
  );
};

export default SettingSaveButton;
