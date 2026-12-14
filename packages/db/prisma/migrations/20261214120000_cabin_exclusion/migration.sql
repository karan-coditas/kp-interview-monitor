-- btree_gist was enabled in the baseline migration; ensure it exists for the shadow DB too.
CREATE EXTENSION IF NOT EXISTS btree_gist;
-- Prevent double-booked cabins: no two non-cancelled slots may overlap in the same room.
-- Uses tsrange because scheduledStart/End are timestamp without time zone.
ALTER TABLE "interview_slots"
  ADD CONSTRAINT "no_double_booking"
  EXCLUDE USING gist (
    "roomId" WITH =,
    tsrange("scheduledStart", "scheduledEnd", '[)') WITH &&
  )
  WHERE (status <> 'CANCELLED');
