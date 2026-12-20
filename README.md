# IPL Score Predictor

A full-stack machine learning app that predicts the final score of an IPL innings, over by over, using historical ball-by-ball data from 2008–2025. Two XGBoost models (one per innings) generate predictions, SHAP explains the top drivers behind each one, and a local LLM (via Ollama) turns those drivers into plain-English commentary — all served through a FastAPI backend and a React dashboard.

![logo](LOGO.png)

## Features

- **Per-over score prediction** for both innings of every IPL match (2008–2025)
- **SHAP-based explanations** showing the top-3 features driving each prediction
- **Natural-language commentary** generated locally via Ollama from SHAP output
- **Live prediction endpoint** for scoring a custom match state on demand
- **Accuracy dashboards** — overall model accuracy and venue-level breakdowns
- React + TypeScript frontend with per-match, per-venue, and per-over accuracy views

## Architecture

```
IPL(3)/                  Raw data (ball-by-ball, matches, teams, finals)
backend/
  features.py            Builds per-over feature tables from raw data
  train.py                Trains XGBoost models (innings 1 and 2)
  predict.py              Generates predictions + SHAP top-3 explanations
  main.py                  FastAPI app serving predictions, meta, and live inference
data/processed/          Generated features, predictions, cached explanations
models/                  Trained model artifacts (.pkl) + stats.json
frontend/                React + Vite + Tailwind dashboard
```

**Data source:** `IPL(3)/` is the dataset in use — `all_ball_by_ball_data.csv` (~278K deliveries), `all_ipl_matches_data.csv`, `all_teams_data.csv`, plus player/alias/finals tables. `IPL(1)/` and `IPL(2).csv` are legacy/unused (truncated data).

## Requirements

- Python 3.14+ (see `requirements.txt`)
- Node.js (for the frontend)
- [Ollama](https://ollama.com) running locally, with the model in `.env` pulled (default: `qwen2.5:3b`)
- macOS: XGBoost's OpenMP runtime is resolved via `DYLD_LIBRARY_PATH` pointing at scikit-learn's bundled `.dylibs` (handled automatically by the Makefile)

## Setup

1. Install Python dependencies:
   ```bash
   pip install -r requirements.txt
   ```
2. Install frontend dependencies:
   ```bash
   cd frontend && npm install
   ```
3. Copy `.env.example` to `.env` and adjust if needed:
   ```bash
   cp .env.example .env
   ```
4. Pull the Ollama model used for explanations:
   ```bash
   ollama pull qwen2.5:3b
   ```

## Usage

### Run the full ML pipeline (features → train → predict)

```bash
make pipeline
```

Or step by step:

```bash
make features   # builds data/processed/features_inn1.csv and features_inn2.csv
make train       # trains the innings-1 and innings-2 XGBoost models into models/
make predict     # generates data/processed/predictions.csv with SHAP top-3 per over
```

### Run the servers

```bash
make backend     # FastAPI on http://localhost:8000
make frontend    # Vite dev server on http://localhost:5173
```

## API

| Endpoint | Method | Description |
|---|---|---|
| `/api/meta` | GET | App/model metadata |
| `/api/matches` | GET | List of matches |
| `/api/matches/{match_id}` | GET | Over-by-over prediction detail for a match |
| `/api/venues` | GET | List of venues |
| `/api/venues/{venue}/accuracy` | GET | Accuracy breakdown for a venue |
| `/api/accuracy/overview` | GET | Overall model accuracy summary |
| `/api/explain` | POST | SHAP + LLM explanation for a given over |
| `/api/predict/live` | POST | Predict final score for a custom live match state |
| `/api/explain/live` | POST | Explain a live prediction |

## Model Performance

Test set: 2023–2025 seasons.

| Innings | MAE | RMSE |
|---|---|---|
| 1st innings | 19.18 runs | 26.36 |
| 2nd innings | 13.58 runs | 19.75 |

Error decreases sharply as the innings progresses — from ~32 runs MAE at over 1 to ~3 runs by over 20, as expected with more match data available.

## Known Quirks

- XGBoost on macOS needs `DYLD_LIBRARY_PATH` pointed at scikit-learn's bundled `libomp` `.dylibs` (no Homebrew `libomp` installed) — handled by the `Makefile`.
- Frontend expects Node on `PATH`; the `Makefile`'s `frontend` target prepends a local Node install path — adjust if your Node lives elsewhere.
