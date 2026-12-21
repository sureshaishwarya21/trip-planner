"use client";

import { useActionState } from "react";
import { createGroupAction } from "@/app/groups/actions";
import { ErrorText, buttonClass, inputClass } from "@/components/ui";

export function CreateGroupForm() {
  const [error, action, pending] = useActionState(createGroupAction, null);
  return (
    <form action={action} className="flex flex-col gap-3">
      <label htmlFor="group-name" className="text-sm font-medium">
        Group name
      </label>
      <input id="group-name" name="name" maxLength={80} required className={inputClass} />
      {error ? <ErrorText>{error}</ErrorText> : null}
      <button type="submit" disabled={pending} className={buttonClass}>
        {pending ? "Creating..." : "Create group"}
      </button>
    </form>
  );
}
