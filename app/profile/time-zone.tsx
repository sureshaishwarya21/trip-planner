"use client";

import { useState, useTransition } from "react";
import { setTimeZoneAction } from "@/app/profile/actions";

const ZONES: [string, string][] = [
  ["America/Los_Angeles", "Pacific"],
  ["America/Denver", "Mountain"],
  ["America/Phoenix", "Arizona"],
  ["America/Chicago", "Central"],
  ["America/New_York", "Eastern"],
  ["America/Anchorage", "Alaska"],
  ["Pacific/Honolulu", "Hawaii"],
  ["Europe/London", "London"],
  ["Europe/Paris", "Central Europe"],
  ["Asia/Kolkata", "India"],
  ["Asia/Tokyo", "Japan"],
];

/** Time zone for text quiet hours (9am to 8pm). Blank uses the phone's area code. */
export function TimeZoneField({ initial, appName }: { initial: string | null; appName: string }) {
  const [value, setValue] = useState(initial ?? "");
  const [status, setStatus] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const options = value && !ZONES.some(([z]) => z === value) ? [[value, value] as [string, string], ...ZONES] : ZONES;
  return (
    <div className="flex flex-col gap-2">
      <label className="flex flex-col gap-1 text-sm">
        <span className="font-medium">Your time zone</span>
        <span className="text-muted">{appName} only texts reminders from 9am to 8pm your time.</span>
        <select
          value={value}
          disabled={pending}
          onChange={(e) => {
            const tz = e.target.value;
            setValue(tz);
            start(async () => {
              const r = await setTimeZoneAction(tz || null);
              setStatus(r.ok ? "Saved" : r.error);
            });
          }}
          className="rounded-xl border border-line bg-surface px-3 py-2"
        >
          <option value="">Use my phone&apos;s area code</option>
          {options.map(([z, label]) => <option key={z} value={z}>{label}</option>)}
        </select>
      </label>
      {status ? <p role="status" className="text-sm">{status}</p> : null}
    </div>
  );
}
