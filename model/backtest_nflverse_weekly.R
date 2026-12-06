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
suppressMessages({ library(nflreadr); library(data.table); library(httr); library(jsonlite); library(quantreg); library(xgboost) })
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
# snap share (offense %), nflverse / PFR snap counts joined to the GSIS id
sn <- as.data.table(load_snap_counts(FIT_SEASONS))[game_type == "REG", .(pfr_player_id, season, week, snap = offense_pct)]
idmap <- as.data.table(load_players())[!is.na(pfr_id) & !is.na(gsis_id), .(pfr_player_id = pfr_id, player_id = gsis_id)]
sn <- unique(merge(sn, unique(idmap, by = "pfr_player_id"), by = "pfr_player_id")[, .(player_id, season, week, snap)], by = c("player_id", "season", "week"))
ps <- merge(ps, sn, by = c("player_id", "season", "week"), all.x = TRUE)
setorder(ps, player_id, season, week)

# recency-weighted mean of the PREVIOUS values (NA values carry no weight)
ema_prev <- function(x, d) {
  out <- numeric(length(x)); S <- 0; W <- 0
  for (i in seq_along(x)) { out[i] <- if (W > 0) S / W else NA_real_; if (!is.na(x[i])) { S <- d * S + x[i]; W <- d * W + 1 } else { S <- d * S; W <- d * W } }
  out
}
last3_prev <- function(x) { n <- length(x); sapply(seq_len(n), function(i) if (i <= 1) NA_real_ else mean(x[max(1, i - 3):(i - 1)])) }
ps[, `:=`(wfp = ema_prev(fp, DECAY[[pos[1]]]), wxfp = ema_prev(xfp, DECAY[[pos[1]]]), l3 = last3_prev(fp), x3 = last3_prev(ifelse(is.na(xfp), fp, xfp)), x1 = shift(ifelse(is.na(xfp), fp, xfp)), n = seq_len(.N) - 1,
           s1 = shift(snap), s3 = last3_prev(snap), wsn = ema_prev(snap, DECAY[[pos[1]]])), by = player_id]

# points VACATED by teammates ruled out this week (nflverse weekly injury reports, Out / Doubtful): each listed teammate's
# recency-weighted expected points as of his last game, summed by where he plays -- the news Sleeper's projections carry
ema_post <- function(x, d) { out <- numeric(length(x)); S <- 0; W <- 0
  for (i in seq_along(x)) { if (!is.na(x[i])) { S <- d * S + x[i]; W <- d * W + 1 } else { S <- d * S; W <- d * W }; out[i] <- if (W > 0) S / W else NA_real_ }
  out }
ps[, wpost := ema_post(ifelse(is.na(xfp), fp, xfp), DECAY[[pos[1]]]), by = player_id]
inj <- as.data.table(load_injuries(FIT_SEASONS))[game_type == "REG" & report_status %in% c("Out", "Doubtful"), .(season, week, team, player_id = gsis_id)]
inj <- unique(inj)[, t := season * 100 + week]
last <- ps[, .(player_id, t = season * 100 + week, gt = season * 100 + week, ipos = pos, wpost)]
setkey(last, player_id, t); setkey(inj, player_id, t)
inj <- last[inj, roll = TRUE, rollends = c(FALSE, FALSE)]  # his latest game before that week
inj <- inj[!is.na(wpost) & gt %/% 100 >= season - 1]  # played this season or last
vac <- inj[!is.na(ipos), .(vac_qb = sum(wpost[ipos == "QB"]), vac_rb = sum(wpost[ipos == "RB"]), vac_wr = sum(wpost[ipos == "WR"]), vac_te = sum(wpost[ipos == "TE"])), by = .(season, week, team)]
vprev <- vac[, .(season, week = week + 1L, team, pv_qb = vac_qb, pv_rb = vac_rb, pv_wr = vac_wr, pv_te = vac_te)]
ps <- merge(ps, vac, by = c("season", "week", "team"), all.x = TRUE)
ps <- merge(ps, vprev, by = c("season", "week", "team"), all.x = TRUE)
for (v in c("pv_qb", "pv_rb", "pv_wr", "pv_te")) set(ps, which(is.na(ps[[v]])), v, 0)
for (v in c("vac_qb", "vac_rb", "vac_wr", "vac_te")) set(ps, which(is.na(ps[[v]])), v, 0)
ps[, vac_same := fifelse(pos == "QB", vac_qb, fifelse(pos == "RB", vac_rb, fifelse(pos == "WR", vac_wr, vac_te)))]
ps[, vac_pass := vac_wr + vac_te + 0.5 * vac_rb - fifelse(pos == "WR", vac_wr, fifelse(pos == "TE", vac_te, fifelse(pos == "RB", 0.5 * vac_rb, 0)))]

# teammates BACK this week (out last week, not this week): the starter returning squeezes the fill-in
ps[, ret_same := pmax(0, fifelse(pos == "QB", pv_qb - vac_qb, fifelse(pos == "RB", pv_rb - vac_rb, fifelse(pos == "WR", pv_wr - vac_wr, pv_te - vac_te))))]

# role features: this season only, a fast average, and his SHARE of his team's expected points at his position times the
# size of that pool (a back who takes over a backfield shows up in the share long before a slow average catches it)
xv <- function(z, f) ifelse(is.na(z), f, z)
ps[, xe := xv(xfp, fp)]
ps[, `:=`(fx = ema_prev(xe, 0.6), cs_x = { v <- rep(NA_real_, .N); for (i in seq_len(.N)) { k <- which(season[seq_len(i - 1)] == season[i]); if (length(k)) v[i] <- mean(xe[k]) }; v },
          cs_n = { v <- integer(.N); for (i in seq_len(.N)) v[i] <- sum(season[seq_len(i - 1)] == season[i]); v }), by = player_id]
pool <- ps[, .(tp = sum(xe)), by = .(season, week, team, pos)]
setorder(pool, team, pos, season, week)
pool[, tpool := ema_prev(tp, 0.85), by = .(team, pos)]
ps <- merge(ps, pool[, .(season, week, team, pos, tp, tpool)], by = c("season", "week", "team", "pos"), all.x = TRUE)
setorder(ps, player_id, season, week)
ps[, sh := fifelse(tp > 0, xe / tp, 0)]
ps[, `:=`(wsh = ema_prev(sh, 0.75), sh1 = shift(sh)), by = player_id]
ps[, sh_x := wsh * tpool]

# depth chart: his rank at his position on the team's chart for THIS week (nflverse weekly charts up to 2024; from 2025 the
# daily snapshots, taking the last one before kickoff). WR ranks run across all receivers from 2025, so they are grouped in
# threes to match the old per-slot depth (1 = a starting receiver). Missing from the chart = 4.
pos_of <- function(x) fifelse(x %in% c("RB", "HB"), "RB", fifelse(x %in% c("WR", "TE", "QB"), x, NA_character_))
oldc <- as.data.table(load_depth_charts(intersect(FIT_SEASONS, 2019:2024)))[formation == "Offense" & game_type == "REG"]
oldc <- oldc[, .(season, week = as.integer(week), player_id = gsis_id, dpos = pos_of(depth_position), dr = suppressWarnings(as.integer(depth_team)))]
newc <- rbindlist(lapply(intersect(FIT_SEASONS, 2025:2030), function(yr) {
  b <- tryCatch(as.data.table(load_depth_charts(yr)), error = function(e) NULL); if (is.null(b)) return(NULL)
  b <- b[pos_abb %in% POS, .(team, at = as.POSIXct(dt, format = "%Y-%m-%dT%H:%M:%SZ", tz = "UTC"), player_id = gsis_id, dpos = pos_abb,
         dr = fifelse(pos_abb == "WR", as.integer(ceiling(pos_rank / 3)), as.integer(pos_rank)))]
  g <- as.data.table(load_schedules(yr))[game_type == "REG"]
  g <- rbind(g[, .(season, week, team = home_team, gameday)], g[, .(season, week, team = away_team, gameday)])
  g[, at := as.POSIXct(paste(gameday, "06:00:00"), tz = "UTC")]  # last snapshot before game day
  snaps <- unique(b[, .(team, at, snap_at = at)]); setkey(snaps, team, at); setkey(g, team, at)
  g <- snaps[g, roll = TRUE][!is.na(snap_at)]
  merge(g[, .(season, week, team, at = snap_at)], b, by = c("team", "at"))[, .(season, week, player_id, dpos, dr)]
}))
dc <- rbind(oldc, newc)[!is.na(dpos) & !is.na(dr) & !is.na(player_id)]
dc <- dc[, .(dr = min(dr)), by = .(season, week, player_id, dpos)]
cov <- unique(dc[, .(season, week)])
ps <- merge(ps, dc, by.x = c("season", "week", "player_id", "pos"), by.y = c("season", "week", "player_id", "dpos"), all.x = TRUE)
ps[, dmiss := as.integer(!paste(season, week) %in% paste(cov$season, cov$week))]
ps[is.na(dr), dr := 4L][dr > 4, dr := 4L]
setorder(ps, player_id, season, week)
ps[, dr_prev := shift(dr), by = player_id][is.na(dr_prev), dr_prev := dr]
cat("depth chart coverage (player-weeks with a chart):", round(mean(ps$dmiss == 0), 3), "\n"); print(ps[dmiss == 0, .(on_chart = round(mean(dr < 4), 3)), by = .(season)][order(season)])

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
for (v in c("s1", "s3", "wsn")) set(d, which(is.na(d[[v]])), v, 0.5)
d[is.na(cs_x), cs_x := wxfp]; d[is.na(fx), fx := wxfp]; d[is.na(wsh), wsh := 0]; d[is.na(sh1), sh1 := wsh]; d[is.na(sh_x), sh_x := wxfp]
d[is.na(wxfp), wxfp := wfp]; d[is.na(l3), l3 := wfp]; d[is.na(x3), x3 := wxfp]; d[is.na(x1), x1 := wxfp]

# ---- the model ----
base <- fp ~ wxfp + wfp + l3 + x3 + x1 + vac_same + I(vac_same * wxfp / 10) + vac_pass + I(vac_qb > 8) + I((vac_qb > 8) * wxfp) + I(wxfp * (itt - 22.5)) + I(wfp * (itt - 22.5)) + I(wxfp * (opp - 1)) + home + log(n)
snapf <- update(base, . ~ . + s1 + s3 + wsn + I(s1 * wxfp) + I(s3 * wxfp))
depthf <- update(snapf, . ~ . + factor(dr) + I((dr == 1) * wxfp) + I(dr - dr_prev) + I((dr - dr_prev) * wxfp))
rolef <- update(depthf, . ~ . + cs_x + I(cs_x * pmin(cs_n, 8) / 8) + fx + sh_x + I(sh1 * tpool))
VARIANTS <- list(ols_base = list(base, "ols"), med_base = list(base, "med"), med_snap = list(snapf, "med"), med_depth = list(depthf, "med"), med_role = list(rolef, "med"))
fitp <- function(f, how, tr, te) { m <- if (how == "ols") lm(f, data = tr) else rq(f, tau = 0.5, data = tr, method = "br"); pmax(0, predict(m, newdata = te)) }
for (v in names(VARIANTS)) { d[, (v) := NA_real_]
  for (p in POS) for (s in TEST_SEASONS) {
    tr <- d[pos == p & season != s & season < 2026]  # never fit on 2026 or the held-out season
    d[pos == p & season == s, (v) := fitp(VARIANTS[[v]][[1]], VARIANTS[[v]][[2]], tr, .SD)]
  } }
# gradient-boosted trees on the same inputs, absolute-error loss (= aims at the median). The number of trees is chosen
# by early stopping on the LAST training season of each fold, then refit on all training seasons: the held-out season
# never picks anything.
XF <- c("wxfp", "wfp", "l3", "x3", "x1", "vac_same", "vac_pass", "vac_qb", "ret_same", "itt", "opp", "home", "n", "s1", "s3", "wsn", "dr", "dr_prev", "week", "cs_x", "cs_n", "fx", "wsh", "sh1", "tpool", "sh_x")
XP <- list(objective = "reg:absoluteerror", eta = 0.03, max_depth = 4, subsample = 0.8, colsample_bytree = 0.8, min_child_weight = 30, nthread = 4)
gbm_fit <- function(tr, te) {
  mx <- function(z) as.matrix(z[, ..XF])
  last <- max(tr$season); a <- tr[season != last]; b <- tr[season == last]
  m0 <- xgb.train(XP, xgb.DMatrix(mx(a), label = a$fp), nrounds = 3000, evals = list(v = xgb.DMatrix(mx(b), label = b$fp)), early_stopping_rounds = 100, verbose = 0)
  it <- xgb.attr(m0, "best_iteration"); it <- if (is.null(it)) 3000 else as.integer(it) + 1
  m <- xgb.train(XP, xgb.DMatrix(mx(tr), label = tr$fp), nrounds = it, verbose = 0)
  pmax(0, predict(m, mx(te)))
}
d[, gbm := NA_real_]
for (p in POS) for (s in TEST_SEASONS) { tr <- d[pos == p & season != s & season < 2026]; d[pos == p & season == s, gbm := gbm_fit(tr, .SD)] }
d[, avg := (med_role + gbm) / 2]
VARIANTS$gbm <- list(NULL, "gbm"); VARIANTS$avg <- list(NULL, "avg")
form <- rolef
d[, ours := avg]
coefs <- lapply(setNames(POS, POS), function(p) round(coef(rq(form, tau = 0.5, data = d[pos == p & season < 2026], method = "br")), 3))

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
cat("\n=== Each step, MAE (all seasons) vs Sleeper ===\n")
for (p in POS) { x <- t[pos == p]; cat(sprintf("%-3s Sleeper %.3f | %s\n", p, mae(x$fp, x$sleeper), paste(sprintf("%s %.3f", names(VARIANTS), sapply(names(VARIANTS), function(v) mae(x$fp, x[[v]]))), collapse = " | "))) }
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
