-- =============================================================================
-- check_package_type_overlaps.sql  (read-only)
--
-- Package type names are not unique. A package type is mapped to one or more
-- phases (package_type_phase_mapping: a start phase, an end phase and any
-- middle phases), and same-name package types must not share a phase. Run this
-- before relying on that rule to find data that breaks it.
--
-- Query 1: same-name package types that share a phase (start, middle or end).
-- Query 2: same-name package types without phases (name alone cannot tell them
--          apart).
-- Query 3: package types that do not have exactly one start and one end phase.
-- Query 4: package types whose phases are not all in one EA Act and work type.
--
-- Each query returns no rows when the data is clean. Nothing is modified.
-- =============================================================================
-- 1. Same-name package types sharing a phase
SELECT a.name,
       a.id AS package_type_id,
       b.id AS other_package_type_id,
       ma.phase_id AS shared_phase_id
FROM package_type_phase_mapping ma
JOIN package_types a ON a.id = ma.package_type_id
JOIN package_type_phase_mapping mb
  ON mb.phase_id = ma.phase_id
 AND mb.package_type_id > ma.package_type_id
JOIN package_types b
  ON b.id = mb.package_type_id
 AND b.name = a.name
ORDER BY a.name, a.id, b.id, ma.phase_id;
-- 2. Same-name package types without phases
SELECT name, COUNT(*) AS phase_less_rows, ARRAY_AGG(id ORDER BY id) AS package_type_ids
FROM package_types
WHERE NOT EXISTS (
    SELECT 1 FROM package_type_phase_mapping m WHERE m.package_type_id = package_types.id
)
GROUP BY name
HAVING COUNT(*) > 1;
-- 3. Package types without exactly one start and one end phase
SELECT m.package_type_id, pt.name,
       SUM(CASE WHEN m.is_start THEN 1 ELSE 0 END) AS start_rows,
       SUM(CASE WHEN m.is_end THEN 1 ELSE 0 END) AS end_rows
FROM package_type_phase_mapping m
JOIN package_types pt ON pt.id = m.package_type_id
GROUP BY m.package_type_id, pt.name
HAVING SUM(CASE WHEN m.is_start THEN 1 ELSE 0 END) <> 1
    OR SUM(CASE WHEN m.is_end THEN 1 ELSE 0 END) <> 1;
-- 4. Package types whose phases span several EA Acts or work types
SELECT m.package_type_id, pt.name,
       COUNT(DISTINCT p.ea_act_name) AS ea_acts,
       COUNT(DISTINCT p.work_type_id) AS work_types
FROM package_type_phase_mapping m
JOIN package_types pt ON pt.id = m.package_type_id
JOIN track_phases p ON p.id = m.phase_id
GROUP BY m.package_type_id, pt.name
HAVING COUNT(DISTINCT p.ea_act_name) > 1
    OR COUNT(DISTINCT p.work_type_id) > 1;
