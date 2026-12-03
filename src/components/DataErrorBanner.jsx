import React from "react";
import { loadMembers } from "@/lib/memberStore";

/**
 * A failed gym-data load used to leave the page on its skeleton forever, which
 * reads as "still loading" when nothing is coming. This states the failure and
 * gives one action that actually re-runs the load.
 */
export default function DataErrorBanner({ error, className = "" }) {
  if (!error) return null;
  return (
    <div className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive ${className}`}>
      <span className="min-w-0">{error}</span>
      <button type="button" onClick={() => loadMembers(true)} className="shrink-0 font-semibold underline">
        Retry
      </button>
    </div>
  );
}