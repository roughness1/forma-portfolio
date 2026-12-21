-- The revision check, receipt, removal and hint rebuild commit atomically.
-- NEW.patch is cleared by save_entry. The active workout and plan live in state.
CREATE TRIGGER delete_workout BEFORE UPDATE OF rev ON diaries
WHEN NEW.patch->>'type' = 'deleteWorkout' BEGIN
 DELETE FROM history WHERE owner=NEW.owner AND id=NEW.patch->>'id';
 DELETE FROM last_inputs WHERE owner=NEW.owner;
 INSERT INTO last_inputs
 SELECT owner,ex,kind,side,weight,reps FROM inputs WHERE owner=NEW.owner ORDER BY rev,seq,position
 ON CONFLICT(owner,ex,kind,side) DO UPDATE SET
   weight=coalesce(excluded.weight,weight),reps=coalesce(excluded.reps,reps);
END;
