# Can a weekly median built ONLY from free nflverse data match or beat Sleeper's projections? (founder, Dec 6 2026:
# "move away from Sleeper's numbers in the weekly projections"). Nothing here touches the live engine.
#
# Unit: every player-week where the player logged a game (regular season, weeks 1-17), 2022 -> the last finished 2026 week,
# with at least MIN_PRIOR earlier games. Features use ONLY games before that week:
#   wfp   recency-weighted PPR points per game (decay per game)
#   wxfp  recency-weighted expected PPR points (nflverse ffopportunity: what his targets / carries / air yards / field spots
#         are worth on average) -- the opportunity signal
#   l3    mean of his last 3 games
#   itt   his team's implied points for THIS game from the betting line (nflverse schedules total_line / spread_line)
#   opp   how many PPR points this opponent has allowed to the position, per game, vs the league (earlier games only, shrunk)
#   home, log(games)
# Model per position: least squares on those features (and their interactions with opportunity), fit leave-one-season-out
# (2019-2025; 2026 is scored with a fit on 2019-2025, never on itself). Scored by mean absolute error (what the site's
# start / sit and every earlier weekly backtest uses) and RMSE against what really happened, on the SAME player-weeks as
# Sleeper's own published projection (api.sleeper.app/projections, the same call the engine already makes every week;
# cached in sleeper_proj_cache.rds so it is fetched once). Then the best blend ours/Sleeper per position, chosen on the
# other seasons and scored on the held-out one.
# Run: Rscript backtest_nflverse_weekly.R
#
# LIVE since Dec 6 2026 (weekly_median.R). After the depth-chart fix (a player moves up for each Out / Doubtful player
# listed ahead of him): QB 6.072 / RB 4.422 / WR 4.462 / TE 3.572 vs Sleeper 6.564 / 4.359 / 4.492 / 3.619.
# RB opportunity test (founder: "heavier weight on opportunity for RBs"): a slower opportunity memory, carries / targets
# per game, share of the team's RB carries / targets, and all of them: 4.418-4.421 vs 4.421 now -- no gain, not adopted.
# RESULT, second pass (Dec 6 2026, founder: "beat Sleeper even if by a single decimal point"; 22,503 player-weeks
# 2022 - 2026 wk 11). What closed the gap, MAE pooled RB / WR / TE (Sleeper 4.360 / 4.493 / 3.621):
#   first model (least squares, aims at the AVERAGE)        4.639 / 4.694 / 3.751
#   aim at the MEDIAN instead (quantile regression)          4.522 / 4.542 / 3.628   <- the biggest single fix: MAE rewards
#                                                                                       the median; we sat ~1.2 pts high
#   + snap share (last game, last 3, weighted)               4.463 / 4.493 / 3.585
#   + depth-chart rank this week and its change              4.440 / 4.484 / 3.585
#   + this-season usage, fast usage, share of team pool      4.435 / 4.476 / 3.580
#   averaged with boosted trees on the same inputs           4.426 / 4.465 / 3.575   = "ours"
# Ours alone: WR beats Sleeper by 0.028, TE by 0.046 (both every season but one); RB still trails by 0.066 (wins 2025 only).
# Blended with Sleeper (weight on ours chosen on the other seasons): RB 0.4 -> 4.301 (-0.059), WR 0.6 -> 4.411 (-0.082),
# TE 0.6 -> 3.540 (-0.081), QB 0.7 -> 6.017 (-0.547); every CI excludes 0 and the blend beats Sleeper in every season.
# Where RB still loses: committee / backup backs (depth 2) and backs whose role grew mid-season (Chase Brown 2024, Bucky
# Irving 2024, Tuten / E. Johnson 2026), and weeks 1-3 (offseason news we can't see). The teammates-out feature was
# broken in the first pass (wrong column name) -- fixed, it helps little; teammates RETURNING added nothing.
suppressMessages({ library(httr); library(jsonlite) })
source("weekly_median.R")  # the model itself (wm_features / wm_fit / wm_predict) -- the same code the weekly run uses
POS <- WM_POS; FIT_SEASONS <- 2019:2026; TEST_SEASONS <- 2022:2026
GRID <- seq(0, 1, by = 0.1)
nm <- function(n) tolower(gsub("\\s+(jr|sr|ii|iii|iv|v)$", "", gsub("[.']", "", n), ignore.case = TRUE))

d <- wm_features(FIT_SEASONS)
d[, ours := NA_real_]
for (p in POS) for (s in TEST_SEASONS) {
  m <- wm_fit(d[pos == p & season != s & season < 2026])  # never fit on 2026 or the held-out season
  d[pos == p & season == s, ours := wm_predict(m, .SD)]
}

# ---- Sleeper's projections (cached) ----
cache <- "sleeper_proj_cache.rds"
sl <- if (file.exists(cache)) readRDS(cache) else data.table()
need <- unique(d[season %in% TEST_SEASONS, .(season, week)])
need <- need[!paste(season, week) %in% paste(sl$season, sl$week)]
for (i in seq_len(nrow(need))) {
  s <- need$season[i]; w <- need$week[i]
  u <- sprintf("https://api.sleeper.app/projections/nfl/%d/%d?season_type=regular&%s", s, w, paste0("position[]=", POS, collapse = "&"))
  r <- tryCatch(GET(u, timeout(30)), error = function(e) NULL)
  if (is.null(r) || status_code(r) != 200) { cat("no Sleeper data", s, w, "\n"); next }
  j <- fromJSON(content(r, "text", encoding = "UTF-8"), simplifyDataFrame = FALSE)
  rows <- rbindlist(lapply(j, function(e) if (is.null(e$player) || is.null(e$stats$pts_ppr)) NULL else
    data.table(season = s, week = w, pkey = paste0(nm(paste(e$player$first_name, e$player$last_name)), "|", e$player$position), sleeper = e$stats$pts_ppr)))
  sl <- rbind(sl, rows[!duplicated(pkey)]); Sys.sleep(0.4)
}
saveRDS(sl, cache)
d[, pkey := paste0(nm(name), "|", pos)]
t <- merge(d[season %in% TEST_SEASONS], sl, by = c("season", "week", "pkey"))
t <- t[!is.na(ours) & !is.na(sleeper)]

# ---- scoring ----
mae <- function(a, b) mean(abs(a - b)); rmse <- function(a, b) sqrt(mean((a - b)^2))
cat(sprintf("\nplayer-weeks scored: %d (%s)\n", nrow(t), paste(t[, .N, by = season][order(season), paste(season, N)], collapse = ", ")))
cat("\n=== MAE against what happened (lower is better): ours (nflverse only) vs Sleeper ===\n")
cat(sprintf("%-4s %-5s %6s %8s %8s %8s %8s\n", "pos", "seas", "n", "ours", "Sleeper", "ours-SL", "naive"))
for (p in POS) for (s in c(TEST_SEASONS, 0)) {
  x <- if (s == 0) t[pos == p] else t[pos == p & season == s]
  cat(sprintf("%-4s %-5s %6d %8.3f %8.3f %+8.3f %8.3f\n", p, if (s == 0) "all" else s, nrow(x), mae(x$fp, x$ours), mae(x$fp, x$sleeper), mae(x$fp, x$ours) - mae(x$fp, x$sleeper), mae(x$fp, x$wfp)))
}
cat("\n(naive = his recency-weighted points per game alone, for scale)\n")
cat("\n=== RMSE ===\n")
for (p in POS) { x <- t[pos == p]; cat(sprintf("%-4s ours %.3f  Sleeper %.3f\n", p, rmse(x$fp, x$ours), rmse(x$fp, x$sleeper))) }

cat("\n=== Best weight on OUR number in a blend (w*ours + (1-w)*Sleeper), chosen on the other seasons, scored held-out ===\n")
blend_mae <- function(x, w) mae(x$fp, w * x$ours + (1 - w) * x$sleeper)
for (p in POS) {
  x <- t[pos == p]
  pooled <- sapply(GRID, function(w) blend_mae(x, w))
  ho <- sapply(TEST_SEASONS, function(s) { wc <- GRID[which.min(sapply(GRID, function(w) blend_mae(x[season != s], w)))]; c(w = wc, blend = blend_mae(x[season == s], wc), sleeper = blend_mae(x[season == s], 0), ours = blend_mae(x[season == s], 1)) })
  colnames(ho) <- TEST_SEASONS
  # cluster bootstrap over weeks for the pooled-best weight vs pure Sleeper
  wb <- GRID[which.min(pooled)]; cl <- split(seq_len(nrow(x)), paste(x$season, x$week))
  bd <- replicate(500, { i <- unlist(cl[sample(length(cl), length(cl), TRUE)]); blend_mae(x[i], wb) - blend_mae(x[i], 0) })
  cat(sprintf("\n%s: pooled MAE by w: %s\n   best w = %.1f, vs pure Sleeper %+.3f (95%% CI %+.3f to %+.3f)\n", p,
              paste(sprintf("%.1f:%.3f", GRID, pooled), collapse = " "), wb, blend_mae(x, wb) - blend_mae(x, 0), quantile(bd, .025), quantile(bd, .975)))
  print(round(ho, 3))
}
saveRDS(t, "backtest_nflverse_weekly_rows.rds")
