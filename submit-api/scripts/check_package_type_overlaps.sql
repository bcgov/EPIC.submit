-- =============================================================================
-- check_package_type_overlaps.sql  (read-only)
--
-- Package type names are not unique. A package type is identified by
-- name + start phase + end phase, and same-name package types must not share a
-- phase. Run this before relying on that rule to find data that breaks it.
--
-- Query 1: same-name package types that share a start or end phase.
-- Query 2: same-name package types without phases (name alone cannot tell them
--          apart, and NULLs are distinct in the unique constraint).
--
-- Each query returns no rows when the data is clean. Nothing is modified.
-- =============================================================================

-- 1. Same-name package types sharing a phase
SELECT a.name,
       a.id AS package_type_id, a.start_phase_id AS start_phase_id, a.end_phase_id AS end_phase_id,
       b.id AS other_package_type_id, b.start_phase_id AS other_start_phase_id, b.end_phase_id AS other_end_phase_id
FROM package_types a
JOIN package_types b
  ON b.name = a.name
 AND b.id > a.id
 AND (a.start_phase_id IN (b.start_phase_id, b.end_phase_id)
      OR a.end_phase_id IN (b.start_phase_id, b.end_phase_id))
ORDER BY a.name, a.id, b.id;

-- 2. Same-name package types without phases
SELECT name, COUNT(*) AS phase_less_rows, ARRAY_AGG(id ORDER BY id) AS package_type_ids
FROM package_types
WHERE start_phase_id IS NULL AND end_phase_id IS NULL
GROUP BY name
HAVING COUNT(*) > 1;
