import type { Metadata } from "next";
import { Suspense } from "react";
import { Card, Muted, Pill } from "@/components/ui";
import { notFound } from "next/navigation";
import { requireActor } from "@/lib/auth/session";
import { getRole } from "@/lib/core/groups";
import { APP_NAME } from "@/lib/config";
import { getTripQuestions } from "@/lib/core/questions";
import { getActiveTrip } from "@/lib/core/trips";
import { QuestionsEditor } from "@/app/dashboard/[groupId]/questions-editor";

export const metadata: Metadata = { title: "Trip questions" };

export default function QuestionsPage(props: PageProps<"/dashboard/[groupId]/questions">) {
  return (
    <Suspense fallback={<Muted>Loading...</Muted>}>
      <Questions {...props} />
    </Suspense>
  );
}

async function Questions({ params }: PageProps<"/dashboard/[groupId]/questions">) {
  const { groupId } = await params;
  const actor = await requireActor(`/dashboard/${groupId}/questions`);
  // Organizers only; checked here too, since the layout renders in parallel.
  if ((await getRole(actor, groupId)) !== "organizer") notFound();
  const trip = await getActiveTrip(actor, groupId);
  if (!trip) return <Muted>Start a trip first, by text or in the chat, and {APP_NAME} drafts its questions.</Muted>;
  const questions = await getTripQuestions(actor, trip.id);
  const status = trip.questions_status as "none" | "draft" | "approved";
  return (
    <div className="grid gap-6 lg:grid-cols-3 lg:items-start">
      <Card label="Trip questions" className="flex flex-col gap-4 lg:col-span-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">This trip · {questions.length || "no"} questions</h2>
            <p className="text-sm text-muted">
              {APP_NAME} drafts these for the trip. Friends answer them by text only after you approve. Up to 8 per trip.
            </p>
          </div>
          {status === "approved" ? <Pill tone="good">Approved</Pill> : status === "draft" ? <Pill tone="warn">Needs your OK</Pill> : null}
        </div>
        <QuestionsEditor key={`${status}-${questions.map((q) => q.key).join()}`} groupId={groupId} status={status} initial={questions} />
      </Card>
      <div className="flex flex-col gap-6">
        <Card label="Already on every profile" className="flex flex-col gap-2 text-sm">
          <h2 className="font-semibold">Already on every profile</h2>
          <p className="text-muted">Home airport, dietary needs, who they&apos;re paying for, and pace. Asked once, reused on every trip.</p>
        </Card>
        <Card label="How a friend gets asked" className="flex flex-col gap-3 text-sm">
          <h2 className="font-semibold">How a friend gets asked</h2>
          <p className="self-start rounded-2xl bg-surface-2 px-3 py-2">For rooms: share a bed, share a room, or with a partner?</p>
          <p className="self-end rounded-2xl bg-me-bubble px-3 py-2 text-on-me-bubble">with my bf Rohan</p>
          <p className="self-start rounded-2xl bg-surface-2 px-3 py-2">Couples room with Rohan. Is he joining, or are you covering him?</p>
          <p className="text-muted">One question per text. Follow-ups only when an answer needs one.</p>
        </Card>
        <Card label="Asked only on the private web page" className="flex flex-col gap-2 text-sm">
          <h2 className="font-semibold">Asked only on the private web page</h2>
          <p className="text-muted">Budget comfort, accessibility needs, and citizenship (international trips only). Never asked by text.</p>
        </Card>
      </div>
    </div>
  );
}
