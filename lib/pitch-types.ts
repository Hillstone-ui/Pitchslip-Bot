export type DateFilter = 'Today' | 'Tomorrow' | 'Upcoming';

export type SlipLane = 'safe' | 'daily2';

export type FormResult = 'W' | 'D' | 'L';

export type LineupStatus = 'Confirmed XI' | 'Expected' | 'Unconfirmed';

export type SlipStatus = 'Pending' | 'Won' | 'Lost' | 'Void' | 'Standby';

export type MarketCategory =
  | 'Double Chance'
  | 'Over 1.5 Goals'
  | 'BTTS'
  | 'Match Winner';

export interface SlipLeg {
  id: string;
  dateBucket: DateFilter;
  league: string;
  homeTeam: string;
  awayTeam: string;
  homeRank?: string;
  awayRank?: string;
  kickoffUtc: string;
  market: string;
  pick: string;
  odds: number;
  reason: string;
  keyRisk: string;
  goalsForHome: number;
  goalsAgainstHome: number;
  goalsForAway: number;
  goalsAgainstAway: number;
  homeForm: FormResult[];
  awayForm: FormResult[];
  h2hNote: string;
  restNote: string;
  fatigueFlag?: boolean;
  lineupStatus: LineupStatus;
  confidencePct: number;
  edgePct?: number;
  bookmakersCount?: number;
  aiVerdict?: 'APPROVE' | 'CAUTION' | 'REJECT';
  aiNote?: string;
  matchStatus?: string;
  elapsed?: number | null;
  liveScore?: string | null;
  liveOutcome?: 'pending' | 'winning' | 'losing' | 'won' | 'lost' | 'void';
  isCustom?: boolean;
}

export interface LaneStats {
  hitRatePct: number;
  won: number;
  lost: number;
  voided: number;
  avgOddsLanded: number;
  currentStreak: number;
  bestStreak: number;
  last10: Array<'W' | 'L'>;
  standbyDays: number;
  unitsStaked?: number;
  profitUnits?: number;
  roiPct?: number;
}

export interface WeeklyRolloutSummary {
  weekKey: string;
  safePlaced: number;
  safeTarget: number;
  safeCarryoverOpen: number;
  daily2Placed: number;
  daily2Target: number;
  daily2CarryoverOpen: number;
  bonusSlipsToday: number;
}

export interface ExtraSlipSummary {
  id: string;
  date: string;
  lane: SlipLane;
  status: SlipStatus;
  combinedOdds: number;
  avgConfidencePct?: number;
  avgEdgePct?: number;
  aiVerdict?: 'APPROVE' | 'CAUTION' | 'REJECT';
  aiNote?: string;
  legs: SlipLeg[];
}

export interface UnqualifiedSlipSummary {
  id: string;
  date: string;
  lane: SlipLane;
  status: SlipStatus;
  combinedOdds: number;
  avgConfidencePct?: number;
  avgEdgePct?: number;
  failedRules: string[];
  aiVerdict?: 'APPROVE' | 'CAUTION' | 'REJECT';
  aiNote?: string;
  legs: SlipLeg[];
}

export interface UnqualifiedHistoryItem {
  id: string;
  dateIso: string;
  lane: SlipLane;
  matchOrSlip: string;
  league: string;
  market: string;
  odds: number;
  score: string;
  result: 'Won' | 'Lost' | 'Void';
  profitUnits: number;
  failedRules: string[];
}

export type ScannedMatchStatus =
  | 'qualified_safe'
  | 'qualified_daily2'
  | 'fallback_safe'
  | 'fallback_daily2'
  | 'too_close'
  | 'filtered_out'
  | 'no_odds';

export interface ScannedMatchItem {
  fixture_id: number;
  league: string;
  match: string;
  kickoff_utc: string;
  kickoff_eat: string;
  status: ScannedMatchStatus;
  choice?: string;
  odds?: number;
  note: string;
}

export interface HistoryItem {
  id: string;
  dateIso: string;
  lane: SlipLane;
  matchOrSlip: string;
  league: string;
  market: string;
  marketCategory: MarketCategory;
  odds: number;
  score: string;
  result: 'Won' | 'Lost' | 'Void';
  profitUnits?: number;
  isBonus?: boolean;
  reason: string; // Original 1-line pick reason
  outcomeNote: string; // Short "Why it won / missed" note
}

export interface CalendarLaneDetail {
  status: 'Won' | 'Lost' | 'Pending' | 'Void';
  matchOrSlip: string;
  league: string;
  market: string;
  odds: number;
  score?: string;
  reason: string;
  outcomeNote?: string;
}

export interface CalendarSummary {
  dateIso: string;
  safe: CalendarLaneDetail | null;
  daily2: CalendarLaneDetail | null;
}

/** Raw GitHub `data/state.json` schema */
export interface RemoteLegJson {
  id?: string;
  league: string;
  match: string;
  home_rank?: string;
  away_rank?: string;
  kickoff_utc: string;
  market: string;
  pick?: string;
  odds: number;
  reason: string;
  key_risk?: string;
  h2h_note?: string;
  lineup_status?: LineupStatus;
  home_form?: FormResult[];
  away_form?: FormResult[];
  goals_for_home?: number;
  goals_against_home?: number;
  goals_for_away?: number;
  goals_against_away?: number;
  confidence_pct?: number;
  edge_pct?: number;
  bookmakers_count?: number;
  match_status?: string;
  elapsed?: number | null;
  live_score?: string | null;
  live_outcome?: 'pending' | 'winning' | 'losing' | 'won' | 'lost' | 'void';
}

export interface RemoteSlipJson {
  id?: string;
  date: string;
  lane?: SlipLane;
  is_bonus?: boolean;
  qualified?: boolean;
  failed_rules?: string[];
  status: SlipStatus;
  combined_odds: number;
  avg_confidence_pct?: number;
  avg_edge_pct?: number;
  ai_verdict?: 'APPROVE' | 'CAUTION' | 'REJECT';
  ai_note?: string;
  legs: RemoteLegJson[];
}

export interface RemoteLaneStatsJson {
  hit_rate_pct: number;
  won: number;
  lost: number;
  void: number;
  avg_odds_landed?: number;
  current_streak: number;
  best_streak: number;
  standby_days?: number;
  units_staked?: number;
  profit_units?: number;
  roi_pct?: number;
}

export interface RemoteStateJson {
  active_slips: {
    safe: RemoteSlipJson | null;
    daily2: RemoteSlipJson | null;
  };
  extra_slips?: RemoteSlipJson[];
  unqualified_slips?: {
    safe: RemoteSlipJson | null;
    daily2: RemoteSlipJson | null;
  };
  history: Array<{
    id?: string;
    date: string;
    lane: SlipLane;
    is_bonus?: boolean;
    match: string;
    league?: string;
    market: string;
    market_category?: string;
    odds: number;
    score?: string;
    result: 'Won' | 'Lost' | 'Void';
    profit_units?: number;
    reason?: string;
    notes?: string;
  }>;
  unqualified_history?: Array<{
    id?: string;
    date: string;
    lane: SlipLane;
    match: string;
    league?: string;
    market: string;
    odds: number;
    score?: string;
    result: 'Won' | 'Lost' | 'Void';
    profit_units?: number;
    failed_rules?: string[];
  }>;
  stats: {
    safe: RemoteLaneStatsJson;
    daily2: RemoteLaneStatsJson;
  };
  unqualified_stats?: {
    safe: RemoteLaneStatsJson;
    daily2: RemoteLaneStatsJson;
  };
  weekly_rollout?: {
    week_key: string;
    safe_placed: number;
    safe_target: number;
    safe_carryover_open: number;
    daily2_placed: number;
    daily2_target: number;
    daily2_carryover_open: number;
    bonus_slips_today: number;
  } | null;
  last_scan_utc: string;
  api_calls_today: number;
  scanned_matches?: ScannedMatchItem[];
}

export interface PitchChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
}

export interface PitchToast {
  id: string;
  type: 'success' | 'info' | 'warning' | 'error';
  title: string;
  description?: string;
}

export interface PitchSlipState {
  version: number;
  dataSourceUrl: string;
  dataMode: 'preview' | 'live';
  timezoneOverride: string;
  lastScanUtc: string;
  apiCallsToday: number;
  fixtures: SlipLeg[];
  slipsByBucket: Record<
    DateFilter,
    {
      safeIds: string[];
      safeStatus: SlipStatus;
      daily2Ids: string[];
      daily2Status: SlipStatus;
    }
  >;
  remoteStatsOverride: { safe: LaneStats; daily2: LaneStats } | null;
  weeklyRollout?: WeeklyRolloutSummary | null;
  extraSlips?: ExtraSlipSummary[];
  unqualifiedSlips?: {
    safe: UnqualifiedSlipSummary | null;
    daily2: UnqualifiedSlipSummary | null;
  } | null;
  unqualifiedHistory?: UnqualifiedHistoryItem[];
  unqualifiedStats?: { safe: LaneStats; daily2: LaneStats } | null;
  scannedMatches?: ScannedMatchItem[];
  calendarDays: Record<string, CalendarSummary>;
  history: HistoryItem[];
}
