"use client";

import React from "react";
import { FcGoogle } from "react-icons/fc";
import { TiWarning } from "react-icons/ti";
import useLoginWithGoogle from "../login/_hooks/useLoginWithGoogle";

const LogInWithGoogle = () => {
  const { handleLoginWithGoogle, error } = useLoginWithGoogle();
  return (
    <div className="w-full">
      <button
        onClick={handleLoginWithGoogle}
        className="relative flex flex-row items-center justify-center bg-transparent border border-gray-300 rounded-md font-medium w-full p-2 hover:bg-gray-100 text-gray-700"
        type="button">
        <FcGoogle className="absolute left-4" size={20} />
        <p className="flex justify-center">Continue with Google</p>
      </button>
      {error && (
        <div className="flex flex-row text-red-500 gap-1 items-center mt-1">
          <TiWarning />
          <p className="text-xs font-semibold">{error}</p>
        </div>
      )}
    </div>
  );
};

export default LogInWithGoogle;
