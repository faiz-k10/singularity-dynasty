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
# RESULT (Dec 6 2026, 22,505 player-weeks 2022-2026 wk 11; also uses xFP over the last 3 / last game and the xFP of
# teammates listed Out / Doubtful that week, nflverse load_injuries). Mean absolute error, ours vs Sleeper:
#   QB 6.07 vs 6.56  (ours better -- but Sleeper's QB projections run ~2-3 pts high; shifted by its own median error
#                     Sleeper is 6.03, a tie)
#   RB 4.66 vs 4.36, WR 4.70 vs 4.49, TE 3.75 vs 3.62  (Sleeper better in every season, 2026 included; bias-shifted
#                     Sleeper is better still: 4.31 / 4.44 / 3.62)
# Best weight on OUR number, chosen on the other seasons: QB 0.7, RB 0.0, WR 0.1 (no real gain), TE 0.3 (-0.03, CI
# excludes 0). The teammates-out features moved RB by 0.007 and WR / TE by ~0, so the gap is NOT simply injury news.
# Verdict: free nflverse data alone does not replace Sleeper for RB / WR / TE; the live engine's weights on our own number
# (QB .5, RB .2, WR .4, TE .4) are, if anything, too high for RB and WR.
suppressMessages({ library(nflreadr); library(data.table); library(httr); library(jsonlite) })
POS <- c("QB", "RB", "WR", "TE"); FIT_SEASONS <- 2019:2026; TEST_SEASONS <- 2022:2026; MIN_PRIOR <- 3
DECAY <- c(QB = 0.90, RB = 0.87, WR = 0.89, TE = 0.92)  # the engine's own per-game decays
GRID <- seq(0, 1, by = 0.1)
nm <- function(n) tolower(gsub("\\s+(jr|sr|ii|iii|iv|v)$", "", gsub("[.']", "", n), ignore.case = TRUE))

# ---- data ----
ps <- as.data.table(load_player_stats(seasons = FIT_SEASONS))
ps <- ps[season_type == "REG" & position %in% POS & week <= 17 & !is.na(fantasy_points_ppr),
         .(player_id, name = player_display_name, pos = position, team, opp_team = opponent_team, season, week, fp = fantasy_points_ppr)]
xo <- as.data.table(load_ff_opportunity(seasons = FIT_SEASONS, stat_type = "weekly"))
xo <- xo[, .(xfp = sum(total_fantasy_points_exp, na.rm = TRUE)), by = .(player_id, season = as.integer(season), week = as.integer(week))]
ps <- merge(ps, xo, by = c("player_id", "season", "week"), all.x = TRUE)
sc <- as.data.table(load_schedules(FIT_SEASONS))[game_type == "REG" & !is.na(total_line)]
lines <- rbind(sc[, .(season, week, team = home_team, itt = (total_line + spread_line) / 2, home = 1)],
               sc[, .(season, week, team = away_team, itt = (total_line - spread_line) / 2, home = 0)])
ps <- merge(ps, lines, by = c("season", "week", "team"), all.x = TRUE)
setorder(ps, player_id, season, week)

# recency-weighted mean of the PREVIOUS values (NA values carry no weight)
ema_prev <- function(x, d) {
  out <- numeric(length(x)); S <- 0; W <- 0
  for (i in seq_along(x)) { out[i] <- if (W > 0) S / W else NA_real_; if (!is.na(x[i])) { S <- d * S + x[i]; W <- d * W + 1 } else { S <- d * S; W <- d * W } }
  out
}
last3_prev <- function(x) { n <- length(x); sapply(seq_len(n), function(i) if (i <= 1) NA_real_ else mean(x[max(1, i - 3):(i - 1)])) }
ps[, `:=`(wfp = ema_prev(fp, DECAY[[pos[1]]]), wxfp = ema_prev(xfp, DECAY[[pos[1]]]), l3 = last3_prev(fp), x3 = last3_prev(ifelse(is.na(xfp), fp, xfp)), x1 = shift(ifelse(is.na(xfp), fp, xfp)), n = seq_len(.N) - 1), by = player_id]

# points VACATED by teammates ruled out this week (nflverse weekly injury reports, Out / Doubtful): each listed teammate's
# recency-weighted expected points as of his last game, summed by where he plays -- the news Sleeper's projections carry
ema_post <- function(x, d) { out <- numeric(length(x)); S <- 0; W <- 0
  for (i in seq_along(x)) { if (!is.na(x[i])) { S <- d * S + x[i]; W <- d * W + 1 } else { S <- d * S; W <- d * W }; out[i] <- if (W > 0) S / W else NA_real_ }
  out }
ps[, wpost := ema_post(ifelse(is.na(xfp), fp, xfp), DECAY[[pos[1]]]), by = player_id]
inj <- as.data.table(load_injuries(FIT_SEASONS))[season_type == "REG" & report_status %in% c("Out", "Doubtful"), .(season, week, team, player_id = gsis_id)]
inj <- unique(inj)[, t := season * 100 + week]
last <- ps[, .(player_id, t = season * 100 + week, gt = season * 100 + week, ipos = pos, wpost)]
setkey(last, player_id, t); setkey(inj, player_id, t)
inj <- last[inj, roll = TRUE, rollends = c(FALSE, FALSE)]  # his latest game before that week
inj <- inj[!is.na(wpost) & gt %/% 100 >= season - 1]  # played this season or last
vac <- inj[!is.na(ipos), .(vac_qb = sum(wpost[ipos == "QB"]), vac_rb = sum(wpost[ipos == "RB"]), vac_wr = sum(wpost[ipos == "WR"]), vac_te = sum(wpost[ipos == "TE"])), by = .(season, week, team)]
ps <- merge(ps, vac, by = c("season", "week", "team"), all.x = TRUE)
for (v in c("vac_qb", "vac_rb", "vac_wr", "vac_te")) set(ps, which(is.na(ps[[v]])), v, 0)
ps[, vac_same := fifelse(pos == "QB", vac_qb, fifelse(pos == "RB", vac_rb, fifelse(pos == "WR", vac_wr, vac_te)))]
ps[, vac_pass := vac_wr + vac_te + 0.5 * vac_rb - fifelse(pos == "WR", vac_wr, fifelse(pos == "TE", vac_te, fifelse(pos == "RB", 0.5 * vac_rb, 0)))]

# opponent allowance to the position: points the defense gave up per game (this season's earlier weeks + last season,
# last season at half weight), relative to the league, shrunk toward 1 with 6 games' worth of league average
allowed <- ps[, .(pts = sum(fp)), by = .(season, week, def = opp_team, pos)]
league <- allowed[, .(lg = mean(pts)), by = .(season, pos)]
opp_factor <- function(s, w, d, p) {
  a <- allowed[pos == p & def == d & ((season == s & week < w) | season == s - 1)]
  if (!nrow(a)) return(1)
  wt <- ifelse(a$season == s, 1, 0.5); lg <- league[pos == p & season == s - 1, lg]; if (!length(lg)) lg <- league[pos == p & season == s, lg]
  ratio_sum <- sum(wt * a$pts / lg); (ratio_sum + 6) / (sum(wt) + 6)
}
keys <- unique(ps[, .(season, week, opp_team, pos)])
keys[, opp := mapply(opp_factor, season, week, opp_team, pos)]
ps <- merge(ps, keys, by = c("season", "week", "opp_team", "pos"), all.x = TRUE)
d <- ps[n >= MIN_PRIOR & !is.na(wfp) & !is.na(itt)]
d[is.na(wxfp), wxfp := wfp]; d[is.na(l3), l3 := wfp]; d[is.na(x3), x3 := wxfp]; d[is.na(x1), x1 := wxfp]

# ---- the model ----
form <- fp ~ wxfp + wfp + l3 + x3 + x1 + vac_same + I(vac_same * wxfp / 10) + vac_pass + I(vac_qb > 8) + I((vac_qb > 8) * wxfp) + I(wxfp * (itt - 22.5)) + I(wfp * (itt - 22.5)) + I(wxfp * (opp - 1)) + home + log(n)
d[, ours := NA_real_]
for (p in POS) for (s in TEST_SEASONS) {
  tr <- d[pos == p & season != s & season < 2026]  # never fit on 2026 or the held-out season
  m <- lm(form, data = tr)
  d[pos == p & season == s, ours := pmax(0, predict(m, newdata = .SD))]
}
coefs <- lapply(setNames(POS, POS), function(p) round(coef(lm(form, data = d[pos == p & season < 2026])), 3))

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
cat("\n=== Coefficients (fit on 2019-2025) ===\n"); print(coefs)
saveRDS(t, "backtest_nflverse_weekly_rows.rds")
