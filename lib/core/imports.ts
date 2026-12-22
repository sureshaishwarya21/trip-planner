import { type Actor, CoreError, fromDbError } from "@/lib/core/actor";
import { getRole } from "@/lib/core/groups";
import { getActiveTrip } from "@/lib/core/trips";
import {
  ConfirmSchema,
  EMPTY_FIELDS,
  MAX_PASTE_CHARS,
  isOutsideTrip,
  normalizeExtraction,
  type Extraction,
  type ImportFields,
} from "@/lib/import/fields";

/** The extraction adapter, passed in so core never imports a vendor SDK. */
export type Extractor = (
  text: string,
) => Promise<{ ok: true; extraction: Extraction } | { ok: false; reason: "refused" | "invalid" | "failed" }>;

export interface ExtractResult {
  fields: ImportFields;
  /** Set when extraction failed: the form opens empty for manual entry. */
  problem: "failed" | null;
}

/**
 * Reads a pasted booking into review fields. Nothing is stored here, and the
 * raw text goes no further than the extractor.
 */
export async function extractImport(
  actor: Actor,
  groupId: string,
  text: string,
  extract: Extractor,
): Promise<ExtractResult> {
  if (!(await getRole(actor, groupId))) throw new CoreError("forbidden", "You're not in this group.");
  const trimmed = text.trim();
  if (!trimmed) throw new CoreError("invalid", "Paste the booking text first.");
  if (trimmed.length > MAX_PASTE_CHARS) {
    throw new CoreError("invalid", "That's too long. Paste just the booking details (under 20,000 characters).");
  }
  const outcome = await extract(trimmed);
  return outcome.ok
    ? { fields: normalizeExtraction(outcome.extraction), problem: null }
    : { fields: EMPTY_FIELDS, problem: "failed" };
}

export interface ConfirmResult {
  tripId: string;
  bookingId: string;
  createdTrip: boolean;
  outsideTrip: boolean;
}

/**
 * Saves confirmed fields. The first booking creates the trip (dates
 * required); later ones append without touching the trip's dates.
 */
export async function confirmImport(
  actor: Actor,
  groupId: string,
  input: ImportFields,
  pendingId?: string,
): Promise<ConfirmResult> {
  const parsed = ConfirmSchema.safeParse(input);
  if (!parsed.success) throw new CoreError("invalid", parsed.error.issues[0]?.message ?? "Check the fields.");
  const f = parsed.data;

  const existing = await getActiveTrip(actor, groupId);
  if (!existing && (!f.startDate || !f.endDate)) {
    throw new CoreError("invalid", "Add the trip's start and end dates.");
  }

  const { data, error } = await actor.db.rpc("confirm_import", {
    p_group_id: groupId,
    p_trip_name: f.tripName ?? f.name ?? "",
    // Only used when this booking creates the trip. Null is allowed; the
    // generated types don't mark function arguments nullable.
    p_trip_start: f.startDate as string,
    p_trip_end: f.endDate as string,
    p_booking: {
      kind: f.kind,
      name: f.name,
      address: f.address,
      start_date: f.startDate,
      end_date: f.endDate,
      total_cost_minor: f.totalCostMinor,
      currency: f.currency,
      bedrooms: f.bedrooms,
      beds: f.beds,
      max_guests: f.maxGuests,
      check_in_time: f.checkInTime,
      check_out_time: f.checkOutTime,
      notes: f.notes,
      source: f.source,
      party_size: f.partySize,
      start_time: f.startTime,
      end_time: f.endTime,
    },
    p_confirmation_code: f.confirmationCode ?? "",
    p_pending_id: pendingId,
  });
  if (error) throw fromDbError(error);
  const row = data[0];
  return {
    tripId: row.trip_id,
    bookingId: row.booking_id,
    createdTrip: row.created_trip,
    outsideTrip: isOutsideTrip(f, existing),
  };
}

// ---------------------------------------------------------------------------
// Imports by text (chat): extracted fields wait here until the organizer says YES
// ---------------------------------------------------------------------------

/** Stages extracted fields (never the pasted text) for the organizer to confirm. Replaces their earlier pending one. */
export async function stageImport(actor: Actor, groupId: string, fields: ImportFields): Promise<{ id: string }> {
  if ((await getRole(actor, groupId)) !== "organizer") throw new CoreError("forbidden", "Only organizers can add bookings.");
  await actor.db.from("pending_imports").delete().eq("group_id", groupId).eq("created_by", actor.userId);
  const trip = await getActiveTrip(actor, groupId);
  const { data, error } = await actor.db
    .from("pending_imports")
    .insert({ group_id: groupId, trip_id: trip?.id ?? null, created_by: actor.userId, fields: fields as never })
    .select("id")
    .single();
  if (error) throw fromDbError(error);
  return { id: data.id };
}

/** The organizer's staged booking for this group, if it hasn't expired. */
export async function getPendingImport(actor: Actor, groupId: string): Promise<{ id: string; fields: ImportFields } | null> {
  const { data, error } = await actor.db
    .from("pending_imports")
    .select("id, fields, expires_at")
    .eq("group_id", groupId)
    .eq("created_by", actor.userId)
    .gt("expires_at", new Date().toISOString())
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw fromDbError(error);
  return data ? { id: data.id, fields: { ...EMPTY_FIELDS, ...(data.fields as Partial<ImportFields>) } } : null;
}

export async function updatePendingImport(actor: Actor, groupId: string, changes: Partial<ImportFields>): Promise<ImportFields> {
  const p = await getPendingImport(actor, groupId);
  if (!p) throw new CoreError("not_found", "There's no booking waiting. Paste it again.");
  const fields = { ...p.fields, ...changes };
  await actor.db.from("pending_imports").delete().eq("id", p.id);
  await stageImport(actor, groupId, fields);
  return fields;
}

export async function discardPendingImport(actor: Actor, groupId: string): Promise<void> {
  const { error } = await actor.db.from("pending_imports").delete().eq("group_id", groupId).eq("created_by", actor.userId);
  if (error) throw fromDbError(error);
}
