import type { Metadata } from "next";
import { Bricolage_Grotesque, DM_Sans, Fraunces, Inter } from "next/font/google";
import { notFound } from "next/navigation";
import { APP_NAME } from "@/lib/config";
import { DesignGallery } from "./design-gallery";

// Design mockup for choosing a theme direction. Preview and local only; never in production.
// Fonts load on this page only, so the rest of the app is unchanged until a direction is approved.

const fraunces = Fraunces({ subsets: ["latin"], variable: "--font-fraunces", display: "swap" });
const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const dmSans = DM_Sans({ subsets: ["latin"], variable: "--font-dmsans", display: "swap" });
const bricolage = Bricolage_Grotesque({ subsets: ["latin"], variable: "--font-bricolage", display: "swap" });

export const metadata: Metadata = { title: "Design directions", robots: { index: false } };

export default function DesignPage() {
  if (process.env.VERCEL_ENV === "production") notFound();
  return (
    <div className={`${fraunces.variable} ${inter.variable} ${dmSans.variable} ${bricolage.variable} flex-1`}>
      <DesignGallery appName={APP_NAME} />
    </div>
  );
}
