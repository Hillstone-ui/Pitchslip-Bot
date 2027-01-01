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
export interface RemoteStateJson {
  active_slips: {
    safe: {
      date: string;
      status: SlipStatus;
      combined_odds: number;
      legs: Array<{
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
        lineup_status?: LineupStatus;
        home_form?: FormResult[];
        away_form?: FormResult[];
      }>;
    } | null;
    daily2: {
      date: string;
      status: SlipStatus;
      combined_odds: number;
      legs: Array<{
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
        lineup_status?: LineupStatus;
        home_form?: FormResult[];
        away_form?: FormResult[];
      }>;
    } | null;
  };
  history: Array<{
    id?: string;
    date: string;
    lane: SlipLane;
    match: string;
    league?: string;
    market: string;
    odds: number;
    score?: string;
    result: 'Won' | 'Lost' | 'Void';
    reason?: string;
    notes?: string;
  }>;
  stats: {
    safe: {
      hit_rate_pct: number;
      won: number;
      lost: number;
      void: number;
      avg_odds_landed?: number;
      current_streak: number;
      best_streak: number;
      standby_days?: number;
    };
    daily2: {
      hit_rate_pct: number;
      won: number;
      lost: number;
      void: number;
      avg_odds_landed?: number;
      current_streak: number;
      best_streak: number;
      standby_days?: number;
    };
  };
  last_scan_utc: string;
  api_calls_today: number;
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
  calendarDays: Record<string, CalendarSummary>;
  history: HistoryItem[];
}
