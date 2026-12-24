import type { Metadata } from "next";
import { Contact, LegalPage } from "@/components/legal";
import { APP_NAME } from "@/lib/config";
import { splitwiseMode } from "@/lib/providers/splitwise";

export const metadata: Metadata = { title: "Privacy", description: `What ${APP_NAME} collects, who processes it, and how to delete it.` };

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy" updated="December 24, 2026">
      <p>
        {APP_NAME} is a free personal project that helps friend groups plan trips. This page says what it keeps, who helps run it, and how to get
        your data deleted. Questions go to <Contact />.
      </p>

      <section className="flex flex-col gap-3" aria-labelledby="collect">
        <h2 id="collect">What we collect</h2>
        <ul>
          <li>Your name and phone number, and your email address if you sign in on the web.</li>
          <li>
            Your trip profile answers, such as home airport, activities, food needs and pace, plus your RSVP, the trip dates you pick, and costs
            your group adds.
          </li>
          <li>
            Budget comfort, accessibility needs, citizenship and visa notes, only if you enter them on the web. {APP_NAME} never asks for these by
            text.
          </li>
          <li>If you connect a calendar: which days you&apos;re free or busy.</li>
          <li>
            If you turn on the smarter calendar read: a short label for each busy day (like &quot;travel&quot; or &quot;work&quot;), so your group
            can see why a day doesn&apos;t work. You can turn it off on your profile.
          </li>
        </ul>
      </section>

      <section className="flex flex-col gap-3" aria-labelledby="guest">
        <h2 id="guest">If you try {APP_NAME} without an account</h2>
        <p>
          Try it now opens the real planner with no account. While you plan, we keep the trip draft (things like where, when, the group size and
          your friends&apos; first names) and {APP_NAME}&apos;s last reply, tied to a cookie in your browser. We don&apos;t keep what you type. Any
          phone number you give for a friend stays in your own browser, encrypted, and is saved only if you sign in and confirm your guest list.
          Nothing is sent to anyone from a guest chat. Your messages go to Anthropic so Claude can write the replies. To limit abuse we also keep
          a scrambled (hashed) version of your IP address, never the address itself. A guest session nobody uses for 24 hours is deleted, along
          with its draft and hashed IP.
        </p>
      </section>

      <section className="flex flex-col gap-3" aria-labelledby="waitlist">
        <h2 id="waitlist">If you joined the waitlist</h2>
        <p>
          We no longer take new waitlist sign-ups. For people who signed up, we keep your phone number, when you agreed, and the wording you
          agreed to. We&apos;ll send one text when {APP_NAME} launches. If you don&apos;t reply within 30 days, your number is deleted, and every
          waitlist number is deleted 12 months after sign-up either way. Email <Contact /> to be removed sooner.
        </p>
      </section>

      <section className="flex flex-col gap-3" aria-labelledby="points">
        <h2 id="points">Your cards and points</h2>
        <p>
          On your web profile you can add which credit cards you have (by product name, like a travel rewards card), your airline and hotel
          programs, and a rough balance for each. We never ask for these in a text or chat, and we never store card numbers, loyalty account
          numbers or logins. They&apos;re private to you: your group never sees them, and an organizer sees only whether you have enough points for
          a flight, never how many. {APP_NAME} uses them only to suggest whether points or cash is better for your own flights and stays, and
          those suggestions are estimates. Delete any of them on your profile at any time, and they&apos;re gone.
        </p>
      </section>

      <section className="flex flex-col gap-3" aria-labelledby="never">
        <h2 id="never">What we never store</h2>
        <ul>
          <li>Calendar event titles. With the smarter read on, titles are read to pick a label, then thrown away.</li>
          <li>Booking text you paste in. We keep only the details you confirm, like dates and the address.</li>
          <li>
            What you type to {APP_NAME}. It saves the answer it took from your message and its own last reply. Group chat messages that don&apos;t
            mention {APP_NAME} are ignored and never stored.
          </li>
          <li>Passport, ID, card or loyalty account numbers, or logins to any of your accounts.</li>
        </ul>
      </section>

      <section className="flex flex-col gap-3" aria-labelledby="improve">
        <h2 id="improve">How {APP_NAME} gets better</h2>
        <ul>
          <li>
            We measure how trips progress, in anonymous totals: how many trips lock dates, how many friends finish setup, how long it takes, and
            what the planner costs to run. These are counts and timings only, seen only by the person who runs {APP_NAME}.
          </li>
          <li>
            When a trip locks a destination and dates, we keep an anonymous summary: the kind of trip, a group size range, broad home regions, the
            destination, the season and a rough cost range. After the trip we may ask once, &quot;Would you go again?&quot; Your answer is only added to a total; we keep that you answered, so we don&apos;t ask twice, and delete even that 30 days after the trip.
            Patterns are used to suggest places only once at least 3 similar trips exist.
          </li>
          <li>None of this holds names, phone numbers, messages or anything that identifies you or your group.</li>
          <li>
            To leave your trips out, turn on &quot;Don&apos;t use my trips to improve {APP_NAME}&quot; on your profile. Trips you organize then count
            only in our cost totals.
          </li>
        </ul>
      </section>

      <section className="flex flex-col gap-3" aria-labelledby="sees">
        <h2 id="sees">Who in your group sees what</h2>
        <p>
          People in your group see your name, RSVP and trip answers. Your group&apos;s organizers can also see your phone number, budget comfort and
          visa note so they can plan. Your birth year is visible only to you.
        </p>
      </section>

      <section className="flex flex-col gap-3" aria-labelledby="processors">
        <h2 id="processors">Who processes data for us</h2>
        <ul>
          <li>Supabase stores the database and handles sign-in.</li>
          <li>Vercel hosts the website.</li>
          <li>
            Anthropic&apos;s Claude reads messages you send {APP_NAME} (including guest chats), booking text you paste, and, with the smarter read
            on, calendar event titles, so it can reply and pull out the details. Under Anthropic&apos;s commercial terms, it may not train its
            models on this data.
          </li>
          <li>Sendblue delivers {APP_NAME}&apos;s texts, so it handles phone numbers and messages.</li>
          <li>Google provides calendar free and busy times if you connect it, and Gmail sends sign-in codes.</li>
          {/* Listed only while Splitwise is switched on with real keys (PM, Dec 22). */}
          {splitwiseMode() === "live" ? <li>Splitwise receives your group&apos;s shared costs and members if your group connects it.</li> : null}
          <li>Geoapify turns trip addresses into maps and drive times.</li>
          <li>Open-Meteo receives the trip&apos;s location to show the weather.</li>
        </ul>
        <p>We don&apos;t sell your data, share it with advertisers, or use it for ads. There are no analytics or ad trackers on the site.</p>
      </section>

      <section className="flex flex-col gap-3" aria-labelledby="google">
        <h2 id="google">Google user data</h2>
        <p>
          If you connect Google Calendar, {APP_NAME} asks for free and busy times only. If you also turn on the smarter read, it asks to read your
          events so it can label your busy days. {APP_NAME} uses this only to show your group which dates work. It stores free and busy days and,
          with the smarter read, the day labels. It never stores event titles or details, never shows them to anyone, and never uses Google data
          for ads or to train AI models. Google data is shared only with the processors above, only to provide these features. Your Google
          connection is stored encrypted, and you can disconnect it on your profile or in your Google account settings at any time, which deletes
          the free and busy days we saved from it.
        </p>
        <p>
          {APP_NAME}&apos;s use and transfer of information received from Google APIs will adhere to the{" "}
          <a
            href="https://developers.google.com/terms/api-services-user-data-policy"
            className="font-medium text-primary underline underline-offset-4"
          >
            Google API Services User Data Policy
          </a>
          , including the Limited Use requirements.
        </p>
      </section>

      <section className="flex flex-col gap-3" aria-labelledby="delete">
        <h2 id="delete">Deleting your data</h2>
        <ul>
          <li>Text STOP to stop all texts from {APP_NAME}.</li>
          <li>Text LEAVE to leave a trip. Your organizer will see that you left.</li>
          <li>
            To delete your account and everything tied to it, email <Contact /> from your email address or tell us your phone number. We&apos;ll
            delete it within 30 days and confirm when it&apos;s done.
          </li>
        </ul>
      </section>
    </LegalPage>
  );
}
