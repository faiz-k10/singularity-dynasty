# The weekly median, built from free nflverse data only (founder, Dec 6 2026: "dont use sleeper at all").
# One source for both the weekly run (projection_engine.R calls wm_weekly_medians) and its backtest
# (backtest_nflverse_weekly.R, which fits the same wm_fit / wm_predict leave-one-season-out; its header has the results:
# MAE 2022-26 QB 6.10 / RB 4.43 / WR 4.47 / TE 3.58 vs Sleeper's 6.56 / 4.36 / 4.49 / 3.62).
#
# Model, per position: the average of two fits aimed at the MEDIAN (the number that minimises the average miss):
# a quantile regression and boosted trees with absolute-error loss, on
#   recency-weighted PPR points and expected points (ffopportunity), last 3 / last game, the betting line's implied team
#   total, the opponent's points allowed to the position, home, snap share (last game, last 3, weighted), depth-chart rank
#   this week and its change, this-season usage, a fast usage average, his share of the team's expected points at his
#   position x the size of that pool, and teammates listed Out / Doubtful (and back from it) this week.
# Needs data.table, quantreg, xgboost (the GitHub runner installs them, .github/workflows/weekly.yml).
suppressMessages({ library(nflreadr); library(data.table); library(quantreg); library(xgboost) })

WM_POS <- c("QB", "RB", "WR", "TE")
WM_DECAY <- c(QB = 0.90, RB = 0.87, WR = 0.89, TE = 0.92)
WM_MIN_PRIOR <- 3     # games of history needed for a prediction (fewer -> the engine keeps its own number)
WM_FIRST_SEASON <- 2019

wm_ema_prev <- function(x, d) {  # recency-weighted mean of the PREVIOUS values (NA carries no weight)
  out <- numeric(length(x)); S <- 0; W <- 0
  for (i in seq_along(x)) { out[i] <- if (W > 0) S / W else NA_real_; if (!is.na(x[i])) { S <- d * S + x[i]; W <- d * W + 1 } else { S <- d * S; W <- d * W } }
  out
}
wm_ema_post <- function(x, d) {  # the same, including the current value
  out <- numeric(length(x)); S <- 0; W <- 0
  for (i in seq_along(x)) { if (!is.na(x[i])) { S <- d * S + x[i]; W <- d * W + 1 } else { S <- d * S; W <- d * W }; out[i] <- if (W > 0) S / W else NA_real_ }
  out
}
wm_last3_prev <- function(x) { n <- length(x); vapply(seq_len(n), function(i) if (i <= 1) NA_real_ else mean(x[max(1, i - 3):(i - 1)], na.rm = TRUE), 0) }

# One row per player-game (training) plus, optionally, one row per player for the week to project (targets: player_id,
# name, pos, team, season, week; fp = NA). Every feature uses only rows BEFORE its own.
wm_features <- function(seasons, targets = NULL, through = NULL) {
  ps <- as.data.table(load_player_stats(seasons = seasons))
  ps <- ps[season_type == "REG" & position %in% WM_POS & week <= 17 & !is.na(fantasy_points_ppr),
           .(player_id, name = player_display_name, pos = position, team, opp_team = opponent_team, season, week, fp = fantasy_points_ppr)]
  if (!is.null(through)) ps <- ps[season * 100 + week < through]  # nothing from the week being projected or later
  xo <- as.data.table(load_ff_opportunity(seasons = seasons, stat_type = "weekly"))
  xo <- xo[, .(xfp = sum(total_fantasy_points_exp, na.rm = TRUE)), by = .(player_id, season = as.integer(season), week = as.integer(week))]
  ps <- merge(ps, xo, by = c("player_id", "season", "week"), all.x = TRUE)

  sc <- as.data.table(load_schedules(seasons))[game_type == "REG"]
  sides <- rbind(sc[, .(season, week, team = home_team, opp = away_team, itt = (total_line + spread_line) / 2, home = 1, gameday)],
                 sc[, .(season, week, team = away_team, opp = home_team, itt = (total_line - spread_line) / 2, home = 0, gameday)])
  if (!is.null(targets) && nrow(targets)) {
    tg <- merge(as.data.table(targets), sides[, .(season, week, team, opp_team = opp)], by = c("season", "week", "team"), all.x = TRUE)
    tg <- tg[!is.na(opp_team)]  # a bye: no game, no median
    ps <- rbind(ps, tg[, .(player_id, name, pos, team, opp_team, season, week, fp = NA_real_, xfp = NA_real_)])
  }
  ps <- merge(ps, sides[!is.na(itt), .(season, week, team, itt, home)], by = c("season", "week", "team"), all.x = TRUE)
  ps <- unique(ps, by = c("player_id", "season", "week"))

  sn <- as.data.table(load_snap_counts(seasons))[game_type == "REG", .(pfr_player_id, season, week, snap = offense_pct)]
  idmap <- as.data.table(load_players())[!is.na(pfr_id) & !is.na(gsis_id), .(pfr_player_id = pfr_id, player_id = gsis_id)]
  sn <- unique(merge(sn, unique(idmap, by = "pfr_player_id"), by = "pfr_player_id")[, .(player_id, season, week, snap)], by = c("player_id", "season", "week"))
  ps <- merge(ps, sn, by = c("player_id", "season", "week"), all.x = TRUE)
  ps[is.na(fp), snap := NA_real_]  # the week being projected has no snaps yet
  setorder(ps, player_id, season, week)

  ps[, xe := ifelse(is.na(xfp), fp, xfp)]
  ps[, `:=`(wfp = wm_ema_prev(fp, WM_DECAY[[pos[1]]]), wxfp = wm_ema_prev(xfp, WM_DECAY[[pos[1]]]), l3 = wm_last3_prev(fp),
            x3 = wm_last3_prev(xe), x1 = shift(xe), n = seq_len(.N) - 1,
            s1 = shift(snap), s3 = wm_last3_prev(snap), wsn = wm_ema_prev(snap, WM_DECAY[[pos[1]]]),
            fx = wm_ema_prev(xe, 0.6),
            cs_x = { v <- rep(NA_real_, .N); for (i in seq_len(.N)) { k <- which(season[seq_len(i - 1)] == season[i]); if (length(k)) v[i] <- mean(xe[k], na.rm = TRUE) }; v },
            cs_n = { v <- integer(.N); for (i in seq_len(.N)) v[i] <- sum(season[seq_len(i - 1)] == season[i]); v }), by = player_id]

  # teammates ruled Out / Doubtful this week (weekly injury reports), each worth his recency-weighted expected points as of
  # his last game, summed by position; and the same for LAST week, so a teammate coming back shows up too
  ps[, wpost := wm_ema_post(xe, WM_DECAY[[pos[1]]]), by = player_id]
  inj <- rbindlist(lapply(seasons, function(s) tryCatch(as.data.table(load_injuries(s))[game_type == "REG" & report_status %in% c("Out", "Doubtful"),
                                                                                 .(season, week, team, player_id = gsis_id)], error = function(e) NULL)))
  inj <- unique(inj)[, t := season * 100 + week]
  inj_all <- copy(inj)
  last <- ps[!is.na(fp), .(player_id, t = season * 100 + week, gt = season * 100 + week, ipos = pos, wpost)]
  setkey(last, player_id, t); setkey(inj, player_id, t)
  inj <- last[inj, roll = TRUE, rollends = c(FALSE, FALSE)]
  inj <- inj[!is.na(wpost) & gt %/% 100 >= season - 1 & gt < t]
  vac <- inj[!is.na(ipos), .(vac_qb = sum(wpost[ipos == "QB"]), vac_rb = sum(wpost[ipos == "RB"]), vac_wr = sum(wpost[ipos == "WR"]), vac_te = sum(wpost[ipos == "TE"])), by = .(season, week, team)]
  vprev <- vac[, .(season, week = week + 1L, team, pv_qb = vac_qb, pv_rb = vac_rb, pv_wr = vac_wr, pv_te = vac_te)]
  ps <- merge(ps, vac, by = c("season", "week", "team"), all.x = TRUE)
  ps <- merge(ps, vprev, by = c("season", "week", "team"), all.x = TRUE)
  for (v in c("vac_qb", "vac_rb", "vac_wr", "vac_te", "pv_qb", "pv_rb", "pv_wr", "pv_te")) set(ps, which(is.na(ps[[v]])), v, 0)
  own <- function(q, r, w, e) fifelse(ps$pos == "QB", q, fifelse(ps$pos == "RB", r, fifelse(ps$pos == "WR", w, e)))
  ps[, vac_same := own(vac_qb, vac_rb, vac_wr, vac_te)]
  ps[, vac_pass := vac_wr + vac_te + 0.5 * vac_rb - own(0, 0.5 * vac_rb, vac_wr, vac_te)]
  ps[, ret_same := pmax(0, own(pv_qb - vac_qb, pv_rb - vac_rb, pv_wr - vac_wr, pv_te - vac_te))]

  # his share of the team's expected points at his position, and the size of that pool
  pool <- ps[!is.na(fp), .(tp = sum(xe, na.rm = TRUE)), by = .(season, week, team, pos)]
  pool <- rbind(pool, unique(ps[is.na(fp), .(season, week, team, pos, tp = NA_real_)]))
  setorder(pool, team, pos, season, week)
  pool[, tpool := wm_ema_prev(tp, 0.85), by = .(team, pos)]
  ps <- merge(ps, pool[, .(season, week, team, pos, tp, tpool)], by = c("season", "week", "team", "pos"), all.x = TRUE)
  setorder(ps, player_id, season, week)
  ps[, sh := fifelse(!is.na(tp) & tp > 0, xe / tp, NA_real_)]
  ps[, `:=`(wsh = wm_ema_prev(sh, 0.75), sh1 = shift(sh)), by = player_id]
  ps[, sh_x := wsh * tpool]

  # depth chart rank at his position for THIS week (weekly charts to 2024; from 2025 the last daily snapshot before game
  # day). WR ranks run across all receivers from 2025, grouped in threes to match the old per-slot depth. Off chart = 4.
  pos_of <- function(x) fifelse(x %in% c("RB", "HB"), "RB", fifelse(x %in% c("WR", "TE", "QB"), x, NA_character_))
  old_s <- intersect(seasons, 2019:2024)
  oldc <- if (length(old_s)) as.data.table(load_depth_charts(old_s))[formation == "Offense" & game_type == "REG",
            .(season, week = as.integer(week), team = club_code, player_id = gsis_id, dpos = pos_of(depth_position), dr = suppressWarnings(as.integer(depth_team)))] else NULL
  newc <- rbindlist(lapply(intersect(seasons, 2025:2100), function(yr) {
    b <- tryCatch(as.data.table(load_depth_charts(yr)), error = function(e) NULL); if (is.null(b) || !nrow(b)) return(NULL)
    b <- b[pos_abb %in% WM_POS, .(team, at = as.POSIXct(dt, format = "%Y-%m-%dT%H:%M:%SZ", tz = "UTC"), player_id = gsis_id, dpos = pos_abb,
           dr = as.integer(pos_rank))]
    g <- sides[season == yr, .(season, week, team, at = as.POSIXct(paste(gameday, "06:00:00"), tz = "UTC"))]
    snaps <- unique(b[, .(team, at, snap_at = at)]); setkey(snaps, team, at); setkey(g, team, at)
    g <- snaps[g, roll = TRUE][!is.na(snap_at)]
    merge(g[, .(season, week, team, at = snap_at)], b, by = c("team", "at"))[, .(season, week, team, player_id, dpos, dr, new = TRUE)]
  }))
  if (!is.null(oldc)) oldc[, new := FALSE]
  dc <- rbind(oldc, newc, fill = TRUE)[!is.na(dpos) & !is.na(dr) & !is.na(player_id)]
  dc <- dc[, .(dr = min(dr), new = new[1]), by = .(season, week, team, player_id, dpos)]
  # a player listed ahead of him who is Out / Doubtful this week moves him up a spot (an injured starter often stays on
  # the chart: the backup who starts must not read as a backup)
  outw <- unique(inj_all[, .(season, week, player_id, hurt = TRUE)])
  dc <- merge(dc, outw, by = c("season", "week", "player_id"), all.x = TRUE)[is.na(hurt), hurt := FALSE]
  dc[, ahead_out := vapply(seq_len(.N), function(i) sum(hurt & dr < dr[i]), 0L), by = .(season, week, team, dpos)]
  dc[, dr := pmax(1L, dr - ahead_out)]
  dc[new & dpos == "WR", dr := as.integer(ceiling(dr / 3))]  # receivers ranked across all slots from 2025: groups of three
  dc <- dc[, .(dr = min(dr)), by = .(season, week, player_id, dpos)]
  ps <- merge(ps, dc, by.x = c("season", "week", "player_id", "pos"), by.y = c("season", "week", "player_id", "dpos"), all.x = TRUE)
  ps[is.na(dr), dr := 4L][dr > 4, dr := 4L]
  setorder(ps, player_id, season, week)
  ps[, dr_prev := shift(dr), by = player_id][is.na(dr_prev), dr_prev := dr]

  # how many PPR points this opponent has allowed to the position, per game, vs the league (this season's earlier weeks +
  # last season at half weight, shrunk toward 1 with 6 games)
  allowed <- ps[!is.na(fp), .(pts = sum(fp)), by = .(season, week, def = opp_team, pos)]
  league <- allowed[, .(lg = mean(pts)), by = .(season, pos)]
  opp_factor <- function(s, w, d, p) {
    a <- allowed[pos == p & def == d & ((season == s & week < w) | season == s - 1)]
    if (!nrow(a)) return(1)
    wt <- ifelse(a$season == s, 1, 0.5); lg <- league[pos == p & season == s - 1, lg]; if (!length(lg)) lg <- league[pos == p & season == s, lg]
    (sum(wt * a$pts / lg) + 6) / (sum(wt) + 6)
  }
  keys <- unique(ps[, .(season, week, opp_team, pos)])
  keys[, opp := mapply(opp_factor, season, week, opp_team, pos)]
  ps <- merge(ps, keys, by = c("season", "week", "opp_team", "pos"), all.x = TRUE)

  d <- ps[n >= WM_MIN_PRIOR & !is.na(wfp) & season >= WM_FIRST_SEASON]
  d <- d[!(is.na(itt) & !is.na(fp))]  # training games need a betting line (as in the backtest)
  d[is.na(itt), `:=`(itt = 22.5, home = 0.5)]  # a line not posted yet: league-average total, no home side
  d[is.na(wxfp), wxfp := wfp]; d[is.na(l3), l3 := wfp]; d[is.na(x3), x3 := wxfp]; d[is.na(x1), x1 := wxfp]
  for (v in c("s1", "s3", "wsn")) set(d, which(is.na(d[[v]])), v, 0.5)
  d[is.na(cs_x), cs_x := wxfp]; d[is.na(fx), fx := wxfp]; d[is.na(wsh), wsh := 0]; d[is.na(sh1), sh1 := wsh]
  d[is.na(tpool), tpool := 0]; d[is.na(sh_x), sh_x := wxfp]
  d[]
}

WM_FORM <- fp ~ wxfp + wfp + l3 + x3 + x1 + vac_same + I(vac_same * wxfp / 10) + vac_pass + I(vac_qb > 8) + I((vac_qb > 8) * wxfp) +
  I(wxfp * (itt - 22.5)) + I(wfp * (itt - 22.5)) + I(wxfp * (opp - 1)) + home + log(n) +
  s1 + s3 + wsn + I(s1 * wxfp) + I(s3 * wxfp) +
  factor(dr) + I((dr == 1) * wxfp) + I(dr - dr_prev) + I((dr - dr_prev) * wxfp) +
  cs_x + I(cs_x * pmin(cs_n, 8) / 8) + fx + sh_x + I(sh1 * tpool)
WM_XF <- c("wxfp", "wfp", "l3", "x3", "x1", "vac_same", "vac_pass", "vac_qb", "ret_same", "itt", "opp", "home", "n", "s1", "s3", "wsn",
           "dr", "dr_prev", "week", "cs_x", "cs_n", "fx", "wsh", "sh1", "tpool", "sh_x")
WM_XP <- list(objective = "reg:absoluteerror", eta = 0.03, max_depth = 4, subsample = 0.8, colsample_bytree = 0.8, min_child_weight = 30, nthread = 4)

# Fit one position on its training rows. The number of trees is chosen by early stopping on the latest training season,
# then the trees are refit on all of it.
wm_fit <- function(tr) {
  tr <- tr[!is.na(fp)]
  set.seed(20261206)
  q <- rq(WM_FORM, tau = 0.5, data = tr, method = "br")
  mx <- function(z) as.matrix(z[, ..WM_XF])
  last <- max(tr$season); a <- tr[season != last]; b <- tr[season == last]
  m0 <- xgb.train(WM_XP, xgb.DMatrix(mx(a), label = a$fp), nrounds = 3000, evals = list(v = xgb.DMatrix(mx(b), label = b$fp)),
                  early_stopping_rounds = 100, verbose = 0)
  it <- xgb.attr(m0, "best_iteration"); it <- if (is.null(it)) 3000L else as.integer(it) + 1L
  g <- xgb.train(WM_XP, xgb.DMatrix(mx(tr), label = tr$fp), nrounds = it, verbose = 0)
  list(q = q, g = g, mx = mx)
}
wm_predict <- function(m, te) pmax(0, (pmax(0, predict(m$q, newdata = te)) + pmax(0, predict(m$g, m$mx(te)))) / 2)

# This week's medians for the given players (gsis ids). Their team this week comes from the weekly roster (or their last
# game); a team on a bye gets none. Returns data.table(player_id, median).
wm_weekly_medians <- function(season, week, ids) {
  ids <- unique(ids[!is.na(ids)]); s_ <- as.integer(season); w_ <- as.integer(week)
  seasons <- WM_FIRST_SEASON:s_
  ro <- tryCatch(as.data.table(load_rosters_weekly(season)), error = function(e) NULL)
  team_now <- if (!is.null(ro) && nrow(ro)) {
    r <- ro[week <= w_ & gsis_id %in% ids]
    r <- r[order(-week, status != "ACT")][!duplicated(gsis_id)]
    setNames(r$team, r$gsis_id)
  } else character(0)
  info <- as.data.table(load_player_stats(seasons = max(WM_FIRST_SEASON, s_ - 2):s_))[player_id %in% ids & position %in% WM_POS & season * 100 + week < s_ * 100 + w_]
  setorder(info, -season, -week); info <- info[!duplicated(player_id), .(player_id, name = player_display_name, pos = position, last_team = team)]
  info[, team := ifelse(player_id %in% names(team_now), team_now[player_id], last_team)]
  info[team == "LAR", team := "LA"]
  targets <- info[!is.na(team), .(player_id, name, pos, team, season = s_, week = w_)]
  d <- wm_features(seasons, targets, through = s_ * 100 + w_)
  tgt <- d[is.na(fp) & season == s_ & week == w_]
  out <- rbindlist(lapply(WM_POS, function(p) {
    te <- tgt[pos == p]; if (!nrow(te)) return(NULL)
    m <- wm_fit(d[pos == p & !is.na(fp)])
    data.table(player_id = te$player_id, median = wm_predict(m, te))
  }))
  cat("nflverse weekly medians:", nrow(out), "of", length(ids), "players (the rest keep the engine's own number)\n")
  out
}

# Players NOT active this week by the weekly roster (IR / reserve, practice squad, inactive, suspended, released, retired):
# full names, the same matching the injury report uses. Replaces the old "Sleeper has no projection -> OUT" check.
wm_not_active <- function(season, week) {
  w_ <- as.integer(week)
  ro <- as.data.table(load_rosters_weekly(season))[week <= w_]
  if (!nrow(ro)) return(character(0))
  wk <- max(ro$week)
  r <- ro[week == wk & position %in% WM_POS]
  active <- r[status == "ACT", unique(gsis_id)]
  # on a roster earlier this season and on none this week (released, unsigned): not on a team -- only when every team's
  # roster for the week is in, so a half-published week can't empty the slate
  gone <- if (uniqueN(ro[week == wk, team]) >= 32) ro[week < wk & position %in% WM_POS & !(gsis_id %in% ro[week == wk, gsis_id]), unique(full_name)] else character(0)
  # a reserve player designated to return who is on THIS week's injury report as anything but Out (practising, listed
  # Questionable / Doubtful) may be activated before kickoff -- the report decides him, not the roster
  rep <- tryCatch(as.data.table(load_injuries(season))[week == w_ & (is.na(report_status) | report_status != "Out"), unique(gsis_id)],
                  error = function(e) character(0))
  unique(c(r[!(gsis_id %in% active) & !(gsis_id %in% rep) & status != "ACT", full_name], gone))
}
