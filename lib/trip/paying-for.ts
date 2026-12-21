import type { Database } from "@/lib/supabase/database.types";

export type PayingFor = Database["public"]["Enums"]["paying_for"];

export interface PayingForAnswer {
  payingFor: PayingFor | null;
  payingForNames: string[];
  coveredBy: string | null;
}

/** "Just themselves", "Themselves, Ana and Raj", "Covered by Sam", or "Not answered". */
export function describePayingFor(a: PayingForAnswer): string {
  switch (a.payingFor) {
    case "self":
      return "Just themselves";
    case "self_plus":
      return a.payingForNames.length ? `Themselves, ${joinNames(a.payingForNames)}` : "Themselves and others";
    case "covered":
      return a.coveredBy ? `Covered by ${a.coveredBy}` : "Someone else is covering them";
    default:
      return "Not answered";
  }
}

function joinNames(names: string[]): string {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}
