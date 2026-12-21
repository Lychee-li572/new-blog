-- Run as the database owner, never as the application role.
BEGIN;
CREATE SCHEMA IF NOT EXISTS blog_games;
REVOKE ALL ON SCHEMA blog_games FROM PUBLIC;
CREATE TABLE IF NOT EXISTS blog_games.leaderboard (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_slug text NOT NULL CHECK (game_slug IN ('2048', 'tetris', 'snake')),
  rank smallint NOT NULL CHECK (rank IN (1, 2, 3)),
  username text NOT NULL CHECK (username = btrim(username) AND length(username) BETWEEN 1 AND 16),
  score integer NOT NULL CHECK (score >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (game_slug, rank)
);
GRANT USAGE ON SCHEMA blog_games TO blogauth;
GRANT SELECT, INSERT, UPDATE, DELETE ON blog_games.leaderboard TO blogauth;
COMMIT;
