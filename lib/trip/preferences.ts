import { type QuestionTally, type TripAnswers, type TripQuestion, tallyAnswers } from "@/lib/trip/questions";

/** What one person contributes to the group view. Only fields every member may already see, plus trip answers organizers read. */
export interface PersonPrefs {
  dietary: string[];
  homeAirports: string[];
  pace: "chill" | "balanced" | "packed" | null;
  answers: TripAnswers;
}

export interface Count {
  label: string;
  count: number;
}

export interface GroupPreferences {
  people: number;
  dietary: Count[];
  noDietary: number;
  airports: Count[];
  pace: { chill: number; balanced: number; packed: number; unknown: number };
  /** Trip questions with known keys pulled out for the headline tiles. */
  rooming: QuestionTally | null;
  driving: { drivers: number; seatsOffered: number; riders: number; own: number } | null;
  activities: Count[];
  questions: QuestionTally[];
}

const byCount = (m: Map<string, number>): Count[] =>
  [...m].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));

/** Counts for the organizer's group preferences panel. No names: individual details sit behind each person. */
export function groupPreferences(people: PersonPrefs[], questions: TripQuestion[]): GroupPreferences {
  const dietary = new Map<string, number>();
  const airports = new Map<string, number>();
  const pace = { chill: 0, balanced: 0, packed: 0, unknown: 0 };
  let noDietary = 0;
  for (const p of people) {
    if (!p.dietary.length) noDietary++;
    for (const d of new Set(p.dietary.map((x) => x.trim()).filter(Boolean))) dietary.set(d, (dietary.get(d) ?? 0) + 1);
    for (const a of new Set(p.homeAirports)) airports.set(a, (airports.get(a) ?? 0) + 1);
    pace[p.pace ?? "unknown"]++;
  }
  const tallies = tallyAnswers(questions, people.map((p) => p.answers));
  const find = (k: string) => tallies.find((t) => t.key === k) ?? null;

  const drivingQ = questions.find((q) => q.key === "driving");
  let driving: GroupPreferences["driving"] = null;
  if (drivingQ) {
    const [roomy, full, ride, own] = drivingQ.options;
    const count = (o: string | undefined) => (o ? people.filter((p) => p.answers.driving?.choices.includes(o)).length : 0);
    driving = { drivers: count(roomy) + count(full), seatsOffered: count(roomy), riders: count(ride), own: count(own) };
  }
  const act = find("activities");
  return {
    people: people.length,
    dietary: byCount(dietary),
    noDietary,
    airports: byCount(airports),
    pace,
    rooming: find("rooming"),
    driving,
    activities: act ? act.counts.filter((c) => c.count > 0).map((c) => ({ label: c.option, count: c.count })).sort((a, b) => b.count - a.count) : [],
    questions: tallies,
  };
}
