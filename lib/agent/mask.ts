/**
 * A last check on every reply, guest and signed in: any email, and any run of
 * 10 or more digits that isn't a date, is replaced before the reply is sent
 * (the prompt already says never to write one). Invite readbacks show only the
 * last four digits, which this leaves alone.
 */
export function maskContacts(text: string): string {
  return text
    .replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, "[email hidden]")
    .replace(/[+(]?\d[\d\s().-]{8,}\d/g, (run) => {
      if (/\d{4}-\d{2}-\d{2}/.test(run) || (run.match(/\d/g)?.length ?? 0) < 10) return run;
      // Keep an opening bracket that belongs to the sentence, not the number: "(408 555 0123)".
      return run.startsWith("(") && !run.includes(")") ? "([number hidden]" : "[number hidden]";
    });
}
