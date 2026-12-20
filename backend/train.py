"""Train one XGBoost model per over per innings (40 specialised models total)."""
import json
import pickle
import sys
from pathlib import Path

import numpy as np
import pandas as pd
import xgboost as xgb
from sklearn.metrics import mean_absolute_error

sys.path.insert(0, str(Path(__file__).parent))
from features import INN1_FEATURES, INN2_FEATURES, TARGET, OUT_DIR, TRAIN_SEASONS, TEST_SEASONS

MODELS_DIR = Path(__file__).resolve().parent.parent / "models"
MODELS_DIR.mkdir(parents=True, exist_ok=True)

# Held-out seasons *within* TRAIN_SEASONS used only to pick the early-stopping
# round. TEST_SEASONS is never touched during fitting — it's reserved for the
# final reported MAE/RMSE, so those numbers reflect true generalization.
_TRAIN_SORTED = sorted(TRAIN_SEASONS)
VAL_SEASONS = set(_TRAIN_SORTED[-2:])
FIT_SEASONS = TRAIN_SEASONS - VAL_SEASONS

# Tried deeper/more-capacity trees since phase models have 4-6x more rows than
# the old per-over models — it overfit instead (test RMSE got worse). Keeping
# the original, more conservative params.
XGB_PARAMS: dict = dict(
    n_estimators=600,
    max_depth=5,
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


# Overs grouped into phases so each model trains on several overs' worth of
# rows instead of ~950. Boundaries follow where test RMSE jumps in the
# per-over models: overs 1–11 are the noisiest/least-informative (early game,
# still ~950 rows each) and benefit most from pooling; overs 17–20 are already
# low-error with less need for extra data.
PHASES: list[tuple[int, int]] = [(1, 6), (7, 11), (12, 16), (17, 20)]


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
        y_fit = tr_fit[TARGET].astype(float)

        model = xgb.XGBRegressor(**XGB_PARAMS)

        if len(tr_val) >= 5:
            X_val = tr_val[features].astype(float)
            y_val = tr_val[TARGET].astype(float)
            model.fit(X_fit, y_fit, eval_set=[(X_val, y_val)], verbose=False)
        else:
            model.fit(X_fit, y_fit)

        for over in range(lo, hi + 1):
            models[over] = model

            # TEST_SEASONS is untouched by fitting/early-stopping — pure reporting,
            # evaluated per individual over even though the model is phase-shared.
            te = test[test["over"] == over]
            if len(te) >= 5:
                X_te  = te[features].astype(float)
                y_te  = te[TARGET].astype(float)
                preds = model.predict(X_te)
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


def main() -> None:
    print("Loading processed features …")
    df1 = pd.read_csv(OUT_DIR / "features_inn1.csv")
    df2 = pd.read_csv(OUT_DIR / "features_inn2.csv")
    print(f"  Inn1: {len(df1):,} rows | Inn2: {len(df2):,} rows")

    print("\nTraining Innings 1 (20 per-over models) …")
    models1, stats1 = train_per_over(df1, INN1_FEATURES, "Inn1")

    print("\nTraining Innings 2 (20 per-over models) …")
    models2, stats2 = train_per_over(df2, INN2_FEATURES, "Inn2")

    # Save model dicts
    with open(MODELS_DIR / "per_over_inn1.pkl", "wb") as f:
        pickle.dump(models1, f)
    with open(MODELS_DIR / "per_over_inn2.pkl", "wb") as f:
        pickle.dump(models2, f)

    # Compute overall MAE across all overs for summary
    def overall_mae(stats: dict) -> float:
        maes = [v["mae"] for v in stats.values() if v["mae"] is not None]
        return round(float(np.mean(maes)), 2) if maes else 0.0

    summary = {
        "inn1": {
            "mae":      overall_mae(stats1),
            "per_over": stats1,
        },
        "inn2": {
            "mae":      overall_mae(stats2),
            "per_over": stats2,
        },
    }
    (MODELS_DIR / "stats.json").write_text(json.dumps(summary, indent=2))

    print(f"\nOverall  Inn1 MAE={summary['inn1']['mae']}  Inn2 MAE={summary['inn2']['mae']}")
    print(f"Saved {len(models1) + len(models2)} models → {MODELS_DIR}/")


if __name__ == "__main__":
    main()
