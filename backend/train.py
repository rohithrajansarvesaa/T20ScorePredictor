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

# Slightly shallower trees per-over model (each has ~1/20th the rows)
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


def train_per_over(
    df: pd.DataFrame,
    features: list[str],
    label: str,
) -> tuple[dict, dict]:
    """Train one model per over. Returns {over: model} and {over: stats}."""
    train = df[df["season"].isin(TRAIN_SEASONS)]
    test  = df[df["season"].isin(TEST_SEASONS)]

    models: dict[int, xgb.XGBRegressor] = {}
    stats:  dict[int, dict] = {}

    for over in range(1, 21):
        tr = train[train["over"] == over]
        te = test[test["over"] == over]

        if len(tr) < 20:
            print(f"  {label} over {over:2d}: skipped (only {len(tr)} training rows)")
            continue

        X_tr = tr[features].astype(float)
        y_tr = tr[TARGET].astype(float)

        model = xgb.XGBRegressor(**XGB_PARAMS)

        if len(te) >= 5:
            X_te = te[features].astype(float)
            y_te = te[TARGET].astype(float)
            model.fit(X_tr, y_tr, eval_set=[(X_te, y_te)], verbose=False)
            preds = model.predict(X_te)
            mae   = float(mean_absolute_error(y_te, preds))
            rmse  = float(np.sqrt(((y_te.values - preds) ** 2).mean()))
        else:
            model.fit(X_tr, y_tr)
            mae, rmse = None, None

        models[over] = model
        stats[over]  = {
            "mae":  round(mae, 2)  if mae  is not None else None,
            "rmse": round(rmse, 2) if rmse is not None else None,
            "train_n": len(tr),
            "test_n":  len(te),
        }

        mae_str = f"{mae:.2f}" if mae is not None else "—"
        print(f"  {label} over {over:2d}: MAE={mae_str}  train={len(tr):,}  test={len(te):,}")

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
