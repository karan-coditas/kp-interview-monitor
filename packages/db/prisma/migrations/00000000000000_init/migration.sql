-- Baseline migration: extensions required by later business tables.
-- btree_gist backs the EXCLUDE constraint that stops double-booked cabins (BRD §10).
CREATE EXTENSION IF NOT EXISTS btree_gist;
