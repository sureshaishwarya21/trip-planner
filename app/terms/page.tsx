import type { Metadata } from "next";
import { Contact, LegalPage } from "@/components/legal";
import { APP_NAME } from "@/lib/config";

export const metadata: Metadata = { title: "Terms", description: `The terms for using ${APP_NAME}.` };

export default function TermsPage() {
  return (
    <LegalPage title="Terms" updated="December 22, 2026">
      <p>
        {APP_NAME} is a free personal project for planning trips with your friends. By using it, you agree to these terms.
      </p>
      <ul>
        <li>
          {APP_NAME} is provided as is, with no guarantees. It may have mistakes or downtime, so check dates, prices and details before you rely on
          them.
        </li>
        <li>
          No booking or payment happens inside {APP_NAME}. Flights, lodging and payments are made on other sites and apps, under their terms.
        </li>
        <li>
          Don&apos;t misuse it: no spam, no adding people who didn&apos;t agree to be added, no trying to get at other people&apos;s data, and
          nothing illegal.
        </li>
        <li>We can change or end {APP_NAME} at any time. If these terms change, we&apos;ll update the date above.</li>
        <li>
          Our <a href="/privacy" className="font-medium text-primary underline underline-offset-4">privacy page</a> says what we collect and how
          to delete it.
        </li>
      </ul>
      <p>
        Questions go to <Contact />.
      </p>
    </LegalPage>
  );
}
