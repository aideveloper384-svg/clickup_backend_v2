import React, { useState } from "react";

const ShareButton = () => {
  const [copied, setCopied] = useState(false);
  const copyLink = () => {
    const currentUrl = window.location.href;
    navigator.clipboard
      .writeText(currentUrl)
      .then(() => {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1500);
      })
      .catch(() => setCopied(false));
  };

  return (
    <div className="flex items-center gap-1 ml-2">
      <button
        type="button"
        onClick={copyLink}
        className="flex justify-center items-center h-8 px-3 rounded-lg bg-indigo-600 text-sm text-white font-semibold"
      >
        Share
      </button>
      <button
        type="button"
        aria-label="Copy link"
        onClick={copyLink}
        className="hidden lg:flex h-8 items-center rounded-lg border border-gray-200 bg-white px-2 text-xs font-medium text-gray-700"
      >
        Copy link
      </button>
      <span className="sr-only" role="status">{copied ? "Link copied" : ""}</span>
    </div>
  );
};

export default ShareButton;
