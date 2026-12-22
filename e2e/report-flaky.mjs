// Reads Playwright's JSON report and lists every test that only passed on a retry.
// Writes them to the GitHub run summary and as warnings; exits 0 either way
// (the e2e step itself fails the run for real failures).
import { appendFileSync, existsSync, readFileSync } from "node:fs";

const file = process.argv[2] ?? "test-results/results.json";
if (!existsSync(file)) {
  console.log(`No report at ${file}.`);
  process.exit(0);
}
const report = JSON.parse(readFileSync(file, "utf8"));
const flaky = [];
const walk = (suite, path) => {
  for (const s of suite.suites ?? []) walk(s, s.file ? [...path] : [...path, s.title]);
  for (const spec of suite.specs ?? []) {
    for (const t of spec.tests ?? []) {
      if (t.status === "flaky") flaky.push(`[${t.projectName}] ${spec.file}:${spec.line} › ${[...path, spec.title].filter(Boolean).join(" › ")}`);
    }
  }
};
for (const s of report.suites ?? []) walk(s, []);

const stats = report.stats ?? {};
const lines = [`## Playwright`, ``, `Passed first time: ${stats.expected ?? "?"} · Flaky (passed only on retry): ${flaky.length} · Failed: ${stats.unexpected ?? "?"} · Skipped: ${stats.skipped ?? "?"}`];
if (flaky.length) lines.push(``, `### Flaky tests (not counted as passes)`, ...flaky.map((f) => `- ${f}`));
const text = lines.join("\n") + "\n";
console.log(text);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, text);
for (const f of flaky) console.log(`::warning title=Flaky test::${f}`);
