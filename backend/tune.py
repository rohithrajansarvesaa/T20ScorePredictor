"""Pick tree depth and over grouping on the validation seasons only.

Test seasons are dropped before anything is scored. Venue/team/player averages
are rebuilt from the fit seasons, so validation results can't leak in through
them. Each validation season is scored by models that early-stopped on the
other one, so the season that picks the tree count never grades it.

Run with `make tune`, then copy the winner into MAX_DEPTH and PHASES in train.py.
"""
import sys
from pathlib import Path

import numpy as np
import pandas as pd
import xgboost as xgb
from joblib import Parallel, delayed

sys.path.insert(0, str(Path(__file__).parent))
from features import INN1_FEATURES, INN2_FEATURES, TARGET, build_features, load_data, to_final_score
from train import FIT_SEASONS, VAL_SEASONS, XGB_PARAMS

DEPTHS = [2, 3, 4, 5, 6]
GROUPINGS: dict[str, list[tuple[int, int]]] = {
    "one model":           [(1, 20)],
    "1-10/11-20":          [(1, 10), (11, 20)],
    "1-6/7-15/16-20":      [(1, 6), (7, 15), (16, 20)],
    "1-6/7-11/12-16/17-20": [(1, 6), (7, 11), (12, 16), (17, 20)],
    "every 4 overs":       [(o, o + 3) for o in range(1, 21, 4)],
    "every over":          [(o, o) for o in range(1, 21)],
}


def val_mae(df: pd.DataFrame, features: list[str], depth: int, phases: list[tuple[int, int]]) -> float:
    """Validation MAE: averaged within each over, then across overs."""
    params = {**XGB_PARAMS, "max_depth": depth, "n_jobs": 1}
    parts = []
    for lo, hi in phases:
        rows = df[df["over"].between(lo, hi)]
        fit = rows[rows["season"].isin(FIT_SEASONS)]
        for score_season in VAL_SEASONS:
            stop = rows[rows["season"].isin(VAL_SEASONS - {score_season})]
            score = rows[rows["season"] == score_season]
            model = xgb.XGBRegressor(**params)
            model.fit(
                fit[features].astype(float), fit[TARGET] - fit["runs_so_far"],
                eval_set=[(stop[features].astype(float), stop[TARGET] - stop["runs_so_far"])],
                verbose=False,
            )
            pred = to_final_score(model.predict(score[features].astype(float)), score["runs_so_far"])
            parts.append(pd.DataFrame({"over": score["over"], "err": np.abs(pred - score[TARGET])}))
    return float(pd.concat(parts).groupby("over")["err"].mean().mean())


def main() -> None:
    print(f"Fit {min(FIT_SEASONS)}–{max(FIT_SEASONS)}, validate on {sorted(VAL_SEASONS)}")
    df1, df2 = build_features(*load_data(), strength_seasons=FIT_SEASONS)
    keep = FIT_SEASONS | VAL_SEASONS
    innings = [(df1[df1["season"].isin(keep)], INN1_FEATURES), (df2[df2["season"].isin(keep)], INN2_FEATURES)]

    combos = [(name, depth) for name in GROUPINGS for depth in DEPTHS]
    maes = Parallel(n_jobs=-2)(
        delayed(val_mae)(df, feats, depth, GROUPINGS[name])
        for name, depth in combos for df, feats in innings
    )
    table = pd.DataFrame(combos, columns=["over groups", "depth"])
    table["inn1"], table["inn2"] = maes[0::2], maes[1::2]
    table["mean"] = table[["inn1", "inn2"]].mean(axis=1)
    print(table.sort_values("mean").round(2).to_string(index=False))


if __name__ == "__main__":
    main()
