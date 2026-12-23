/**
 * Only for a fresh in-memory validation database. Each accepted insert preserves
 * both invariants, even when package rows arrive in arbitrary order. Never use
 * these inductive checks to validate an existing project or an edit.
 */
export const PAYLOAD_VALIDATION_SQL = `
CREATE INDEX validation_units_order ON units(layer_id, sort_order, start_ms)
  WHERE start_ms IS NOT NULL;
CREATE INDEX validation_units_speaker ON units(layer_id, speaker_id, start_ms, end_ms)
  WHERE start_ms IS NOT NULL;

-- Accepted intervals of one speaker are disjoint. Among starts before the new
-- end, only the latest can still overlap if all earlier ones end before it.
DROP TRIGGER units_same_speaker_no_overlap_insert;
CREATE TRIGGER units_same_speaker_no_overlap_insert
BEFORE INSERT ON units WHEN NEW.start_ms IS NOT NULL
BEGIN
  SELECT RAISE(ABORT, 'same speaker intervals overlap')
  WHERE (
    SELECT end_ms FROM units
    WHERE layer_id = NEW.layer_id AND speaker_id IS NEW.speaker_id
      AND start_ms IS NOT NULL AND start_ms < NEW.end_ms
    ORDER BY start_ms DESC LIMIT 1
  ) > NEW.start_ms;
END;

-- Timed starts are nondecreasing in sort order. Check both neighbours,
-- ignoring untimed rows and allowing equal starts for different speakers.
DROP TRIGGER units_aligned_order_insert;
CREATE TRIGGER units_aligned_order_insert
BEFORE INSERT ON units WHEN NEW.start_ms IS NOT NULL
BEGIN
  SELECT RAISE(ABORT, 'timed units are out of sort order')
  WHERE (
    SELECT start_ms FROM units
    WHERE layer_id = NEW.layer_id AND start_ms IS NOT NULL AND sort_order < NEW.sort_order
    ORDER BY sort_order DESC LIMIT 1
  ) > NEW.start_ms OR (
    SELECT start_ms FROM units
    WHERE layer_id = NEW.layer_id AND start_ms IS NOT NULL AND sort_order > NEW.sort_order
    ORDER BY sort_order ASC LIMIT 1
  ) < NEW.start_ms;
END;
`;
