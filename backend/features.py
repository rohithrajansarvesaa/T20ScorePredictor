"""Feature engineering: compute per-over state snapshots from IPL(3) ball-by-ball data."""
from pathlib import Path

import numpy as np
import pandas as pd

BASE     = Path(__file__).resolve().parent.parent
DATA_DIR = BASE / "IPL(3)"
OUT_DIR  = BASE / "data" / "processed"
OUT_DIR.mkdir(parents=True, exist_ok=True)

TRAIN_SEASONS = set(range(2008, 2023))   # 2008–2022
TEST_SEASONS  = set(range(2023, 2026))   # 2023–2025

# Averages use every train season. Limiting them to the five most recent fit
# seasons gave a slightly higher MAE on the 2021–22 validation seasons in both
# innings (16.25 vs 16.13, and 10.25 vs 9.96).

INN1_FEATURES = [
    "over", "runs_so_far", "wickets_fallen",
    "crr", "last5_runs", "venue_avg", "toss_batting",
    "boundary_pct", "dot_pct",
    "batting_team_avg", "bowling_team_economy",
    "batters_sr", "bowler_economy_now",
]
INN2_FEATURES = INN1_FEATURES + [
    "target", "runs_needed", "balls_remaining", "req_rate",
]
TARGET = "final_score"

FEATURE_LABELS = {
    "over":                  "Over Number",
    "runs_so_far":           "Runs Scored",
    "wickets_fallen":        "Wickets Lost",
    "crr":                   "Current Run Rate",
    "last5_runs":            "Last 5 Overs Runs",
    "venue_avg":             "Venue Average",
    "toss_batting":          "Batting Team Won Toss",
    "boundary_pct":          "Boundary %",
    "dot_pct":               "Dot Ball %",
    "batting_team_avg":      "Batting Team Avg Score",
    "bowling_team_economy":  "Bowling Team Economy",
    "batters_sr":            "Batters' Strike Rate",
    "bowler_economy_now":    "Current Bowler Economy",
    "target":                "Target Score",
    "runs_needed":           "Runs Still Needed",
    "balls_remaining":       "Balls Remaining",
    "req_rate":              "Required Run Rate",
}


def to_final_score(remaining, runs_so_far):
    """Models predict runs still to come; add the runs already on the board."""
    return np.maximum(remaining, 0) + np.asarray(runs_so_far)


def _to_int_flag(series: pd.Series) -> pd.Series:
    return (
        series.astype(str).str.lower()
        .map({"true": 1, "false": 0, "1": 1, "0": 0})
        .fillna(0).astype(int)
    )


def load_data():
    deliveries = pd.read_csv(DATA_DIR / "all_ball_by_ball_data.csv", low_memory=False)
    matches    = pd.read_csv(DATA_DIR / "all_ipl_matches_data.csv",  low_memory=False)
    teams_df   = pd.read_csv(DATA_DIR / "all_teams_data.csv")

    team_names: dict[int, str] = dict(zip(teams_df["team_id"], teams_df["team_name"]))

    for col in ["is_wicket", "is_wide_ball", "is_no_ball"]:
        if col in deliveries.columns:
            deliveries[col] = _to_int_flag(deliveries[col])

    # Drop super-overs
    deliveries = deliveries[deliveries["innings"].isin([1, 2])].copy()

    return deliveries, matches, team_names


def _venue_averages(
    deliveries: pd.DataFrame,
    matches: pd.DataFrame,
    train_match_ids: set,
) -> tuple[dict, float]:
    train_inn1 = deliveries[
        deliveries["match_id"].isin(train_match_ids) &
        (deliveries["innings"] == 1)
    ]
    inn1_scores = (
        train_inn1.groupby("match_id")["total_runs"]
        .sum().reset_index(name="inn1_score")
    )
    venue_lookup = matches.set_index("match_id")["venue"]
    inn1_scores["venue"] = inn1_scores["match_id"].map(venue_lookup)

    global_avg = float(inn1_scores["inn1_score"].mean())
    venue_avgs = inn1_scores.groupby("venue")["inn1_score"].mean().to_dict()
    return venue_avgs, global_avg


def _team_strengths(
    deliveries: pd.DataFrame,
    train_match_ids: set,
    team_names: dict,
) -> tuple[dict, dict, float, float]:
    """Per-team batting/bowling strength, computed only from train-season matches."""
    train = deliveries[deliveries["match_id"].isin(train_match_ids)]

    team_inn = (
        train.groupby(["match_id", "innings"])
        .agg(
            runs=("total_runs", "sum"),
            bat_id=("team_batting", "first"),
            bowl_id=("team_bowling", "first"),
        )
        .reset_index()
    )

    global_avg_runs = float(team_inn["runs"].mean())

    bat_avg_by_id  = team_inn.groupby("bat_id")["runs"].mean().to_dict()
    bowl_avg_by_id = team_inn.groupby("bowl_id")["runs"].mean().to_dict()

    # Average final-innings score of the batting team ("batting strength")
    batting_strength = {
        team_names.get(tid, str(tid)): v for tid, v in bat_avg_by_id.items()
    }
    # Average runs conceded per over of the bowling team ("economy")
    bowling_economy = {
        team_names.get(tid, str(tid)): round(v / 20.0, 3) for tid, v in bowl_avg_by_id.items()
    }
    global_economy = global_avg_runs / 20.0

    return batting_strength, bowling_economy, global_avg_runs, global_economy


def _player_strengths(
    deliveries: pd.DataFrame,
    train_match_ids: set,
    shrink_k: float = 30.0,
) -> tuple[dict, dict, float, float]:
    """Per-player batting strike rate / bowling economy from train-season legal
    deliveries only, shrunk toward the global mean for thin sample sizes so a
    player with a handful of train-season balls doesn't get a noisy estimate."""
    train = deliveries[deliveries["match_id"].isin(train_match_ids)]
    legal = train[(train["is_wide_ball"] == 0) & (train["is_no_ball"] == 0)]

    # Batting strike rate: runs off the bat per 100 legal balls faced.
    bat_runs  = legal.groupby("batter")["batter_runs"].sum()
    bat_balls = legal.groupby("batter").size()
    global_sr = float(bat_runs.sum() / bat_balls.sum() * 100.0)
    # Shrinkage: sr_shrunk = (runs + k * global_sr/100) / (balls + k) * 100
    batter_sr = {
        name: round(
            (bat_runs[name] + shrink_k * (global_sr / 100.0)) / (bat_balls[name] + shrink_k) * 100.0,
            2,
        )
        for name in bat_runs.index
    }

    # Bowling economy: runs conceded (excl. byes/leg-byes/penalties, which
    # aren't charged to the bowler) per legal over bowled.
    # global_econ is runs per *over*, so it's divided by 6 to match the per-ball
    # prior, and the shrunk per-ball rate is scaled back up to runs per over.
    train = train.copy()
    train["bowler_runs"] = (
        train["total_runs"]
        - train.get("bye_runs", 0).fillna(0)
        - train.get("leg_bye_runs", 0).fillna(0)
        - train.get("penalty_runs", 0).fillna(0)
    )
    conceded     = train.groupby("bowler")["bowler_runs"].sum()
    legal_balls  = legal.groupby("bowler").size()
    global_econ  = float(conceded.sum() / (legal_balls.sum() / 6.0))
    bowler_econ = {
        name: round(
            (conceded.get(name, 0.0) + shrink_k * global_econ / 6.0)
            / (legal_balls.get(name, 0) + shrink_k) * 6.0,
            3,
        )
        for name in sorted(set(conceded.index) | set(legal_balls.index))
    }

    return batter_sr, bowler_econ, global_sr, global_econ


def build_features(
    deliveries: pd.DataFrame,
    matches: pd.DataFrame,
    team_names: dict,
    strength_seasons: set[int] = TRAIN_SEASONS,
) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Build over-by-over rows. Venue/team/player averages use only
    `strength_seasons`; tune.py narrows this so validation scores stay unseen."""
    train_ids = set(matches[matches["season_id"].isin(strength_seasons)]["match_id"])

    venue_avgs, global_avg = _venue_averages(deliveries, matches, train_ids)
    batting_strength, bowling_economy, global_bat_avg, global_economy = _team_strengths(
        deliveries, train_ids, team_names
    )
    batter_sr, bowler_econ, global_sr, global_bowler_econ = _player_strengths(
        deliveries, train_ids
    )

    final_scores: dict = (
        deliveries.groupby(["match_id", "innings"])["total_runs"]
        .sum().astype(int).to_dict()
    )
    inn1_totals = {mid: final_scores.get((mid, 1), 160) for mid in matches["match_id"]}

    match_meta = (
        matches.set_index("match_id")
        [["venue", "toss_winner", "toss_decision", "season_id"]]
        .to_dict("index")
    )

    records_1: list[dict] = []
    records_2: list[dict] = []

    for match_id, grp in deliveries.groupby("match_id"):
        if match_id not in match_meta:
            continue
        meta      = match_meta[match_id]
        venue     = str(meta["venue"])
        venue_avg = venue_avgs.get(venue, global_avg)
        season    = int(meta["season_id"])
        toss_w    = meta["toss_winner"]

        for innings in [1, 2]:
            inn = grp[grp["innings"] == innings]
            if inn.empty:
                continue
            final = final_scores.get((match_id, innings))
            if final is None:
                continue

            bat_id       = int(inn["team_batting"].iloc[0])
            bowl_id      = int(inn["team_bowling"].iloc[0])
            batting_team = team_names.get(bat_id,  str(bat_id))
            bowling_team = team_names.get(bowl_id, str(bowl_id))
            toss_batting = 1 if toss_w == bat_id else 0
            target       = inn1_totals.get(match_id, 160) + 1 if innings == 2 else None
            bat_strength = batting_strength.get(batting_team, global_bat_avg)
            bowl_econ    = bowling_economy.get(bowling_team, global_economy)

            cumruns    = 0
            cumwickets = 0
            over_runs: list[int] = []
            cum_legal      = 0
            cum_boundaries = 0
            cum_dots       = 0

            for over0 in range(20):
                over_data = inn[inn["over_number"] == over0]
                if over_data.empty:
                    break

                o_runs = int(over_data["total_runs"].sum())
                o_wk   = int(over_data["is_wicket"].sum())

                # Legal deliveries only (exclude wides and no-balls)
                legal_mask   = (over_data["is_wide_ball"] == 0) & (over_data["is_no_ball"] == 0)
                legal_del    = over_data[legal_mask]
                o_legal      = len(legal_del)
                o_boundaries = int((legal_del["batter_runs"] >= 4).sum())
                o_dots       = int((legal_del["batter_runs"] == 0).sum())

                cumruns    += o_runs
                cumwickets  = min(cumwickets + o_wk, 10)
                over_runs.append(o_runs)
                cum_legal      += o_legal
                cum_boundaries += o_boundaries
                cum_dots       += o_dots

                ov           = over0 + 1
                crr          = cumruns / ov
                last5        = sum(over_runs[-5:])
                boundary_pct = cum_boundaries / cum_legal if cum_legal > 0 else 0.0
                dot_pct      = cum_dots      / cum_legal if cum_legal > 0 else 0.0

                # The two batters at the crease, and the bowler, as of the
                # last ball bowled in this over — current personnel on the field.
                last_ball  = over_data.iloc[-1]
                striker    = last_ball["batter"]
                non_strike = last_ball["non_striker"]
                cur_bowler = last_ball["bowler"]
                batters_sr = (
                    batter_sr.get(striker, global_sr) + batter_sr.get(non_strike, global_sr)
                ) / 2.0
                cur_bowler_econ = bowler_econ.get(cur_bowler, global_bowler_econ)

                rec: dict = {
                    "match_id":       match_id,
                    "season":         season,
                    "innings":        innings,
                    "over":           ov,
                    "batting_team":   batting_team,
                    "bowling_team":   bowling_team,
                    "venue":          venue,
                    "runs_so_far":    cumruns,
                    "wickets_fallen": cumwickets,
                    "crr":            round(crr, 4),
                    "last5_runs":     last5,
                    "venue_avg":      round(venue_avg, 2),
                    "toss_batting":   toss_batting,
                    "boundary_pct":   round(boundary_pct, 4),
                    "dot_pct":        round(dot_pct, 4),
                    "batting_team_avg":     round(bat_strength, 2),
                    "bowling_team_economy": round(bowl_econ, 3),
                    "batters_sr":           round(batters_sr, 2),
                    "bowler_economy_now":   round(cur_bowler_econ, 3),
                    TARGET:           final,
                }

                if innings == 2:
                    balls_rem   = (20 - ov) * 6
                    runs_needed = max(0, target - cumruns)
                    rec.update({
                        "target":          target,
                        "runs_needed":     runs_needed,
                        "balls_remaining": balls_rem,
                        "req_rate":        round(runs_needed / (balls_rem / 6), 4)
                                           if balls_rem > 0 else 0.0,
                    })

                (records_1 if innings == 1 else records_2).append(rec)

    return pd.DataFrame(records_1), pd.DataFrame(records_2)


def main() -> None:
    print("Loading raw data …")
    deliveries, matches, team_names = load_data()
    seasons = sorted(matches["season_id"].unique())
    print(f"  {len(deliveries):,} deliveries | {len(matches)} matches | seasons {seasons[0]}–{seasons[-1]}")

    print("Building features …")
    df1, df2 = build_features(deliveries, matches, team_names)
    print(f"  Innings 1: {len(df1):,} over-states ({df1['match_id'].nunique()} matches)")
    print(f"  Innings 2: {len(df2):,} over-states ({df2['match_id'].nunique()} matches)")

    df1.to_csv(OUT_DIR / "features_inn1.csv", index=False)
    df2.to_csv(OUT_DIR / "features_inn2.csv", index=False)

    # Player-strength lookup tables for the live-prediction endpoint.
    train_ids = set(matches[matches["season_id"].isin(TRAIN_SEASONS)]["match_id"])
    batter_sr, bowler_econ, global_sr, global_bowler_econ = _player_strengths(deliveries, train_ids)
    import json
    (OUT_DIR / "player_stats.json").write_text(json.dumps({
        "batter_sr":         batter_sr,
        "bowler_economy":    bowler_econ,
        "global_sr":         global_sr,
        "global_bowler_econ": global_bowler_econ,
    }))
    print(f"  Player stats: {len(batter_sr)} batters, {len(bowler_econ)} bowlers")
    print(f"Saved → {OUT_DIR}/")


if __name__ == "__main__":
    main()
