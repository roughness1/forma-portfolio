CREATE TABLE exercises(id TEXT PRIMARY KEY, payload TEXT NOT NULL);
CREATE TABLE members(owner TEXT PRIMARY KEY);
CREATE TABLE diaries(
 owner TEXT PRIMARY KEY, rev INTEGER NOT NULL DEFAULT 0, state TEXT NOT NULL,
 mutation TEXT, finished TEXT
);
CREATE TABLE receipts(owner TEXT, mutation TEXT, rev INTEGER, PRIMARY KEY(owner,mutation));
CREATE TABLE history(owner TEXT, id TEXT, rev INTEGER, snapshot TEXT NOT NULL, PRIMARY KEY(owner,id));
CREATE INDEX timeline ON history(owner,rev);
CREATE TRIGGER commit_diary AFTER UPDATE OF rev ON diaries BEGIN
 INSERT INTO receipts VALUES(NEW.owner,NEW.mutation,NEW.rev);
 INSERT INTO history SELECT NEW.owner,json_extract(NEW.finished,'$.id'),NEW.rev,NEW.finished WHERE NEW.finished IS NOT NULL;
END;
CREATE TABLE shares(code TEXT PRIMARY KEY, template TEXT NOT NULL);
CREATE TABLE import_keys(owner TEXT PRIMARY KEY, hash TEXT UNIQUE NOT NULL);
CREATE TABLE activity(owner TEXT, day TEXT, zone TEXT NOT NULL, steps INTEGER, kcal REAL, updated INTEGER, PRIMARY KEY(owner,day));
