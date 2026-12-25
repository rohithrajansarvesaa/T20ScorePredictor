"""Generate final-score predictions + SHAP values (impacts are on runs still to come)."""
import json
import pickle
import sys
from pathlib import Path

import numpy as np
import pandas as pd
import shap

sys.path.insert(0, str(Path(__file__).parent))
from features import INN1_FEATURES, INN2_FEATURES, TARGET, OUT_DIR, FEATURE_LABELS, to_final_score

MODELS_DIR = Path(__file__).resolve().parent.parent / "models"


def _load_models() -> tuple[dict, dict]:
    with open(MODELS_DIR / "per_over_inn1.pkl", "rb") as f:
        m1: dict = pickle.load(f)
    with open(MODELS_DIR / "per_over_inn2.pkl", "rb") as f:
        m2: dict = pickle.load(f)
    return m1, m2


def _top3_shap(shap_row: np.ndarray, feat_names: list[str]) -> str:
    pairs = sorted(
        zip(shap_row.tolist(), feat_names),
        key=lambda x: abs(x[0]),
        reverse=True,
    )[:3]
    return json.dumps([
        {"feature": FEATURE_LABELS.get(f, f), "impact": round(v, 2)}
        for v, f in pairs
    ])


def generate(
    df: pd.DataFrame,
    models: dict[int, object],
    features: list[str],
) -> pd.DataFrame:
    """Apply the right per-over model to each row group."""
    result_parts: list[pd.DataFrame] = []

    for over, over_df in df.groupby("over"):
        if over not in models:
            # Fallback: use nearest available over model
            available = sorted(models.keys())
            nearest   = min(available, key=lambda k: abs(k - over))
            model     = models[nearest]
        else:
            model = models[over]

        X = over_df[features].astype(float)

        preds = to_final_score(model.predict(X.values), over_df["runs_so_far"])

        explainer = shap.TreeExplainer(model)
        sv = explainer.shap_values(X)

        sub = over_df.copy()
        sub["predicted_score"] = np.clip(np.round(preds), 0, 450).astype(int)
        sub["actual_score"]    = sub[TARGET].astype(int)
        sub["error"]           = sub["predicted_score"] - sub["actual_score"]
        sub["abs_error"]       = sub["error"].abs()
        sub["shap_top3"]       = [_top3_shap(sv[i], features) for i in range(len(over_df))]

        result_parts.append(sub)

    return pd.concat(result_parts, ignore_index=True)


def main() -> None:
    print("Loading per-over models …")
    m1, m2 = _load_models()
    print(f"  Inn1: {len(m1)} over-models | Inn2: {len(m2)} over-models")

    print("Loading feature CSVs …")
    df1 = pd.read_csv(OUT_DIR / "features_inn1.csv")
    df2 = pd.read_csv(OUT_DIR / "features_inn2.csv")

    print(f"\nGenerating innings 1 predictions ({len(df1):,} over-states) …")
    p1 = generate(df1, m1, INN1_FEATURES)

    print(f"\nGenerating innings 2 predictions ({len(df2):,} over-states) …")
    p2 = generate(df2, m2, INN2_FEATURES)

    combined = pd.concat([p1, p2], ignore_index=True)
    out_path = OUT_DIR / "predictions.csv"
    combined.to_csv(out_path, index=False)
    print(f"\nSaved {len(combined):,} predictions → {out_path}")

    # Quick accuracy summary
    for inn, part in [(1, p1), (2, p2)]:
        mae = part["abs_error"].mean()
        print(f"  Inn{inn} overall MAE: {mae:.2f} runs")


if __name__ == "__main__":
    main()
