"use client";

import { createClient } from "@/lib/supabase/client";
import { friendlyErrorMessage } from "@/lib/supabase/auth";
import useLogoutHandler from "@/app/(auth)/login/_hooks/useLogoutHandler";

export default function SettingDangerZone() {
  const { handleLogout } = useLogoutHandler();

  const handleDeleteAccount = async () => {
    const supabase = createClient();
    try {
      const { data, error } = await supabase.rpc("delete_current_user");
      if (error) throw error;
      if (data !== true) throw new Error("Account deletion was not completed.");
      await handleLogout();
      alert("Account successfully deleted");
    } catch (err) {
      console.error("Failed to delete account:", err);
      alert(`Failed to delete account: ${friendlyErrorMessage(err)}`);
    }
  };

  return (
    <div className="grid gap-x-9 gap-y-6 grid-cols-1 lg:grid-cols-custom-grid pb-6">
      <div className="flex flex-col gap-y-1">
        <h2 className="font-sans text-sm/snug font-medium text-cu-text">
          Danger zone
        </h2>
        <p className="font-sans text-xs/6 text-cu-text-secondary">
          Proceed with caution.
        </p>
      </div>
      <div className="block">
        <div className="flex flex-col sm:flex-row sm:justify-between gap-4">
          <div className="font-sans text-sm/snug text-cu-text-secondary">
            Log out all sessions including any session on mobile, iPad, and
            other browsers
          </div>
          <div className="flex flex-col items-start sm:items-end shrink-0">
            <button
              className="px-[11px] w-auto border h-8 mb-3 rounded-md border-gray-200 font-sans text-sm/snug font-medium text-gray-700"
              onClick={handleLogout}
            >
              Log out of all sessions
            </button>
            <button
              className="px-[11px] max-w-fit border h-8 rounded-md bg-red-600 font-sans text-sm/snug font-medium text-white"
              onClick={handleDeleteAccount}
            >
              Delete account
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
