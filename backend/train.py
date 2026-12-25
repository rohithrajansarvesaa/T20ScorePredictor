"""Train the XGBoost models for each innings. They predict runs still to come."""
import json
import pickle
import sys
from pathlib import Path

import numpy as np
import pandas as pd
import xgboost as xgb
from sklearn.linear_model import LinearRegression
from sklearn.metrics import mean_absolute_error

sys.path.insert(0, str(Path(__file__).parent))
from features import INN1_FEATURES, INN2_FEATURES, TARGET, OUT_DIR, TRAIN_SEASONS, TEST_SEASONS, to_final_score

MODELS_DIR = Path(__file__).resolve().parent.parent / "models"
MODELS_DIR.mkdir(parents=True, exist_ok=True)

# Held-out seasons *within* TRAIN_SEASONS, used to pick the early-stopping round
# here and the depth/over groups in tune.py. TEST_SEASONS is only for the final
# reported MAE/RMSE: don't use those numbers to choose settings.
_TRAIN_SORTED = sorted(TRAIN_SEASONS)
VAL_SEASONS = set(_TRAIN_SORTED[-2:])
FIT_SEASONS = TRAIN_SEASONS - VAL_SEASONS

# MAX_DEPTH and PHASES had the lowest error on the 2021–22 validation seasons
# (see tune.py). The leading combinations were within ~0.1 runs of each other.
MAX_DEPTH = 4
PHASES: list[tuple[int, int]] = [(1, 20)]

XGB_PARAMS: dict = dict(
    n_estimators=600,
    max_depth=MAX_DEPTH,
    learning_rate=0.04,
    subsample=0.85,
    colsample_bytree=0.85,
    min_child_weight=3,
    reg_alpha=0.05,
    reg_lambda=1.0,
    objective="reg:squarederror",
    eval_metric="mae",
    early_stopping_rounds=30,
    random_state=42,
    n_jobs=-1,
)


def train_per_over(
    df: pd.DataFrame,
    features: list[str],
    label: str,
) -> tuple[dict, dict]:
    """Train one model per phase (shared across its overs). Returns {over: model} and {over: stats}."""
    train = df[df["season"].isin(TRAIN_SEASONS)]
    test  = df[df["season"].isin(TEST_SEASONS)]

    models: dict[int, xgb.XGBRegressor] = {}
    stats:  dict[int, dict] = {}

    for lo, hi in PHASES:
        tr = train[train["over"].between(lo, hi)]

        tr_fit = tr[tr["season"].isin(FIT_SEASONS)]
        tr_val = tr[tr["season"].isin(VAL_SEASONS)]

        if len(tr_fit) < 20:
            print(f"  {label} overs {lo:2d}-{hi:2d}: skipped (only {len(tr_fit)} training rows)")
            continue

        X_fit = tr_fit[features].astype(float)
        y_fit = (tr_fit[TARGET] - tr_fit["runs_so_far"]).astype(float)

        model = xgb.XGBRegressor(**XGB_PARAMS)

        if len(tr_val) >= 5:
            X_val = tr_val[features].astype(float)
            y_val = (tr_val[TARGET] - tr_val["runs_so_far"]).astype(float)
            model.fit(X_fit, y_fit, eval_set=[(X_val, y_val)], verbose=False)
        else:
            model.set_params(early_stopping_rounds=None)
            model.fit(X_fit, y_fit)

        for over in range(lo, hi + 1):
            models[over] = model

            # TEST_SEASONS is untouched by fitting/early-stopping — pure reporting,
            # evaluated per individual over even though the model is phase-shared.
            te = test[test["over"] == over]
            if len(te) >= 5:
                X_te  = te[features].astype(float)
                y_te  = te[TARGET].astype(float)
                preds = to_final_score(model.predict(X_te), te["runs_so_far"])
                mae   = float(mean_absolute_error(y_te, preds))
                rmse  = float(np.sqrt(((y_te.values - preds) ** 2).mean()))
            else:
                mae, rmse = None, None

            stats[over] = {
                "mae":  round(mae, 2)  if mae  is not None else None,
                "rmse": round(rmse, 2) if rmse is not None else None,
                "train_n": len(tr),
                "test_n":  len(te),
                "phase": f"{lo}-{hi}",
            }

            mae_str = f"{mae:.2f}" if mae is not None else "—"
            print(f"  {label} over {over:2d} (phase {lo}-{hi}): MAE={mae_str}  test={len(te):,}")

    return models, stats


def linear_baseline_mae(df: pd.DataFrame, features: list[str]) -> float:
    """Test MAE of one plain linear regression per over, as a yardstick."""
    maes = []
    for _, rows in df.groupby("over"):
        tr = rows[rows["season"].isin(TRAIN_SEASONS)]
        te = rows[rows["season"].isin(TEST_SEASONS)]
        lin = LinearRegression().fit(tr[features], tr[TARGET])
        maes.append(mean_absolute_error(te[TARGET], lin.predict(te[features])))
    return round(float(np.mean(maes)), 2)


def main() -> None:
    print("Loading processed features …")
    df1 = pd.read_csv(OUT_DIR / "features_inn1.csv")
    df2 = pd.read_csv(OUT_DIR / "features_inn2.csv")
    print(f"  Inn1: {len(df1):,} rows | Inn2: {len(df2):,} rows")

    print("\nTraining Innings 1 …")
    models1, stats1 = train_per_over(df1, INN1_FEATURES, "Inn1")

    print("\nTraining Innings 2 …")
    models2, stats2 = train_per_over(df2, INN2_FEATURES, "Inn2")

    # Save model dicts
    with open(MODELS_DIR / "per_over_inn1.pkl", "wb") as f:
        pickle.dump(models1, f)
    with open(MODELS_DIR / "per_over_inn2.pkl", "wb") as f:
        pickle.dump(models2, f)

    # Average a metric across all overs for the summary
    def overall(stats: dict, metric: str) -> float:
        vals = [v[metric] for v in stats.values() if v[metric] is not None]
        return round(float(np.mean(vals)), 2) if vals else 0.0

    summary = {
        "inn1": {
            "mae":      overall(stats1, "mae"),
            "rmse":     overall(stats1, "rmse"),
            "linear_baseline_mae": linear_baseline_mae(df1, INN1_FEATURES),
            "per_over": stats1,
        },
        "inn2": {
            "mae":      overall(stats2, "mae"),
            "rmse":     overall(stats2, "rmse"),
            "linear_baseline_mae": linear_baseline_mae(df2, INN2_FEATURES),
            "per_over": stats2,
        },
    }
    (MODELS_DIR / "stats.json").write_text(json.dumps(summary, indent=2))

    print(f"\nOverall  Inn1 MAE={summary['inn1']['mae']}  Inn2 MAE={summary['inn2']['mae']}")
    print(f"Linear   Inn1 MAE={summary['inn1']['linear_baseline_mae']}  Inn2 MAE={summary['inn2']['linear_baseline_mae']}")
    print(f"Saved {2 * len(PHASES)} models → {MODELS_DIR}/")


if __name__ == "__main__":
    main()
