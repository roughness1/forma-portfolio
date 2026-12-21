-- A set can override its item's exercise and mode. Never rewrite saved workouts.
-- Both index_inputs and delete_workout read this view.
DROP VIEW inputs;
CREATE VIEW inputs AS
WITH sets AS (
  SELECT h.owner, h.rev, i.key AS position, m.key AS ordinal, m.value AS mark,
    coalesce(m.value->>'$.variant.exercise.id', i.value->>'$.plan.ex') AS ex,
    coalesce(m.value->>'$.variant.kind', i.value->>'$.plan.kind') AS kind
  FROM history h, json_each(h.snapshot,'$.items') i, json_each(i.value,'$.marks') m
), entries AS (
  SELECT owner, rev, position, ordinal, ex, kind, side,
    -- Early versions saved the result for both sides on the parent mark.
    CASE WHEN kind='side' AND (mark->'left' IS NOT NULL OR mark->'right' IS NOT NULL)
      THEN mark->side ELSE mark END AS entry
  FROM sets, (SELECT '' side UNION ALL SELECT 'left' UNION ALL SELECT 'right')
  WHERE (kind='side' AND side!='') OR (kind!='side' AND side='')
)
SELECT owner, rev, position, ex, kind, side, coalesce(entry->>'entered', ordinal) AS seq,
  entry->>'weight' AS weight, entry->>'value' AS reps
FROM entries WHERE entry->>'done'=1 AND (weight IS NOT NULL OR reps IS NOT NULL);

-- Recompute only the derived hint cache, including old joint marks.
DELETE FROM last_inputs;
INSERT INTO last_inputs
SELECT owner,ex,kind,side,weight,reps FROM inputs WHERE true ORDER BY rev,seq,position
ON CONFLICT(owner,ex,kind,side) DO UPDATE SET
  weight=coalesce(excluded.weight,weight),reps=coalesce(excluded.reps,reps);
