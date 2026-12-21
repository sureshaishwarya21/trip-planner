"use client";

import { useState } from "react";
import { inputClass } from "@/components/ui";

export function CopyField({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex gap-2">
      <input aria-label={label} readOnly value={value} className={`${inputClass} text-sm`} onFocus={(e) => e.target.select()} />
      <button
        type="button"
        className="shrink-0 rounded-xl border border-zinc-300 px-4 text-sm font-medium dark:border-zinc-700"
        onClick={async () => {
          await navigator.clipboard.writeText(value);
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        }}
      >
        {copied ? "Copied" : "Copy"}
      </button>
    </div>
  );
}
