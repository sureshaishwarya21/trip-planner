"use server";

import { redirect } from "next/navigation";
import { consumeLinkToken } from "@/lib/auth/link-tokens";
import { startSessionFor } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

export async function continueWithLink(form: FormData): Promise<void> {
  const raw = String(form.get("token") ?? "");
  const used = await consumeLinkToken(raw);
  if (!used) redirect(`/l/${encodeURIComponent(raw.slice(0, 64))}?expired=1`);
  await startSessionFor(used.userId, await createClient());
  redirect(used.destination);
}
