-- btree_gist was enabled in the baseline migration (00000000000000_init).
-- Prevent double-booked cabins: no two non-cancelled slots may overlap in the same room.
ALTER TABLE "interview_slots"
  ADD CONSTRAINT "no_double_booking"
  EXCLUDE USING gist (
    "roomId" WITH =,
    tstzrange("scheduledStart", "scheduledEnd", '[)') WITH &&
  )
  WHERE (status <> 'CANCELLED');
