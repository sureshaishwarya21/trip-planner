import type { Metadata } from "next";
import { Suspense } from "react";
import { Header } from "@/components/header";
import { Muted, Page } from "@/components/ui";
import { requireActor } from "@/lib/auth/session";
import { getMyProfile, getMyTimeZone } from "@/lib/core/profiles";
import { listRememberedUses } from "@/lib/core/preferences";
import { TimeZoneField } from "@/app/profile/time-zone";
import { LearningOptOut } from "@/app/profile/learning-opt-out";
import { APP_NAME } from "@/lib/config";
import { safeNext } from "@/lib/auth/paths";
import { ProfileForm } from "@/app/profile/profile-form";
import { AddEmail } from "@/app/profile/email/add-email";
import { isPlaceholderEmail } from "@/lib/auth/email";
import { Card } from "@/components/ui";
import { CalendarSection } from "@/app/profile/calendar-section";
import { anonymousAlone, getCalendarPrefs, myCalendarConnections } from "@/lib/core/availability";
import { calendarMode } from "@/lib/providers/calendar";

export const metadata: Metadata = { title: "Your profile" };

export default function ProfilePage({ searchParams }: PageProps<"/profile">) {
  return (
    <Page>
      <Header signedIn />
      <Suspense fallback={<Muted>Loading...</Muted>}>
        <Profile searchParams={searchParams} />
      </Suspense>
    </Page>
  );
}

async function Profile({ searchParams }: { searchParams: PageProps<"/profile">["searchParams"] }) {
  const params = await searchParams;
  const actor = await requireActor("/profile");
  const profile = await getMyProfile(actor);
  const next = typeof params.next === "string" ? safeNext(params.next) : null;
  const { data: auth } = await actor.db.auth.getUser();
  const needsEmail = !!auth.user?.email && isPlaceholderEmail(auth.user.email);
  const [prefs, connections, alone, timeZone, remembered] = await Promise.all([getCalendarPrefs(actor), myCalendarConnections(actor), anonymousAlone(actor).catch(() => false), getMyTimeZone(actor), listRememberedUses(actor)]);
  const notices: Record<string, string> = {
    connected: "Google Calendar is connected.",
    failed: "Google Calendar didn't connect. Try again.",
    cancelled: "Google Calendar wasn't connected.",
    unavailable: "Google Calendar isn't set up here yet. Add a calendar link or mark busy days instead.",
  };
  const notice = typeof params.calendar === "string" ? (notices[params.calendar] ?? null) : null;
  return (
    <>
      <ProfileForm initial={profile} next={next} welcome={params.welcome === "1"} remembered={remembered} appName={APP_NAME} />
      <Card label="Texts">
        <TimeZoneField initial={timeZone} appName={APP_NAME} />
      </Card>
      <Card label="Improving the planner">
        <LearningOptOut initial={profile.learningOptOut} appName={APP_NAME} />
      </Card>
      <Card label="Calendar">
        <CalendarSection googleAvailable={calendarMode() !== "off"} connections={connections} privacy={prefs.privacy} smartRead={prefs.smartRead} notice={notice} anonymousAlone={alone} />
      </Card>
      {needsEmail && (
        <Card>
          <AddEmail />
        </Card>
      )}
    </>
  );
}
