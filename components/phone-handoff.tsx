import QRCode from "qrcode";
import { Card } from "@/components/ui";
import { issuePhoneCode, PHONE_CODE_TTL_MINUTES } from "@/lib/auth/phone-codes";
import { APP_NAME } from "@/lib/config";
import { formatNumber, messagingNumber, smsHref } from "@/lib/messaging/number";

/**
 * "Continue on your phone" (PM design boards): a QR that opens a text to the
 * app with a single-use code, so the phone conversation starts signed in.
 * The number is shown as a backup. Hidden when there's no texting line yet.
 */
export async function PhoneHandoff({ userId, groupId }: { userId: string; groupId: string | null }) {
  const number = messagingNumber();
  if (!number) return null;
  const code = await issuePhoneCode(userId, groupId);
  const href = smsHref(`Hi ${APP_NAME}, continuing from the web. Code ${code}`, number)!;
  const svg = await QRCode.toString(href, { type: "svg", margin: 1, color: { dark: "#1F3D2E", light: "#FFFDF8" } });
  return (
    <Card label="Continue on your phone" className="flex flex-col gap-3">
      <h2 className="font-semibold">Continue on your phone</h2>
      <div className="flex items-center gap-4">
        {/* The SVG is generated here from our own link, not from user input. */}
        <div aria-hidden="true" className="hidden size-28 shrink-0 rounded-xl border border-line p-1 sm:block" dangerouslySetInnerHTML={{ __html: svg }} />
        <div className="flex flex-col gap-2 text-sm">
          <p className="hidden text-muted sm:block">Scan with your camera to open a text to {APP_NAME}, already signed in to this trip.</p>
          <a href={href} className="rounded-full bg-primary px-4 py-2.5 text-center font-semibold text-on-primary sm:hidden">
            Open a text to {APP_NAME}
          </a>
          <p className="text-muted">
            Or text {formatNumber(number)} from your phone. The code works once, for {PHONE_CODE_TTL_MINUTES} minutes.
          </p>
        </div>
      </div>
    </Card>
  );
}
