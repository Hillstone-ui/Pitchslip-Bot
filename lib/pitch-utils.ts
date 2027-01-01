import type {
  CalendarLaneDetail,
  CalendarSummary,
  DateFilter,
  ExtraSlipSummary,
  FormResult,
  HistoryItem,
  LaneStats,
  MarketCategory,
  PitchSlipState,
  RemoteLegJson,
  RemoteSlipJson,
  RemoteStateJson,
  ScannedMatchItem,
  SlipLane,
  SlipLeg,
  SlipStatus,
  UnqualifiedHistoryItem,
  UnqualifiedSlipSummary,
} from './pitch-types';

export function todayIsoDate(): string {
  const d = new Date();
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(
    d.getUTCDate()
  ).padStart(2, '0')}`;
}

export function offsetIsoDate(dayOffset: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + dayOffset);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(
    d.getUTCDate()
  ).padStart(2, '0')}`;
}

export function dateForBucket(bucket: DateFilter): string {
  if (bucket === 'Today') return todayIsoDate();
  if (bucket === 'Tomorrow') return offsetIsoDate(1);
  return offsetIsoDate(2);
}

export function bucketForIsoDate(iso: string): DateFilter | null {
  if (iso === todayIsoDate()) return 'Today';
  if (iso === offsetIsoDate(1)) return 'Tomorrow';
  if (iso === offsetIsoDate(2)) return 'Upcoming';
  return null;
}

export function makeKickoffUtc(
  dayOffset: number,
  utcHour: number,
  utcMinute: number
): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + dayOffset);
  d.setUTCHours(utcHour, utcMinute, 0, 0);
  return d.toISOString();
}

export function formatLocalKickoff(
  utcIso: string,
  timezoneOverride?: string
): string {
  const parsed = new Date(utcIso);
  if (Number.isNaN(parsed.getTime())) return utcIso;
  try {
    return new Intl.DateTimeFormat('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
      ...(timezoneOverride ? { timeZone: timezoneOverride } : {}),
    }).format(parsed);
  } catch {
    return new Intl.DateTimeFormat('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
      timeZone: 'UTC',
    }).format(parsed);
  }
}

const SHORT_WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const LONG_WEEKDAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];
const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];
const LONG_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export function formatShortDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return `${SHORT_WEEKDAYS[dt.getUTCDay()]}, ${dt.getUTCDate()} ${SHORT_MONTHS[dt.getUTCMonth()]}`;
}

export function formatLongDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return `${LONG_WEEKDAYS[dt.getUTCDay()]}, ${dt.getUTCDate()} ${SHORT_MONTHS[dt.getUTCMonth()]}`;
}

export function formatMonthYear(year: number, monthIndex: number): string {
  return `${LONG_MONTHS[monthIndex] ?? ''} ${year}`;
}

export function isoWeekdayIndexMonFirst(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return 0;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (dt.getUTCDay() + 6) % 7;
}

export function formatOddsBadge(odds: number): string {
  if (!Number.isFinite(odds) || odds <= 0) return '1.00';
  return odds.toFixed(2);
}

export function formatReadableChoice(leg: { pick?: string; market?: string }): string {
  const rawPick = String(leg.pick || '').trim();
  const rawMarket = String(leg.market || '').trim();
  const p = rawPick.toUpperCase();
  const m = rawMarket.toLowerCase();

  if (p === 'O1.5' || m.includes('over 1.5')) return 'Over 1.5 Goals';
  if (p === 'U1.5' || m.includes('under 1.5')) return 'Under 1.5 Goals';
  if (p === 'O2.5' || m.includes('over 2.5')) return 'Over 2.5 Goals';
  if (p === 'U2.5' || m.includes('under 2.5')) return 'Under 2.5 Goals';
  if (p === '1X' || m.includes('1x') || m.includes('home/draw')) return 'Double Chance 1X';
  if (p === 'X2' || m.includes('x2') || m.includes('draw/away')) return 'Double Chance X2';
  if (p === '12' || m.includes('home/away')) return 'Double Chance 12';
  if (p === 'BTTS' || p === 'BTTS YES' || (m.includes('btts') && m.includes('yes'))) {
    return 'BTTS Yes';
  }
  if (p === 'BTTS NO' || (m.includes('btts') && m.includes('no'))) return 'BTTS No';
  if (p === 'HOME' || p === '1' || m.includes('home win')) return 'Home Win';
  if (p === 'AWAY' || p === '2' || m.includes('away win')) return 'Away Win';
  if (p === 'DRAW' || p === 'X' || m === 'draw') return 'Draw';
  return rawMarket || rawPick || '—';
}

export function computeCombinedOdds(legs: SlipLeg[]): number {
  if (legs.length === 0) return 1;
  return legs.reduce((acc, leg) => acc * (leg.odds || 1), 1);
}

export function formToString(form: FormResult[]): string {
  return form.join('-');
}

export function getStatusPillClass(status: SlipStatus): string {
  switch (status) {
    case 'Won':
      return 'bg-[#DCFCE7] text-[#15803D]';
    case 'Lost':
      return 'bg-[#FEE2E2] text-[#B91C1C]';
    case 'Pending':
      return 'bg-[#FEF3C7] text-[#B45309]';
    default:
      return 'bg-[#F1F5F9] text-[#475569]';
  }
}

export function getDualDotColorClass(
  lane: SlipLane,
  status: SlipStatus | null | undefined
): string {
  if (!status || status === 'Standby') return 'bg-[#E2E8F0]/60';
  if (status === 'Won') {
    return lane === 'safe' ? 'bg-[#0F6B4B]' : 'bg-[#3730A3]';
  }
  if (status === 'Lost') return 'bg-[#DC2626]';
  if (status === 'Pending') return 'bg-[#D97706]';
  return 'bg-[#94A3B8]';
}

export function inferMarketCategory(market: string): MarketCategory {
  const m = market.toLowerCase();
  if (m.includes('btts') || m.includes('both teams')) return 'BTTS';
  if (m.includes('over') || m.includes('o1.5') || m.includes('goals')) {
    return 'Over 1.5 Goals';
  }
  if (m.includes('1x') || m.includes('x2') || m.includes('double')) {
    return 'Double Chance';
  }
  return 'Match Winner';
}

export function computeLaneStats(
  history: HistoryItem[],
  lane: SlipLane,
  calendarDays?: Record<string, CalendarSummary>,
  dateRange?: { startIso?: string; endIso?: string }
): LaneStats {
  const filtered = history.filter((item) => item.lane === lane);
  const wonItems = filtered.filter((h) => h.result === 'Won');
  const won = wonItems.length;
  const lost = filtered.filter((h) => h.result === 'Lost').length;
  const voided = filtered.filter((h) => h.result === 'Void').length;
  const decided = won + lost;
  const hitRatePct = decided > 0 ? (won / decided) * 100 : 0;
  const profitUnits = Number(
    filtered
      .reduce((sum, h) => {
        if (typeof h.profitUnits === 'number' && Number.isFinite(h.profitUnits)) {
          return sum + h.profitUnits;
        }
        if (h.result === 'Won') return sum + ((h.odds || 1) - 1);
        if (h.result === 'Lost') return sum - 1;
        return sum;
      }, 0)
      .toFixed(2)
  );
  const roiPct = decided > 0 ? Number(((profitUnits / decided) * 100).toFixed(1)) : 0;
  const avgOddsLanded =
    wonItems.length > 0
      ? wonItems.reduce((sum, h) => sum + h.odds, 0) / wonItems.length
      : 0;

  const chrono = [...filtered]
    .filter((h) => h.result === 'Won' || h.result === 'Lost')
    .sort((a, b) => a.dateIso.localeCompare(b.dateIso));

  let bestStreak = 0;
  let running = 0;
  for (const item of chrono) {
    if (item.result === 'Won') {
      running += 1;
      if (running > bestStreak) bestStreak = running;
    } else {
      running = 0;
    }
  }

  let currentStreak = 0;
  for (let i = chrono.length - 1; i >= 0; i--) {
    if (chrono[i].result === 'Won') currentStreak += 1;
    else break;
  }

  const last10 = chrono
    .slice(-10)
    .map((item) => (item.result === 'Won' ? 'W' : 'L')) as Array<'W' | 'L'>;

  let standbyDays = 0;
  if (calendarDays) {
    const startIso = dateRange?.startIso;
    const endIso = dateRange?.endIso ?? todayIsoDate();
    for (const [iso, summary] of Object.entries(calendarDays)) {
      if (iso > endIso) continue;
      if (startIso && iso < startIso) continue;
      const laneDetail = lane === 'safe' ? summary.safe : summary.daily2;
      if (!laneDetail) standbyDays += 1;
    }
  }

  return {
    hitRatePct,
    won,
    lost,
    voided,
    avgOddsLanded,
    currentStreak,
    bestStreak,
    last10,
    standbyDays,
    unitsStaked: decided,
    profitUnits,
    roiPct,
  };
}

export function buildSlipCopyText(
  lane: SlipLane,
  legs: SlipLeg[],
  dateLabel: string,
  timezoneOverride?: string
): string {
  const title = lane === 'safe' ? 'Safe Anchor (1.30–1.40)' : 'Daily 2.00 (1.90–2.15)';
  if (legs.length === 0) {
    return `PitchSlip · ${title} · ${dateLabel}\nStandby — no qualified picks yet.`;
  }
  const combined = computeCombinedOdds(legs);
  const body = legs
    .map(
      (leg, idx) =>
        `${idx + 1}. [${leg.league}] ${leg.homeTeam} vs ${leg.awayTeam} (${formatLocalKickoff(leg.kickoffUtc, timezoneOverride)})\n   ${leg.market} @ ${formatOddsBadge(leg.odds)}\n   Why: ${leg.reason}`
    )
    .join('\n\n');
  return `PitchSlip · ${title} · ${dateLabel}\n\n${body}\n\nCombined Odds: ${formatOddsBadge(combined)}`;
}

export function computeHistoryUnits(item: HistoryItem): number {
  if (typeof item.profitUnits === 'number' && Number.isFinite(item.profitUnits)) {
    return item.profitUnits;
  }
  if (item.result === 'Won') return Number(((item.odds || 1) - 1).toFixed(2));
  if (item.result === 'Lost') return -1;
  return 0;
}

export function exportHistoryToCsv(history: HistoryItem[]): string {
  const header = [
    'Date',
    'Lane',
    'Match/Slip',
    'League',
    'Market',
    'Odds',
    'Result',
    'Units (1u)',
    'Score',
    'Reason',
    'Outcome Note',
  ];
  const escape = (val: string | number) => `"${String(val).replace(/"/g, '""')}"`;
  const rows = history.map((h) => {
    const u = computeHistoryUnits(h);
    return [
      h.dateIso,
      `${h.lane === 'safe' ? 'Safe Anchor' : 'Daily 2.00'}${h.isBonus ? ' (Carryover)' : ''}`,
      h.matchOrSlip,
      h.league,
      h.market,
      formatOddsBadge(h.odds),
      h.result,
      `${u >= 0 ? '+' : ''}${u.toFixed(2)}`,
      h.score,
      h.reason,
      h.outcomeNote,
    ];
  });
  return [header.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
}

export function mergeRemoteStateJson(
  prev: PitchSlipState,
  remote: RemoteStateJson,
  url: string
): PitchSlipState {
  const newFixtures: SlipLeg[] = [];
  const safeIds: string[] = [];
  const daily2Ids: string[] = [];

  const convertLeg = (
    raw: RemoteLegJson,
    idx: number,
    lane: SlipLane,
    slipMeta?: { ai_verdict?: 'APPROVE' | 'CAUTION' | 'REJECT'; ai_note?: string }
  ): SlipLeg => {
    const parts = raw.match.split(/\s+vs\.?\s+|\s+-\s+/i);
    const homeTeam = parts[0]?.trim() || raw.match;
    const awayTeam = parts[1]?.trim() || 'Opponent';
    return {
      id: raw.id || `remote-${lane}-${idx}-${homeTeam.toLowerCase().replace(/\s+/g, '-')}`,
      dateBucket: 'Today',
      league: raw.league,
      homeTeam,
      awayTeam,
      homeRank: raw.home_rank,
      awayRank: raw.away_rank,
      kickoffUtc: raw.kickoff_utc,
      market: raw.market,
      pick: raw.pick || raw.market,
      odds: Number(raw.odds) || 1.3,
      reason: raw.reason || 'Qualified via live state.json scan.',
      keyRisk: raw.key_risk || 'Confirm starting XI 60 minutes before kickoff.',
      goalsForHome: typeof raw.goals_for_home === 'number' ? raw.goals_for_home : 1.5,
      goalsAgainstHome: typeof raw.goals_against_home === 'number' ? raw.goals_against_home : 1.1,
      goalsForAway: typeof raw.goals_for_away === 'number' ? raw.goals_for_away : 1.2,
      goalsAgainstAway: typeof raw.goals_against_away === 'number' ? raw.goals_against_away : 1.3,
      homeForm:
        raw.home_form && raw.home_form.length > 0
          ? raw.home_form
          : ['W', 'D', 'W', 'D', 'L'],
      awayForm:
        raw.away_form && raw.away_form.length > 0
          ? raw.away_form
          : ['D', 'L', 'W', 'D', 'L'],
      h2hNote: raw.h2h_note || 'Synced from live state.json feed.',
      restNote: 'Standard fixture spacing.',
      lineupStatus: raw.lineup_status || 'Expected',
      confidencePct:
        typeof raw.confidence_pct === 'number'
          ? raw.confidence_pct
          : lane === 'safe'
            ? 80
            : 64,
      edgePct: typeof raw.edge_pct === 'number' ? raw.edge_pct : undefined,
      bookmakersCount:
        typeof raw.bookmakers_count === 'number' ? raw.bookmakers_count : undefined,
      aiVerdict: slipMeta?.ai_verdict,
      aiNote: slipMeta?.ai_note,
      matchStatus: raw.match_status,
      elapsed: raw.elapsed ?? null,
      liveScore: raw.live_score ?? null,
      liveOutcome: raw.live_outcome,
    };
  };

  if (remote.active_slips?.safe?.legs) {
    const meta = {
      ai_verdict: remote.active_slips.safe.ai_verdict,
      ai_note: remote.active_slips.safe.ai_note,
    };
    remote.active_slips.safe.legs.forEach((raw, idx) => {
      const leg = convertLeg(raw, idx, 'safe', meta);
      newFixtures.push(leg);
      safeIds.push(leg.id);
    });
  }
  if (remote.active_slips?.daily2?.legs) {
    const meta = {
      ai_verdict: remote.active_slips.daily2.ai_verdict,
      ai_note: remote.active_slips.daily2.ai_note,
    };
    remote.active_slips.daily2.legs.forEach((raw, idx) => {
      const leg = convertLeg(raw, idx, 'daily2', meta);
      newFixtures.push(leg);
      daily2Ids.push(leg.id);
    });
  }

  const extraSlips: ExtraSlipSummary[] = Array.isArray(remote.extra_slips)
    ? remote.extra_slips
        .filter((es) => Array.isArray(es.legs) && es.legs.length > 0)
        .map((es, sIdx) => {
          const lane: SlipLane = es.lane === 'daily2' ? 'daily2' : 'safe';
          const legs = es.legs.map((raw, lIdx) => {
            const leg = convertLeg(raw, lIdx, lane, {
              ai_verdict: es.ai_verdict,
              ai_note: es.ai_note,
            });
            if (!newFixtures.some((f) => f.id === leg.id)) {
              newFixtures.push(leg);
            }
            return leg;
          });
          return {
            id: es.id || `extra-${es.date}-${lane}-${sIdx}`,
            date: es.date,
            lane,
            status: es.status || 'Pending',
            combinedOdds: Number(es.combined_odds) || computeCombinedOdds(legs),
            avgConfidencePct: es.avg_confidence_pct,
            avgEdgePct: es.avg_edge_pct,
            aiVerdict: es.ai_verdict,
            aiNote: es.ai_note,
            legs,
          };
        })
    : [];

  const mappedHistory: HistoryItem[] = Array.isArray(remote.history)
    ? remote.history.map((h, i) => ({
        id: h.id || `remote-hist-${i}-${h.date}`,
        dateIso: h.date,
        lane: h.lane === 'daily2' ? 'daily2' : 'safe',
        isBonus: Boolean(h.is_bonus),
        matchOrSlip: h.match,
        league: h.league || 'Multi-League',
        market: h.market,
        marketCategory: (h.market_category as MarketCategory) || inferMarketCategory(h.market),
        odds: Number(h.odds) || 1.35,
        score: h.score || '—',
        result: h.result,
        profitUnits: typeof h.profit_units === 'number' ? h.profit_units : undefined,
        reason: h.reason || 'Synced from live state.json.',
        outcomeNote: h.notes || 'Settled in live feed.',
      }))
    : prev.history;

  const today = todayIsoDate();
  const calendarDays: Record<string, CalendarSummary> = {};

  if (remote.active_slips?.safe?.legs?.length || remote.active_slips?.daily2?.legs?.length) {
    const safeRemote = remote.active_slips.safe;
    const daily2Remote = remote.active_slips.daily2;
    calendarDays[today] = {
      dateIso: today,
      safe: safeRemote?.legs?.length
        ? {
            status: safeRemote.status === 'Standby' ? 'Pending' : safeRemote.status,
            matchOrSlip: safeRemote.legs.map((l) => l.match).join(' + '),
            league: safeRemote.legs[0]?.league || 'Multi-League',
            market: safeRemote.legs[0]?.market || 'Safe Anchor',
            odds: Number(safeRemote.combined_odds) || 1.35,
            reason: safeRemote.legs[0]?.reason || 'Live scan selection.',
          }
        : null,
      daily2: daily2Remote?.legs?.length
        ? {
            status: daily2Remote.status === 'Standby' ? 'Pending' : daily2Remote.status,
            matchOrSlip: daily2Remote.legs.map((l) => l.match).join(' + '),
            league: daily2Remote.legs[0]?.league || 'Multi-League',
            market: daily2Remote.legs[0]?.market || 'Daily 2.00',
            odds: Number(daily2Remote.combined_odds) || 2.0,
            reason: daily2Remote.legs[0]?.reason || 'Live scan selection.',
          }
        : null,
    };
  }

  for (const item of mappedHistory) {
    const existing = calendarDays[item.dateIso] ?? {
      dateIso: item.dateIso,
      safe: null,
      daily2: null,
    };
    const detail: CalendarLaneDetail = {
      status: item.result,
      matchOrSlip: item.matchOrSlip,
      league: item.league,
      market: item.market,
      odds: item.odds,
      score: item.score,
      reason: item.reason,
      outcomeNote: item.outcomeNote,
    };
    calendarDays[item.dateIso] = {
      ...existing,
      [item.lane]: detail,
    };
  }

  const remoteSafeStats = remote.stats?.safe
    ? computeLaneStats(mappedHistory, 'safe', calendarDays)
    : null;
  const remoteDaily2Stats = remote.stats?.daily2
    ? computeLaneStats(mappedHistory, 'daily2', calendarDays)
    : null;

  const remoteStatsOverride =
    remote.stats?.safe && remote.stats?.daily2 && remoteSafeStats && remoteDaily2Stats
      ? {
          safe: {
            hitRatePct: remote.stats.safe.hit_rate_pct,
            won: remote.stats.safe.won,
            lost: remote.stats.safe.lost,
            voided: remote.stats.safe.void,
            avgOddsLanded:
              remote.stats.safe.avg_odds_landed ?? remoteSafeStats.avgOddsLanded,
            currentStreak: remote.stats.safe.current_streak,
            bestStreak: remote.stats.safe.best_streak,
            last10: remoteSafeStats.last10,
            standbyDays:
              remote.stats.safe.standby_days ?? remoteSafeStats.standbyDays,
            unitsStaked:
              remote.stats.safe.units_staked ?? remoteSafeStats.unitsStaked,
            profitUnits:
              remote.stats.safe.profit_units ?? remoteSafeStats.profitUnits,
            roiPct: remote.stats.safe.roi_pct ?? remoteSafeStats.roiPct,
          },
          daily2: {
            hitRatePct: remote.stats.daily2.hit_rate_pct,
            won: remote.stats.daily2.won,
            lost: remote.stats.daily2.lost,
            voided: remote.stats.daily2.void,
            avgOddsLanded:
              remote.stats.daily2.avg_odds_landed ?? remoteDaily2Stats.avgOddsLanded,
            currentStreak: remote.stats.daily2.current_streak,
            bestStreak: remote.stats.daily2.best_streak,
            last10: remoteDaily2Stats.last10,
            standbyDays:
              remote.stats.daily2.standby_days ?? remoteDaily2Stats.standbyDays,
            unitsStaked:
              remote.stats.daily2.units_staked ?? remoteDaily2Stats.unitsStaked,
            profitUnits:
              remote.stats.daily2.profit_units ?? remoteDaily2Stats.profitUnits,
            roiPct: remote.stats.daily2.roi_pct ?? remoteDaily2Stats.roiPct,
          },
        }
      : null;

  const weeklyRollout = remote.weekly_rollout
    ? {
        weekKey: remote.weekly_rollout.week_key,
        safePlaced: remote.weekly_rollout.safe_placed,
        safeTarget: remote.weekly_rollout.safe_target,
        safeCarryoverOpen: remote.weekly_rollout.safe_carryover_open,
        daily2Placed: remote.weekly_rollout.daily2_placed,
        daily2Target: remote.weekly_rollout.daily2_target,
        daily2CarryoverOpen: remote.weekly_rollout.daily2_carryover_open,
        bonusSlipsToday: remote.weekly_rollout.bonus_slips_today,
      }
    : null;

  const hasAnyQualifiedToday =
    safeIds.length > 0 || daily2Ids.length > 0 || extraSlips.length > 0;

  const mapUnqSlip = (rawSlip: RemoteSlipJson | null | undefined, lane: SlipLane): UnqualifiedSlipSummary | null => {
    if (!rawSlip || !Array.isArray(rawSlip.legs) || rawSlip.legs.length === 0) return null;
    const legs = rawSlip.legs.map((raw, lIdx) => {
      const leg = convertLeg(raw, lIdx, lane, {
        ai_verdict: rawSlip.ai_verdict,
        ai_note: rawSlip.ai_note,
      });
      if (!newFixtures.some((f) => f.id === leg.id)) {
        newFixtures.push(leg);
      }
      return leg;
    });
    return {
      id: rawSlip.id || `unq-${rawSlip.date}-${lane}`,
      date: rawSlip.date,
      lane,
      status: rawSlip.status || 'Pending',
      combinedOdds: Number(rawSlip.combined_odds) || computeCombinedOdds(legs),
      avgConfidencePct: rawSlip.avg_confidence_pct,
      avgEdgePct: rawSlip.avg_edge_pct,
      failedRules: Array.isArray(rawSlip.failed_rules) ? rawSlip.failed_rules : [],
      aiVerdict: rawSlip.ai_verdict,
      aiNote: rawSlip.ai_note,
      legs,
    };
  };

  const unqualifiedSlips =
    !hasAnyQualifiedToday && remote.unqualified_slips
      ? {
          safe: mapUnqSlip(remote.unqualified_slips.safe, 'safe'),
          daily2: mapUnqSlip(remote.unqualified_slips.daily2, 'daily2'),
        }
      : { safe: null, daily2: null };

  const unqualifiedHistory: UnqualifiedHistoryItem[] = Array.isArray(remote.unqualified_history)
    ? remote.unqualified_history.map((h, i) => ({
        id: h.id || `unq-hist-${i}-${h.date}`,
        dateIso: h.date,
        lane: h.lane === 'daily2' ? 'daily2' : 'safe',
        matchOrSlip: h.match,
        league: h.league || 'Men’s Football',
        market: h.market,
        odds: Number(h.odds) || 1.35,
        score: h.score || '—',
        result: h.result,
        profitUnits:
          typeof h.profit_units === 'number'
            ? h.profit_units
            : h.result === 'Won'
              ? Number(((Number(h.odds) || 1) - 1).toFixed(2))
              : h.result === 'Lost'
                ? -1
                : 0,
        failedRules: Array.isArray(h.failed_rules) ? h.failed_rules : [],
      }))
    : [];

  const unqualifiedStats =
    remote.unqualified_stats?.safe && remote.unqualified_stats?.daily2
      ? {
          safe: {
            hitRatePct: remote.unqualified_stats.safe.hit_rate_pct,
            won: remote.unqualified_stats.safe.won,
            lost: remote.unqualified_stats.safe.lost,
            voided: remote.unqualified_stats.safe.void,
            avgOddsLanded: remote.unqualified_stats.safe.avg_odds_landed ?? 0,
            currentStreak: remote.unqualified_stats.safe.current_streak,
            bestStreak: remote.unqualified_stats.safe.best_streak,
            last10: [],
            standbyDays: 0,
            unitsStaked: remote.unqualified_stats.safe.units_staked ?? 0,
            profitUnits: remote.unqualified_stats.safe.profit_units ?? 0,
            roiPct: remote.unqualified_stats.safe.roi_pct ?? 0,
          },
          daily2: {
            hitRatePct: remote.unqualified_stats.daily2.hit_rate_pct,
            won: remote.unqualified_stats.daily2.won,
            lost: remote.unqualified_stats.daily2.lost,
            voided: remote.unqualified_stats.daily2.void,
            avgOddsLanded: remote.unqualified_stats.daily2.avg_odds_landed ?? 0,
            currentStreak: remote.unqualified_stats.daily2.current_streak,
            bestStreak: remote.unqualified_stats.daily2.best_streak,
            last10: [],
            standbyDays: 0,
            unitsStaked: remote.unqualified_stats.daily2.units_staked ?? 0,
            profitUnits: remote.unqualified_stats.daily2.profit_units ?? 0,
            roiPct: remote.unqualified_stats.daily2.roi_pct ?? 0,
          },
        }
      : null;

  const scannedMatches: ScannedMatchItem[] = Array.isArray(remote.scanned_matches)
    ? remote.scanned_matches.filter(
        (sm): sm is ScannedMatchItem =>
          Boolean(sm && typeof sm.match === 'string' && typeof sm.kickoff_utc === 'string')
      )
    : [];

  const customFixtures = prev.fixtures.filter((f) => f.isCustom);

  return {
    ...prev,
    dataSourceUrl: url,
    dataMode: 'live',
    lastScanUtc: remote.last_scan_utc || new Date().toISOString(),
    apiCallsToday:
      typeof remote.api_calls_today === 'number'
        ? remote.api_calls_today
        : prev.apiCallsToday,
    fixtures: [...newFixtures, ...customFixtures],
    slipsByBucket: {
      Today: {
        safeIds,
        safeStatus: safeIds.length > 0 ? remote.active_slips?.safe?.status || 'Pending' : 'Standby',
        daily2Ids,
        daily2Status:
          daily2Ids.length > 0 ? remote.active_slips?.daily2?.status || 'Pending' : 'Standby',
      },
      Tomorrow: {
        safeIds: [],
        safeStatus: 'Standby',
        daily2Ids: [],
        daily2Status: 'Standby',
      },
      Upcoming: {
        safeIds: [],
        safeStatus: 'Standby',
        daily2Ids: [],
        daily2Status: 'Standby',
      },
    },
    remoteStatsOverride,
    weeklyRollout,
    extraSlips,
    unqualifiedSlips,
    unqualifiedHistory,
    unqualifiedStats,
    scannedMatches,
    calendarDays,
    history: mappedHistory,
  };
}
