export interface Match {
  match_id: number
  season: number
  team1: string
  team2: string
  venue: string
}

export interface InningsOver {
  match_id: number
  season: number
  innings: number
  over: number
  batting_team: string
  bowling_team: string
  venue: string
  runs_so_far: number
  wickets_fallen: number
  crr: number
  last5_runs: number
  venue_avg: number
  toss_batting: number
  predicted_score: number
  actual_score: number
  error: number
  abs_error: number
  shap_top3: string
  // Inn2 only
  target?: number
  runs_needed?: number
  balls_remaining?: number
  req_rate?: number
}

export interface MatchDetail {
  match_id: number
  season: number
  venue: string
  team1: string
  team2: string
  innings1: InningsOver[]
  innings2: InningsOver[]
}

export interface VenueSummary {
  venue: string
  match_count: number
  avg_score: number
  mae: number
}

export interface VenueAccuracy {
  venue: string
  match_count: number
  accuracy: {
    innings1: Record<number, number>
    innings2: Record<number, number>
  }
}

export interface OverBand {
  band: string
  overs: string
  mae_inn1: number | null
  mae_inn2: number | null
}

export interface AccuracyOverview {
  bands: OverBand[]
  by_over: { over: number; innings: number; abs_error: number }[]
  by_season: { season: number; abs_error: number }[]
  model_stats: {
    inn1?: { mae: number; rmse: number }
    inn2?: { mae: number; rmse: number }
  }
}

export interface Meta {
  seasons: number[]
  teams: string[]
  venues: string[]
  total_matches: number
  total_predictions: number
  model_stats: {
    inn1?: { mae: number; rmse: number }
    inn2?: { mae: number; rmse: number }
  }
  ollama_model: string
}

export interface ShapFactor {
  feature: string
  impact: number
}

export interface LivePredictResponse {
  predicted_score: number
  shap_top3: ShapFactor[]
  crr: number
  venue_avg: number
  model_over: number
}
