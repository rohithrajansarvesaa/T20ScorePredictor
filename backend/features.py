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

INN1_FEATURES = [
    "over", "runs_so_far", "wickets_fallen",
    "crr", "last5_runs", "venue_avg", "toss_batting",
    "boundary_pct", "dot_pct",
]
INN2_FEATURES = INN1_FEATURES + [
    "target", "runs_needed", "balls_remaining", "req_rate",
]
TARGET = "final_score"

FEATURE_LABELS = {
    "over":            "Over Number",
    "runs_so_far":     "Runs Scored",
    "wickets_fallen":  "Wickets Lost",
    "crr":             "Current Run Rate",
    "last5_runs":      "Last 5 Overs Runs",
    "venue_avg":       "Venue Average",
    "toss_batting":    "Batting Team Won Toss",
    "boundary_pct":    "Boundary %",
    "dot_pct":         "Dot Ball %",
    "target":          "Target Score",
    "runs_needed":     "Runs Still Needed",
    "balls_remaining": "Balls Remaining",
    "req_rate":        "Required Run Rate",
}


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


def build_features(
    deliveries: pd.DataFrame,
    matches: pd.DataFrame,
    team_names: dict,
) -> tuple[pd.DataFrame, pd.DataFrame]:
    train_ids = set(matches[matches["season_id"].isin(TRAIN_SEASONS)]["match_id"])
    venue_avgs, global_avg = _venue_averages(deliveries, matches, train_ids)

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
    print(f"Saved → {OUT_DIR}/")


if __name__ == "__main__":
    main()
