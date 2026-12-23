import { notFound } from "next/navigation";
import { isAdmin } from "@/lib/admin/costs";
import { learningNote } from "@/lib/admin/learning-note";
import { learningNoteInput } from "@/lib/admin/metrics-report";
import { getActor } from "@/lib/auth/session";

/** The month's learning note as Markdown, for docs/learned/. PM only. */
export async function GET() {
  const actor = await getActor();
  if (!actor || !isAdmin(actor.userId)) notFound();
  const input = await learningNoteInput();
  return new Response(learningNote(input), {
    headers: { "content-type": "text/markdown; charset=utf-8", "content-disposition": `attachment; filename="${input.month}.md"`, "cache-control": "no-store" },
  });
}
