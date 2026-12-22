/** A busy span from a calendar. Titles never leave the provider adapter except for the smarter read, which discards them. */
export type BusyInterval = { start: string; end: string; allDay?: boolean };

/** An event for the smarter read. The title is classified, then dropped; it is never stored or logged. */
export type CalendarEvent = BusyInterval & { title: string };

export type DateRange = { start: string; end: string };

export interface CalendarSource {
  /** Busy spans only (free/busy). */
  busy(range: DateRange): Promise<BusyInterval[]>;
  /** Events with titles, for the smarter read. Only called when the person turned it on. */
  events(range: DateRange): Promise<CalendarEvent[]>;
}
