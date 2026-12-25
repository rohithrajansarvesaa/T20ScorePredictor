"""FastAPI backend — serves IPL prediction data and Ollama-powered explanations."""
from __future__ import annotations

import json
import os
import pickle
import sys
from pathlib import Path

import numpy as np
import pandas as pd
import shap
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

sys.path.insert(0, str(Path(__file__).parent))
from features import FEATURE_LABELS, INN1_FEATURES, INN2_FEATURES, to_final_score

BASE       = Path(__file__).resolve().parent.parent
PROC       = BASE / "data" / "processed"
MODELS_DIR = BASE / "models"

from dotenv import load_dotenv
load_dotenv(BASE / ".env")

OLLAMA_MODEL = os.environ.get("OLLAMA_MODEL", "llama3.2")
OLLAMA_HOST  = os.environ.get("OLLAMA_HOST",  "http://localhost:11434")

app = FastAPI(title="IPL Score Predictor API", version="1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://localhost:3000", "http://127.0.0.1:5173"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# ── State ─────────────────────────────────────────────────────────────────────
_preds: pd.DataFrame = pd.DataFrame()
_stats: dict = {}
_exp_cache: dict[str, str] = {}
_models_inn1: dict = {}
_models_inn2: dict = {}
_explainers_inn1: dict = {}
_explainers_inn2: dict = {}
_venue_avgs: dict = {}
_over_defaults: dict = {}
_global_venue_avg: float = 160.0
_batting_strength: dict = {}
_bowling_economy: dict = {}
_global_batting_strength: float = 160.0
_global_bowling_economy: float = 8.0
_batter_sr: dict = {}
_bowler_econ_now: dict = {}
_global_sr: float = 130.0
_global_bowler_econ_now: float = 8.0


@app.on_event("startup")
def _startup() -> None:
    global _preds, _stats, _exp_cache, _global_venue_avg
    global _global_batting_strength, _global_bowling_economy
    global _global_sr, _global_bowler_econ_now

    preds_path = PROC / "predictions.csv"
    if preds_path.exists():
        _preds = pd.read_csv(preds_path, low_memory=False)
        print(f"[startup] loaded {len(_preds):,} predictions")
    else:
        print("[startup] WARNING: predictions.csv not found — run predict.py first")

    stats_path = MODELS_DIR / "stats.json"
    if stats_path.exists():
        _stats = json.loads(stats_path.read_text())

    cache_path = PROC / "explanations.json"
    if cache_path.exists():
        _exp_cache.update(json.loads(cache_path.read_text()))
        print(f"[startup] loaded {len(_exp_cache)} cached explanations")

    # Load per-over models for live predictions
    m1_path = MODELS_DIR / "per_over_inn1.pkl"
    m2_path = MODELS_DIR / "per_over_inn2.pkl"
    if m1_path.exists():
        with open(m1_path, "rb") as f:
            _models_inn1.update(pickle.load(f))
        for over, m in _models_inn1.items():
            _explainers_inn1[over] = shap.TreeExplainer(m)
        print(f"[startup] loaded {len(_models_inn1)} Inn1 per-over models + explainers")
    else:
        print("[startup] WARNING: per_over_inn1.pkl not found — run train.py first")
    if m2_path.exists():
        with open(m2_path, "rb") as f:
            _models_inn2.update(pickle.load(f))
        for over, m in _models_inn2.items():
            _explainers_inn2[over] = shap.TreeExplainer(m)
        print(f"[startup] loaded {len(_models_inn2)} Inn2 per-over models + explainers")

    # Precompute venue averages and per-over boundary/dot defaults from features CSV
    feats_path = PROC / "features_inn1.csv"
    if feats_path.exists():
        fdf = pd.read_csv(
            feats_path,
            usecols=[
                "venue", "venue_avg", "over", "boundary_pct", "dot_pct",
                "batting_team", "bowling_team",
                "batting_team_avg", "bowling_team_economy",
            ],
            low_memory=False,
        )
        _venue_avgs.update(fdf.groupby("venue")["venue_avg"].first().to_dict())
        _global_venue_avg = float(fdf["venue_avg"].mean())
        for over, grp in fdf.groupby("over"):
            _over_defaults[int(over)] = {
                "boundary_pct": float(grp["boundary_pct"].mean()),
                "dot_pct":      float(grp["dot_pct"].mean()),
            }
        _batting_strength.update(
            fdf.groupby("batting_team")["batting_team_avg"].first().to_dict()
        )
        _bowling_economy.update(
            fdf.groupby("bowling_team")["bowling_team_economy"].first().to_dict()
        )
        _global_batting_strength = float(fdf["batting_team_avg"].mean())
        _global_bowling_economy  = float(fdf["bowling_team_economy"].mean())
        print(f"[startup] loaded {len(_venue_avgs)} venue averages")
        print(f"[startup] loaded {len(_batting_strength)} team batting/bowling strengths")

    player_stats_path = PROC / "player_stats.json"
    if player_stats_path.exists():
        pstats = json.loads(player_stats_path.read_text())
        _batter_sr.update(pstats["batter_sr"])
        _bowler_econ_now.update(pstats["bowler_economy"])
        _global_sr              = float(pstats["global_sr"])
        _global_bowler_econ_now = float(pstats["global_bowler_econ"])
        print(f"[startup] loaded {len(_batter_sr)} batter / {len(_bowler_econ_now)} bowler strengths")


def _df() -> pd.DataFrame:
    if _preds.empty:
        raise HTTPException(503, detail="Predictions not loaded — run predict.py first")
    return _preds


# ── Meta ──────────────────────────────────────────────────────────────────────
@app.get("/api/meta")
def get_meta():
    df = _df()
    return {
        "seasons":            sorted(int(s) for s in df["season"].dropna().unique()),
        "teams":              sorted(set(df["batting_team"].dropna()) | set(df["bowling_team"].dropna())),
        "venues":             sorted(df["venue"].dropna().unique().tolist()),
        "total_matches":      int(df["match_id"].nunique()),
        "total_predictions":  len(df),
        "model_stats":        _stats,
        "ollama_model":       OLLAMA_MODEL,
    }


# ── Matches ───────────────────────────────────────────────────────────────────
@app.get("/api/matches")
def get_matches(
    season: int | None = None,
    team:   str | None = None,
    venue:  str | None = None,
):
    df  = _df()
    df1 = df[df["innings"] == 1]

    meta = (
        df1.sort_values("over")
        .drop_duplicates("match_id")
        [["match_id", "season", "batting_team", "bowling_team", "venue"]]
        .rename(columns={"batting_team": "team1", "bowling_team": "team2"})
        .copy()
    )

    if season is not None:
        meta = meta[meta["season"] == season]
    if team:
        meta = meta[(meta["team1"] == team) | (meta["team2"] == team)]
    if venue:
        meta = meta[meta["venue"].str.contains(venue, case=False, na=False)]

    return meta.sort_values(["season", "match_id"]).to_dict(orient="records")


@app.get("/api/matches/{match_id}")
def get_match(match_id: int):
    df  = _df()
    mdf = df[df["match_id"] == match_id]
    if mdf.empty:
        raise HTTPException(404, detail="Match not found")

    def _inn(inning: int) -> list:
        sub = mdf[mdf["innings"] == inning].sort_values("over")
        return json.loads(sub.to_json(orient="records"))

    inn1 = mdf[mdf["innings"] == 1]
    inn2 = mdf[mdf["innings"] == 2]
    team1 = inn1["batting_team"].iloc[0] if not inn1.empty else ""
    team2 = inn2["batting_team"].iloc[0] if not inn2.empty else ""
    row   = mdf.iloc[0]

    return {
        "match_id": match_id,
        "season":   int(row["season"]),
        "venue":    row["venue"],
        "team1":    team1,
        "team2":    team2,
        "innings1": _inn(1),
        "innings2": _inn(2),
    }


# ── Venues ────────────────────────────────────────────────────────────────────
@app.get("/api/venues")
def get_venues():
    df  = _df()
    df1 = df[df["innings"] == 1]

    out = []
    for venue, grp in df1.groupby("venue"):
        finals = grp.drop_duplicates("match_id")["actual_score"]
        out.append({
            "venue":       venue,
            "match_count": int(grp["match_id"].nunique()),
            "avg_score":   round(float(finals.mean()), 1),
            "mae":         round(float(grp["abs_error"].mean()), 2),
        })
    return sorted(out, key=lambda x: x["match_count"], reverse=True)


@app.get("/api/venues/{venue}/accuracy")
def get_venue_accuracy(venue: str):
    df  = _df()
    vdf = df[df["venue"].str.lower() == venue.lower()]
    if vdf.empty:
        vdf = df[df["venue"].str.lower().str.contains(venue.lower(), na=False)]
    if vdf.empty:
        raise HTTPException(404, detail="Venue not found")

    accuracy: dict = {}
    for inning in [1, 2]:
        idf    = vdf[vdf["innings"] == inning]
        by_ov  = idf.groupby("over")["abs_error"].mean().round(2).to_dict()
        accuracy[f"innings{inning}"] = {int(k): float(v) for k, v in by_ov.items()}

    return {
        "venue":       vdf["venue"].iloc[0],
        "match_count": int(vdf["match_id"].nunique()),
        "accuracy":    accuracy,
    }


# ── Overview accuracy ─────────────────────────────────────────────────────────
@app.get("/api/accuracy/overview")
def get_accuracy_overview():
    df = _df()

    bands = {
        "Powerplay": list(range(1, 7)),
        "Middle":    list(range(7, 16)),
        "Death":     list(range(16, 21)),
    }
    band_stats = []
    for band, overs in bands.items():
        bdf   = df[df["over"].isin(overs)]
        entry: dict = {"band": band, "overs": f"{min(overs)}–{max(overs)}"}
        for inn in [1, 2]:
            idf = bdf[bdf["innings"] == inn]
            entry[f"mae_inn{inn}"] = round(float(idf["abs_error"].mean()), 2) if not idf.empty else None
        band_stats.append(entry)

    by_over = (
        df.groupby(["over", "innings"])["abs_error"]
        .mean().round(2).reset_index()
        .to_dict(orient="records")
    )
    by_season = (
        df.groupby("season")["abs_error"]
        .mean().round(2).reset_index()
        .to_dict(orient="records")
    )

    return {
        "bands":       band_stats,
        "by_over":     by_over,
        "by_season":   by_season,
        "model_stats": _stats,
    }


# ── Explain via Ollama ────────────────────────────────────────────────────────
class ExplainRequest(BaseModel):
    match_id: int
    innings:  int
    over:     int


@app.post("/api/explain")
def explain(req: ExplainRequest):
    cache_key = f"{req.match_id}:{req.innings}:{req.over}"
    if cache_key in _exp_cache:
        return {"explanation": _exp_cache[cache_key], "cached": True}

    df   = _df()
    rows = df[
        (df["match_id"] == req.match_id) &
        (df["innings"]  == req.innings)  &
        (df["over"]     == req.over)
    ]
    if rows.empty:
        raise HTTPException(404, detail="Prediction not found")

    row      = rows.iloc[0]
    shap_top = json.loads(row["shap_top3"])
    shap_txt = "\n".join(
        f"  • {s['feature']}: {s['impact']:+.1f} runs"
        for s in shap_top
    )

    inn_ctx = ""
    if req.innings == 2:
        tgt = row.get("target")
        if tgt and pd.notna(tgt):
            inn_ctx = (
                f"Chasing {int(tgt)}, need {int(row['runs_needed'])} "
                f"from {int(row['balls_remaining'])} balls. "
            )

    prompt = (
        f"IPL T20 cricket. Over {req.over}/20, score {int(row['runs_so_far'])}/{int(row['wickets_fallen'])} wkts, "
        f"run rate {float(row['crr']):.1f}. {inn_ctx}"
        f"Venue average: {float(row['venue_avg']):.0f} runs. "
        f"Model predicted final score of {int(row['predicted_score'])} "
        f"(actual was {int(row['actual_score'])}).\n\n"
        f"Key factors (effect on runs still to come):\n{shap_txt}\n\n"
        f"Write ONE plain-English sentence (20–30 words) explaining why "
        f"{int(row['predicted_score'])} was predicted. Be specific to the numbers. "
        f"No preamble, no quotation marks."
    )

    try:
        import ollama as ol
        client = ol.Client(host=OLLAMA_HOST)
        resp   = client.chat(
            model=OLLAMA_MODEL,
            messages=[{"role": "user", "content": prompt}],
            options={"temperature": 0.3, "num_predict": 80},
        )
        explanation = resp["message"]["content"].strip()
    except Exception as exc:
        explanation = (
            f"[Ollama unavailable: {exc}] "
            f"Predicted {int(row['predicted_score'])} vs actual {int(row['actual_score'])}."
        )

    _exp_cache[cache_key] = explanation
    try:
        (PROC / "explanations.json").write_text(json.dumps(_exp_cache, indent=2))
    except Exception:
        pass

    return {"explanation": explanation, "cached": False}


# ── Live Prediction ───────────────────────────────────────────────────────────
class LivePredictRequest(BaseModel):
    innings:        int
    over:           int
    venue:          str
    runs_so_far:    int
    wickets_fallen: int
    last5_runs:     int
    toss_batting:   int
    # Inn2 only
    target:         int | None = None
    # Advanced — defaults to historical per-over/team averages if omitted
    boundary_pct:   float | None = None
    dot_pct:        float | None = None
    batting_team:   str | None = None
    bowling_team:   str | None = None
    striker:        str | None = None
    non_striker:    str | None = None
    current_bowler: str | None = None


def _top3_shap(shap_row: np.ndarray, feat_names: list[str]) -> list[dict]:
    pairs = sorted(zip(shap_row.tolist(), feat_names), key=lambda x: abs(x[0]), reverse=True)[:3]
    return [{"feature": FEATURE_LABELS.get(f, f), "impact": round(v, 2)} for v, f in pairs]


@app.post("/api/predict/live")
def predict_live(req: LivePredictRequest):
    models     = _models_inn1     if req.innings == 1 else _models_inn2
    explainers = _explainers_inn1 if req.innings == 1 else _explainers_inn2
    features   = INN1_FEATURES    if req.innings == 1 else INN2_FEATURES

    if not models:
        raise HTTPException(503, detail="Models not loaded — run train.py first")
    if req.innings == 2 and req.target is None:
        raise HTTPException(400, detail="target is required for innings 2")

    model_over = req.over if req.over in models else min(models, key=lambda k: abs(k - req.over))
    model      = models[model_over]
    explainer  = explainers[model_over]

    venue_avg = float(_venue_avgs.get(req.venue, _global_venue_avg))
    defaults  = _over_defaults.get(req.over, {"boundary_pct": 0.25, "dot_pct": 0.30})
    crr       = req.runs_so_far / req.over if req.over > 0 else 0.0
    bat_avg   = _batting_strength.get(req.batting_team, _global_batting_strength)
    bowl_econ = _bowling_economy.get(req.bowling_team, _global_bowling_economy)
    sr1       = _batter_sr.get(req.striker, _global_sr) if req.striker else _global_sr
    sr2       = _batter_sr.get(req.non_striker, _global_sr) if req.non_striker else _global_sr
    batters_sr = (sr1 + sr2) / 2.0
    bowler_econ_now = (
        _bowler_econ_now.get(req.current_bowler, _global_bowler_econ_now)
        if req.current_bowler else _global_bowler_econ_now
    )

    row: dict = {
        "over":                   req.over,
        "runs_so_far":            req.runs_so_far,
        "wickets_fallen":         req.wickets_fallen,
        "crr":                    round(crr, 4),
        "last5_runs":             req.last5_runs,
        "venue_avg":              round(venue_avg, 2),
        "toss_batting":           req.toss_batting,
        "boundary_pct":           req.boundary_pct if req.boundary_pct is not None else defaults["boundary_pct"],
        "dot_pct":                req.dot_pct      if req.dot_pct      is not None else defaults["dot_pct"],
        "batting_team_avg":       round(bat_avg, 2),
        "bowling_team_economy":   round(bowl_econ, 3),
        "batters_sr":             round(batters_sr, 2),
        "bowler_economy_now":     round(bowler_econ_now, 3),
    }

    if req.innings == 2:
        balls_rem   = (20 - req.over) * 6
        runs_needed = max(0, req.target - req.runs_so_far)
        row.update({
            "target":          req.target,
            "runs_needed":     runs_needed,
            "balls_remaining": balls_rem,
            "req_rate":        round(runs_needed / (balls_rem / 6), 4) if balls_rem > 0 else 0.0,
        })

    X    = pd.DataFrame([row])[features].astype(float)
    final = to_final_score(model.predict(X.values), req.runs_so_far)[0]
    pred  = int(np.clip(np.round(final), 0, 450))

    sv        = explainer.shap_values(X)
    shap_row  = sv[0] if hasattr(sv, "__len__") else sv
    shap_top3 = _top3_shap(np.array(shap_row), features)

    return {
        "predicted_score": pred,
        "shap_top3":       shap_top3,
        "crr":             round(crr, 2),
        "venue_avg":       round(venue_avg, 1),
        "model_over":      model_over,
    }


class LiveExplainRequest(BaseModel):
    innings:         int
    over:            int
    runs_so_far:     int
    wickets_fallen:  int
    crr:             float
    predicted_score: int
    venue_avg:       float
    shap_top3:       list[dict]
    target:          int | None = None
    runs_needed:     int | None = None
    balls_remaining: int | None = None


@app.post("/api/explain/live")
def explain_live(req: LiveExplainRequest):
    shap_txt = "\n".join(
        f"  • {s['feature']}: {s['impact']:+.1f} runs"
        for s in req.shap_top3
    )
    inn_ctx = ""
    if req.innings == 2 and req.target:
        inn_ctx = (
            f"Chasing {req.target}, need {req.runs_needed} "
            f"from {req.balls_remaining} balls. "
        )

    prompt = (
        f"IPL T20 cricket. Over {req.over}/20, score {req.runs_so_far}/{req.wickets_fallen} wkts, "
        f"run rate {req.crr:.1f}. {inn_ctx}"
        f"Venue average: {req.venue_avg:.0f} runs. "
        f"Model predicts final score of {req.predicted_score}.\n\n"
        f"Key factors (effect on runs still to come):\n{shap_txt}\n\n"
        f"Write ONE plain-English sentence (20–30 words) explaining why "
        f"{req.predicted_score} was predicted. Be specific to the numbers. "
        f"No preamble, no quotation marks."
    )

    try:
        import ollama as ol
        client  = ol.Client(host=OLLAMA_HOST)
        resp    = client.chat(
            model=OLLAMA_MODEL,
            messages=[{"role": "user", "content": prompt}],
            options={"temperature": 0.3, "num_predict": 80},
        )
        explanation = resp["message"]["content"].strip()
    except Exception as exc:
        explanation = f"[Ollama unavailable: {exc}]"

    return {"explanation": explanation}
