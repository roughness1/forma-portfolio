-- Migrate immutable meal snapshots, including calorie-only and future entries.
CREATE TABLE meals(owner TEXT NOT NULL,id TEXT NOT NULL,day TEXT NOT NULL,payload TEXT NOT NULL,PRIMARY KEY(owner,id));
CREATE INDEX meals_day ON meals(owner,day);
CREATE TABLE water(owner TEXT NOT NULL,id TEXT NOT NULL,day TEXT NOT NULL,ml INTEGER NOT NULL,PRIMARY KEY(owner,id));
CREATE INDEX water_day ON water(owner,day);
INSERT INTO meals SELECT owner,j.value->>'id',j.value->>'day',j.value
 FROM diaries,json_each(state,'$.meals') AS j ORDER BY owner,j.key;
INSERT INTO water SELECT owner,j.value->>'id',j.value->>'day',j.value->>'ml'
 FROM diaries,json_each(state,'$.water') AS j ORDER BY owner,j.key DESC;
CREATE TABLE check_journal(ok INTEGER NOT NULL CHECK(ok=1));
INSERT INTO check_journal SELECT
 coalesce(json_array_length(state,'$.meals'),0)=(SELECT count(*) FROM meals m WHERE m.owner=d.owner)
 AND coalesce(json_array_length(state,'$.water'),0)=(SELECT count(*) FROM water w WHERE w.owner=d.owner)
 FROM diaries d;
DROP TABLE check_journal;
UPDATE diaries SET state=json_remove(state,'$.meals','$.water');
ALTER TABLE diaries ADD COLUMN patch TEXT;
-- Only the winning revision can change a journal entry. The delta is cleared in this statement.
CREATE TRIGGER save_entry AFTER UPDATE OF rev ON diaries WHEN NEW.patch IS NOT NULL BEGIN
 DELETE FROM meals WHERE owner=NEW.owner AND (
  (NEW.patch->>'type'='deleteMeal' AND id=NEW.patch->>'id') OR
  (NEW.patch->>'type'='meal' AND (id=NEW.patch->>'$.meal.id' OR
   (NEW.patch->>'$.meal.total'=1 AND day=NEW.patch->>'$.meal.day' AND payload->>'total'=1))));
 INSERT INTO meals SELECT NEW.owner,NEW.patch->>'$.meal.id',NEW.patch->>'$.meal.day',NEW.patch->'meal'
  WHERE NEW.patch->>'type'='meal';
 DELETE FROM water WHERE owner=NEW.owner AND id=NEW.patch->>'id' AND NEW.patch->>'type'='deleteWater';
 INSERT OR REPLACE INTO water SELECT NEW.owner,NEW.patch->>'$.entry.id',NEW.patch->>'$.entry.day',NEW.patch->>'$.entry.ml'
  WHERE NEW.patch->>'type'='water';
 UPDATE diaries SET patch=NULL WHERE owner=NEW.owner;
END;
CREATE TABLE usage_log(owner TEXT PRIMARY KEY, name TEXT, username TEXT, invited INTEGER, opened INTEGER, saved INTEGER);
CREATE TRIGGER usage_saved AFTER UPDATE OF rev ON diaries BEGIN
 INSERT INTO usage_log(owner,saved) VALUES(NEW.owner,unixepoch()*1000)
 ON CONFLICT(owner) DO UPDATE SET saved=excluded.saved;
END;
CREATE TABLE browser_sessions(hash TEXT PRIMARY KEY,owner TEXT NOT NULL,user TEXT NOT NULL,username TEXT,expires INTEGER NOT NULL);
CREATE INDEX session_expiry ON browser_sessions(expires);
CREATE TABLE login_attempts(hash TEXT PRIMARY KEY,expires INTEGER NOT NULL);
CREATE TABLE off_cache(code TEXT PRIMARY KEY,payload TEXT NOT NULL,expires INTEGER NOT NULL);
CREATE INDEX off_expiry ON off_cache(expires);
CREATE TABLE off_requests(t INTEGER NOT NULL);
CREATE INDEX history_day ON history(owner,json_extract(snapshot,'$.date'));
-- Latest entered fields per exercise, variant and side, independent of history pagination.
CREATE TABLE last_inputs(owner TEXT,ex TEXT,kind TEXT,side TEXT,weight REAL,reps INTEGER,PRIMARY KEY(owner,ex,kind,side));
CREATE VIEW inputs AS
 SELECT h.owner,h.rev,i.key AS position,i.value->>'$.plan.ex' AS ex,i.value->>'$.plan.kind' AS kind,
 s.side,coalesce(m.value->>(s.base||'.entered'),m.key) AS seq,
 m.value->>(s.base||'.weight') AS weight,m.value->>(s.base||'.value') AS reps
 FROM history h,json_each(h.snapshot,'$.items') i,json_each(i.value,'$.marks') m,
 (SELECT '' side,'$' base UNION ALL SELECT 'left','$.left' UNION ALL SELECT 'right','$.right') s
 WHERE m.value->>(s.base||'.done')=1 AND (weight IS NOT NULL OR reps IS NOT NULL);
INSERT INTO last_inputs
 SELECT owner,ex,kind,side,weight,reps FROM inputs WHERE true ORDER BY rev,seq,position
 ON CONFLICT(owner,ex,kind,side) DO UPDATE SET weight=coalesce(excluded.weight,weight),reps=coalesce(excluded.reps,reps);
CREATE TRIGGER index_inputs AFTER INSERT ON history BEGIN
 INSERT INTO last_inputs
 SELECT owner,ex,kind,side,weight,reps FROM inputs WHERE owner=NEW.owner AND rev=NEW.rev ORDER BY seq,position
 ON CONFLICT(owner,ex,kind,side) DO UPDATE SET weight=coalesce(excluded.weight,weight),reps=coalesce(excluded.reps,reps);
END;
