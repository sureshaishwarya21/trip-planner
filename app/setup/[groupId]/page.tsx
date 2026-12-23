import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Header } from "@/components/header";
import { Muted, Page } from "@/components/ui";
import { requireActor } from "@/lib/auth/session";
import { getGroup } from "@/lib/core/groups";
import { getMyProfile } from "@/lib/core/profiles";
import { getApprovedQuestions, getMyTripAnswers } from "@/lib/core/questions";
import { getSetupState } from "@/lib/core/setup";
import { syncPreferenceUses } from "@/lib/core/preferences";
import { getActiveTrip } from "@/lib/core/trips";
import { SetupForm } from "@/app/setup/[groupId]/setup-form";
import { PhoneHandoff } from "@/components/phone-handoff";

export const metadata: Metadata = { title: "Your trip profile" };

export default function SetupPage(props: PageProps<"/setup/[groupId]">) {
  return (
    <Page width="wide">
      <Header signedIn />
      <Suspense fallback={<Muted>Loading...</Muted>}>
        <Setup {...props} />
      </Suspense>
    </Page>
  );
}

async function Setup({ params }: PageProps<"/setup/[groupId]">) {
  const { groupId } = await params;
  const actor = await requireActor(`/setup/${groupId}`);
  const group = await getGroup(actor, groupId);
  if (!group) notFound();
  const [draft, profile, trip] = await Promise.all([
    getSetupState(actor, groupId),
    getMyProfile(actor),
    getActiveTrip(actor, groupId),
  ]);
  let payingFor = {
    payingFor: null as "self" | "self_plus" | "covered" | null,
    names: [] as string[],
    coveredBy: null as string | null,
  };
  if (trip) {
    const { data } = await actor.db
      .from("trip_members")
      .select("paying_for, paying_for_names, covered_by")
      .eq("trip_id", trip.id)
      .eq("user_id", actor.userId)
      .maybeSingle();
    if (data)
      payingFor = {
        payingFor: data.paying_for,
        names: data.paying_for_names,
        coveredBy: data.covered_by,
      };
  }
  const questions = trip ? await getApprovedQuestions(actor, trip) : [];
  // Preference memory: a fitting usual rooming prefills the trip question; shown here, so nothing is left to mention.
  if (trip) await syncPreferenceUses(actor, trip, questions, { shown: true });
  const savedAnswers = trip ? await getMyTripAnswers(actor, trip.id) : {};

  // Prefilled from what they told us by text; everything stays editable.
  return (
    <>
      <SetupForm
        groupId={group.id}
        tripName={trip?.name ?? group.name}
        international={!!trip?.international}
        questions={questions}
        initial={{
          display_name: draft.display_name ?? profile.displayName,
          home_airports: draft.home_airports ?? profile.homeAirports,
          dietary: draft.dietary ?? profile.dietary,
          dietary_note: draft.dietary_note ?? profile.dietaryNote ?? "",
          activities: draft.activities ?? profile.activities,
          ski: draft.ski !== undefined ? draft.ski : profile.ski,
          citizenship_country: profile.citizenshipCountry,
          visa_note: profile.visaNote ?? "",
          budget_comfort: profile.budgetComfort,
          pace: draft.pace !== undefined ? draft.pace : profile.pace,
          accessibility_note: profile.accessibilityNote ?? "",
          trip_answers: { ...savedAnswers, ...draft.trip_answers },
          paying_for: draft.paying_for ?? payingFor.payingFor ?? "self",
          paying_for_names: draft.paying_for_names ?? payingFor.names,
          covered_by: draft.covered_by ?? payingFor.coveredBy,
        }}
      />
      <div className="lg:max-w-md">
        <PhoneHandoff userId={actor.userId} groupId={group.id} />
      </div>
    </>
  );
}
