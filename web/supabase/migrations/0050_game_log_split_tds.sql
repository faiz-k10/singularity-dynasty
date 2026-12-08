-- Split touchdowns and interceptions in the per-player-week game log, so the Season Simulations "season so far" strip
-- (web/lib/seasonLine.js) shows the same stats as the simulation's bars: Pass TDs, Rush TDs, Rec TDs and INTs.
-- `tds` (the combined count) stays. Filled by model/player_game_log.R and web/scripts/publish-player-game-log.mjs
-- (full refresh), from the next game-log publish on. Run once in the Supabase SQL editor.

alter table public.player_game_log
  add column if not exists pass_tds numeric,
  add column if not exists rush_tds numeric,
  add column if not exists rec_tds numeric,
  add column if not exists ints numeric;
