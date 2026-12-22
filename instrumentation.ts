import { configProblems } from "@/lib/config-check";

/** Runs once when the server starts: logs misconfigured variables by name (F9). */
export function register(): void {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const problems = configProblems();
  if (problems.length) console.error(`Configuration problems: ${problems.join("; ")}. Open /api/health on a preview for details.`);
}
