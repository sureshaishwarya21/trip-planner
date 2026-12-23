"use client";

import { useState, useTransition } from "react";
import { saveField } from "@/app/profile/actions";

/** "Don't use my trips to improve <app>" (PR D). Trips they organize then count in cost totals only. */
export function LearningOptOut({ initial, appName }: { initial: boolean; appName: string }) {
  const [on, setOn] = useState(initial);
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [, startTransition] = useTransition();
  return (
    <div className="flex flex-col gap-2">
      <label className="flex items-start gap-3 text-sm">
        <input
          type="checkbox"
          className="mt-0.5 h-4 w-4"
          checked={on}
          onChange={(e) => {
            const next = e.target.checked;
            setOn(next);
            setStatus("saving");
            startTransition(async () => {
              const r = await saveField("learning_opt_out", next).catch(() => ({ ok: false as const, error: "" }));
              if (r.ok) setStatus("saved");
              else {
                setOn(!next);
                setStatus("error");
              }
            });
          }}
        />
        <span>
          <span className="font-medium">{`Don't use my trips to improve ${appName}`}</span>
          <span className="block text-muted">
            {`${appName} learns from anonymous totals, like which destinations groups pick and where planning stalls. Nothing that names you or your group is kept. With this on, trips you organize are left out.`}
          </span>
        </span>
      </label>
      <span aria-live="polite" className="h-4 text-xs text-muted">
        {status === "saving" ? "Saving..." : status === "saved" ? "Saved" : status === "error" ? "Couldn't save. Try again." : ""}
      </span>
    </div>
  );
}
