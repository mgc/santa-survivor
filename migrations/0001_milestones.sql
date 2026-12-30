-- A visit is a page load. Do not keep a persistent browser identifier for
-- visitors who never play. Stage 0 = loaded, 1 = seated, 2 = entered play.
CREATE TABLE visits (
  visit TEXT PRIMARY KEY,
  started INTEGER NOT NULL,
  stage INTEGER NOT NULL
) WITHOUT ROWID;

-- One cumulative row per browser per game. No raw event stream or room IDs.
-- Times are UTC Unix seconds stamped by the Worker.
CREATE TABLE plays (
  game TEXT NOT NULL,
  player TEXT NOT NULL,
  started INTEGER NOT NULL,
  updated INTEGER NOT NULL,
  country TEXT NOT NULL,
  days INTEGER NOT NULL,
  level TEXT NOT NULL,
  start_crew INTEGER NOT NULL,
  crew INTEGER NOT NULL,
  day INTEGER NOT NULL,
  night INTEGER NOT NULL,
  gift INTEGER NOT NULL,
  siege INTEGER NOT NULL,
  result TEXT NOT NULL,
  again INTEGER NOT NULL,
  trouble INTEGER NOT NULL,
  PRIMARY KEY (game, player)
) WITHOUT ROWID;

CREATE INDEX player_history ON plays (player, started);

-- A repeating error can count at most once per page and category.
CREATE TABLE issues (
  visit TEXT NOT NULL,
  code TEXT NOT NULL,
  stage TEXT NOT NULL,
  build TEXT NOT NULL,
  occurred INTEGER NOT NULL,
  PRIMARY KEY (visit, code)
) WITHOUT ROWID;
