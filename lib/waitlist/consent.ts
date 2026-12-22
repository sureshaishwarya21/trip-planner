import { APP_NAME } from "@/lib/config";

/**
 * The waitlist checkbox wording. The form shows this text and the server
 * stores this same text with each signup, never wording sent by the browser.
 * Change the version whenever the wording changes.
 */
export const CONSENT_TEXT = `Text me when ${APP_NAME} is ready. Msg and data rates may apply. Reply STOP to opt out.`;
export const CONSENT_VERSION = "2026-12-22";
