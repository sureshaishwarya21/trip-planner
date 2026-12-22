import { type Actor, fromDbError } from "@/lib/core/actor";
import type { Database } from "@/lib/supabase/database.types";

export type BookingRow = Database["public"]["Tables"]["trip_bookings"]["Row"];

export interface Booking extends BookingRow {
  /** Present only for organizers; row-level security hides codes from everyone else. */
  confirmationCode: string | null;
}

/** The trip's bookings, oldest first. Codes are filled in for organizers only. */
export async function listBookings(actor: Actor, tripId: string): Promise<Booking[]> {
  const { data, error } = await actor.db
    .from("trip_bookings")
    .select("*")
    .eq("trip_id", tripId)
    .order("created_at", { ascending: true });
  if (error) throw fromDbError(error);
  if (data.length === 0) return [];

  const codes = await actor.db
    .from("trip_booking_codes")
    .select("booking_id, confirmation_code")
    .in("booking_id", data.map((b) => b.id));
  if (codes.error) throw fromDbError(codes.error);
  const codeById = new Map(codes.data.map((c) => [c.booking_id, c.confirmation_code]));

  return data.map((b) => ({ ...b, confirmationCode: codeById.get(b.id) ?? null }));
}
