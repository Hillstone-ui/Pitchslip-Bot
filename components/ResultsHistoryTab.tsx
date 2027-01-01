'use client';

import { useMemo, useState } from 'react';
import {
  BarChart3,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Download,
  Flame,
  PauseCircle,
  Search,
  ShieldCheck,
  Sparkles,
  Target,
  Trophy,
} from 'lucide-react';
import {
  computeHistoryUnits,
  computeLaneStats,
  exportHistoryToCsv,
  formatMonthYear,
  formatOddsBadge,
  formatShortDate,
  getDualDotColorClass,
  getStatusPillClass,
  isoWeekdayIndexMonFirst,
  offsetIsoDate,
  todayIsoDate,
} from '@/lib/pitch-utils';
import type {
  CalendarLaneDetail,
  CalendarSummary,
  HistoryItem,
  LaneStats,
  MarketCategory,
  SlipLane,
  UnqualifiedHistoryItem,
} from '@/lib/pitch-types';

interface ResultsHistoryTabProps {
  history: HistoryItem[];
  calendarDays: Record<string, CalendarSummary>;
  remoteStatsOverride: { safe: LaneStats; daily2: LaneStats } | null;
  unqualifiedStats?: { safe: LaneStats; daily2: LaneStats } | null;
  unqualifiedHistory?: UnqualifiedHistoryItem[];
  onExportedCsv: (count: number) => void;
}

type TimeframeOption = '7D' | '30D' | 'All-Time' | 'Custom';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MARKET_ORDER: MarketCategory[] = [
  'Double Chance',
  'Over 1.5 Goals',
  'BTTS',
  'Match Winner',
];

function CompactLaneScorecard({
  lane,
  title,
  rangeLabel,
  stats,
}: {
  lane: SlipLane;
  title: string;
  rangeLabel: string;
  stats: LaneStats;
}) {
  const isSafe = lane === 'safe';
  const topBar = isSafe ? 'border-t-[#0F6B4B]' : 'border-t-[#3730A3]';
  const chip = isSafe
    ? 'bg-[#ECF7F2] text-[#0F6B4B]'
    : 'bg-[#EEF2FF] text-[#3730A3]';
  const textAccent = isSafe ? 'text-[#0F6B4B]' : 'text-[#3730A3]';
  const barBg = isSafe ? 'bg-[#0F6B4B]' : 'bg-[#3730A3]';
  const Icon = isSafe ? ShieldCheck : Sparkles;

  return (
    <section
      className={`rounded-xl border border-[#E5E9E7] border-t-[3px] ${topBar} bg-white p-5 shadow-sm space-y-3.5`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-0.5">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${chip}`}
          >
            <Icon className="h-3.5 w-3.5" aria-hidden="true" />
            {title}
          </span>
          <p className="text-[11.5px] text-[#64748B] pl-0.5">
            Target range {rangeLabel}
          </p>
        </div>
        <div className="flex items-center gap-4 text-right">
          <div>
            <div className="text-[11px] font-medium text-[#64748B]">ROI (1u)</div>
            <div
              className={`font-mono text-[17px] font-bold leading-tight tabular-nums ${
                (stats.roiPct ?? 0) > 0
                  ? 'text-[#15803D]'
                  : (stats.roiPct ?? 0) < 0
                    ? 'text-[#B91C1C]'
                    : 'text-[#64748B]'
              }`}
            >
              {(stats.unitsStaked ?? stats.won + stats.lost) > 0
                ? `${(stats.roiPct ?? 0) >= 0 ? '+' : ''}${(stats.roiPct ?? 0).toFixed(1)}%`
                : '—'}
            </div>
            <div className="font-mono text-[10.5px] text-[#64748B] tabular-nums">
              {(stats.unitsStaked ?? stats.won + stats.lost) > 0
                ? `${(stats.profitUnits ?? 0) >= 0 ? '+' : ''}${(stats.profitUnits ?? 0).toFixed(2)}u`
                : '0.00u'}
            </div>
          </div>
          <div>
            <div className="text-[11px] font-medium text-[#64748B]">Hit Rate</div>
            <div
              className={`font-mono text-[26px] font-bold leading-none tabular-nums ${textAccent}`}
            >
              {stats.hitRatePct.toFixed(1)}%
            </div>
          </div>
        </div>
      </div>

      <div className="h-1.5 w-full rounded-full bg-[#F1F5F9] overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-300 ${barBg}`}
          style={{ width: `${Math.min(100, stats.hitRatePct)}%` }}
        />
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 border-t border-[#E5E9E7] pt-3">
        <div>
          <div className="text-[10.5px] font-medium text-[#64748B]">
            Record (W-L-V)
          </div>
          <div className="mt-0.5 font-mono text-[13.5px] font-bold text-[#111827] tabular-nums">
            {stats.won}-{stats.lost}-{stats.voided}
          </div>
        </div>
        <div>
          <div className="flex items-center gap-1 text-[10.5px] font-medium text-[#64748B]">
            <Target className="h-3 w-3 text-[#64748B]" />
            Avg Odds
          </div>
          <div className="mt-0.5 font-mono text-[13.5px] font-bold text-[#111827] tabular-nums">
            {stats.avgOddsLanded > 0 ? formatOddsBadge(stats.avgOddsLanded) : '—'}
          </div>
        </div>
        <div>
          <div className="flex items-center gap-1 text-[10.5px] font-medium text-[#64748B]">
            <Flame className="h-3 w-3 text-[#B45309]" />
            Current
          </div>
          <div className="mt-0.5 font-mono text-[13.5px] font-bold text-[#111827] tabular-nums">
            {stats.currentStreak}
          </div>
        </div>
        <div>
          <div className="flex items-center gap-1 text-[10.5px] font-medium text-[#64748B]">
            <Trophy className="h-3 w-3 text-[#15803D]" />
            Best
          </div>
          <div className="mt-0.5 font-mono text-[13.5px] font-bold text-[#111827] tabular-nums">
            {stats.bestStreak}
          </div>
        </div>
        <div>
          <div className="flex items-center gap-1 text-[10.5px] font-medium text-[#64748B]">
            <PauseCircle className="h-3 w-3 text-[#94A3B8]" />
            Standby
          </div>
          <div className="mt-0.5 font-mono text-[13.5px] font-bold text-[#475569] tabular-nums">
            {stats.standbyDays}d
          </div>
        </div>
      </div>

      {/* Last 10 Strip */}
      <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#F1F5F9]">
        <span className="text-[11px] font-medium text-[#64748B]">
          Last {stats.last10.length || 0} settled
        </span>
        <div className="flex items-center gap-1">
          {stats.last10.length === 0 ? (
            <span className="text-[11px] text-[#94A3B8]">No settled picks</span>
          ) : (
            stats.last10.map((res, idx) => (
              <span
                key={idx}
                title={res === 'W' ? 'Won' : 'Lost'}
                className={`inline-flex h-4.5 w-4.5 items-center justify-center rounded-full font-mono text-[9.5px] font-bold text-white ${
                  res === 'W'
                    ? isSafe
                      ? 'bg-[#0F6B4B]'
                      : 'bg-[#3730A3]'
                    : 'bg-[#DC2626]'
                }`}
              >
                {res}
              </span>
            ))
          )}
        </div>
      </div>
    </section>
  );
}

function DayLaneDetailPanel({
  lane,
  title,
  detail,
}: {
  lane: SlipLane;
  title: string;
  detail: CalendarLaneDetail | null;
}) {
  const isSafe = lane === 'safe';
  const accentText = isSafe ? 'text-[#0F6B4B]' : 'text-[#3730A3]';
  const topBorder = isSafe ? 'border-t-[#0F6B4B]' : 'border-t-[#3730A3]';

  if (!detail) {
    return (
      <div
        className={`rounded-lg border border-dashed border-[#CBD5E1] border-t-2 ${topBorder} bg-white/70 p-3.5 flex flex-col justify-center min-h-[136px]`}
      >
        <div className={`text-[11.5px] font-bold ${accentText}`}>{title}</div>
        <p className="mt-1 text-[12px] font-medium text-[#64748B]">
          Standby / No Qualified Slip
        </p>
        <p className="mt-0.5 text-[11px] text-[#94A3B8]">
          Discipline skip — no edge met criteria.
        </p>
      </div>
    );
  }

  return (
    <div
      className={`rounded-lg border border-[#E5E9E7] border-t-2 ${topBorder} bg-white p-3.5 space-y-2`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className={`text-[11.5px] font-bold ${accentText}`}>{title}</span>
        <span
          className={`rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${getStatusPillClass(
            detail.status
          )}`}
        >
          {detail.status}
        </span>
      </div>

      <div className="space-y-1">
        <div className="text-[13px] font-bold text-[#111827] leading-snug">
          {detail.matchOrSlip}
        </div>
        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#64748B]">
          <span className="truncate">{detail.market}</span>
          <span className="font-mono font-bold text-[#111827] tabular-nums">
            @ {formatOddsBadge(detail.odds)}
          </span>
          {detail.score && (
            <span className="rounded bg-[#F4F6F5] px-1.5 py-0 font-mono text-[10.5px] font-semibold text-[#334155] tabular-nums">
              {detail.score}
            </span>
          )}
        </div>
      </div>

      <div className="pt-1.5 border-t border-[#F1F5F9] space-y-1 text-[11.5px] leading-relaxed">
        <p className="text-[#475569]">
          <strong className="text-[#111827]">Reason:</strong> {detail.reason}
        </p>
        {detail.outcomeNote && (
          <p className="text-[#64748B]">
            <strong className="text-[#334155]">
              {detail.status === 'Won'
                ? 'Why it won:'
                : detail.status === 'Lost'
                  ? 'Why it missed:'
                  : 'Note:'}
            </strong>{' '}
            {detail.outcomeNote}
          </p>
        )}
      </div>
    </div>
  );
}

function hitRateOf(items: HistoryItem[]): {
  pct: number;
  won: number;
  lost: number;
  decided: number;
} {
  const won = items.filter((i) => i.result === 'Won').length;
  const lost = items.filter((i) => i.result === 'Lost').length;
  const decided = won + lost;
  return {
    pct: decided > 0 ? (won / decided) * 100 : 0,
    won,
    lost,
    decided,
  };
}

function topEntryByKey(
  items: HistoryItem[],
  selector: (item: HistoryItem) => string
): string {
  const map = new Map<string, number>();
  for (const item of items) {
    const key = selector(item);
    map.set(key, (map.get(key) ?? 0) + 1);
  }
  let best = '—';
  let bestCount = 0;
  for (const [k, c] of map.entries()) {
    if (c > bestCount) {
      best = k;
      bestCount = c;
    }
  }
  return best;
}

export function ResultsHistoryTab({
  history,
  calendarDays,
  remoteStatsOverride,
  unqualifiedStats,
  unqualifiedHistory,
  onExportedCsv,
}: ResultsHistoryTabProps) {
  const todayKey = todayIsoDate();
  const [timeframe, setTimeframe] = useState<TimeframeOption>('30D');
  const [customStart, setCustomStart] = useState(() => offsetIsoDate(-14));
  const [customEnd, setCustomEnd] = useState(() => todayIsoDate());
  const [laneFilter, setLaneFilter] = useState<'all' | SlipLane>('all');
  const [resultFilter, setResultFilter] = useState<'All' | 'Won' | 'Lost' | 'Void'>('All');
  const [search, setSearch] = useState('');

  const [viewYear, setViewYear] = useState(() => new Date().getUTCFullYear());
  const [viewMonth, setViewMonth] = useState(() => new Date().getUTCMonth());
  const [selectedDate, setSelectedDate] = useState<string>(() => offsetIsoDate(-1));

  const dateBounds = useMemo(() => {
    if (timeframe === '7D') {
      return { startIso: offsetIsoDate(-7), endIso: todayKey };
    }
    if (timeframe === '30D') {
      return { startIso: offsetIsoDate(-30), endIso: todayKey };
    }
    if (timeframe === 'Custom') {
      return { startIso: customStart || undefined, endIso: customEnd || todayKey };
    }
    return { startIso: undefined, endIso: todayKey };
  }, [timeframe, customStart, customEnd, todayKey]);

  const timeframeHistory = useMemo(() => {
    return history.filter((item) => {
      if (dateBounds.startIso && item.dateIso < dateBounds.startIso) return false;
      if (dateBounds.endIso && item.dateIso > dateBounds.endIso) return false;
      return true;
    });
  }, [history, dateBounds]);

  const filteredHistory = useMemo(() => {
    const q = search.trim().toLowerCase();
    return timeframeHistory.filter((item) => {
      if (laneFilter !== 'all' && item.lane !== laneFilter) return false;
      if (resultFilter !== 'All' && item.result !== resultFilter) return false;
      if (!q) return true;
      return (
        item.matchOrSlip.toLowerCase().includes(q) ||
        item.market.toLowerCase().includes(q) ||
        item.league.toLowerCase().includes(q) ||
        item.reason.toLowerCase().includes(q) ||
        item.outcomeNote.toLowerCase().includes(q)
      );
    });
  }, [timeframeHistory, laneFilter, resultFilter, search]);

  const useRemoteOverride =
    Boolean(remoteStatsOverride) && timeframe === 'All-Time';

  const safeStats = useMemo(
    () =>
      useRemoteOverride && remoteStatsOverride
        ? remoteStatsOverride.safe
        : computeLaneStats(timeframeHistory, 'safe', calendarDays, dateBounds),
    [useRemoteOverride, remoteStatsOverride, timeframeHistory, calendarDays, dateBounds]
  );

  const daily2Stats = useMemo(
    () =>
      useRemoteOverride && remoteStatsOverride
        ? remoteStatsOverride.daily2
        : computeLaneStats(timeframeHistory, 'daily2', calendarDays, dateBounds),
    [useRemoteOverride, remoteStatsOverride, timeframeHistory, calendarDays, dateBounds]
  );

  // Calendar grid cells
  const calendarCells = useMemo(() => {
    const first = new Date(Date.UTC(viewYear, viewMonth, 1));
    const daysInMonth = new Date(Date.UTC(viewYear, viewMonth + 1, 0)).getUTCDate();
    const startOffset = (first.getUTCDay() + 6) % 7;

    const cells: Array<{
      dateKey: string | null;
      dayNum: number | null;
      record: CalendarSummary | null;
    }> = [];

    for (let i = 0; i < startOffset; i++) {
      cells.push({ dateKey: null, dayNum: null, record: null });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const key = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(
        d
      ).padStart(2, '0')}`;
      cells.push({
        dateKey: key,
        dayNum: d,
        record: calendarDays[key] ?? null,
      });
    }
    return cells;
  }, [viewYear, viewMonth, calendarDays]);

  const selectedDayRecord = calendarDays[selectedDate] ?? null;

  // Insights computations (from timeframe scoped history)
  const laneBreakdown = useMemo(() => {
    const safeItems = timeframeHistory.filter((h) => h.lane === 'safe');
    const daily2Items = timeframeHistory.filter((h) => h.lane === 'daily2');
    return {
      safe: {
        ...hitRateOf(safeItems),
        topLeague: topEntryByKey(safeItems, (i) => i.league),
      },
      daily2: {
        ...hitRateOf(daily2Items),
        topMarket: topEntryByKey(daily2Items, (i) => i.marketCategory),
      },
    };
  }, [timeframeHistory]);

  const marketBreakdown = useMemo(() => {
    return MARKET_ORDER.map((category) => {
      const items = timeframeHistory.filter((h) => h.marketCategory === category);
      const hr = hitRateOf(items);
      const profitUnits = Number(
        items.reduce((sum, item) => sum + computeHistoryUnits(item), 0).toFixed(2)
      );
      const roiPct = hr.decided > 0 ? (profitUnits / hr.decided) * 100 : 0;
      return { category, ...hr, profitUnits, roiPct };
    });
  }, [timeframeHistory]);

  const leagueBreakdown = useMemo(() => {
    const map = new Map<string, HistoryItem[]>();
    for (const item of timeframeHistory) {
      const list = map.get(item.league) ?? [];
      list.push(item);
      map.set(item.league, list);
    }
    return [...map.entries()]
      .map(([league, items]) => ({ league, ...hitRateOf(items) }))
      .sort((a, b) => b.pct - a.pct || b.decided - a.decided);
  }, [timeframeHistory]);

  const weekdayBreakdown = useMemo(() => {
    const buckets: HistoryItem[][] = Array.from({ length: 7 }, () => []);
    for (const item of timeframeHistory) {
      const idx = isoWeekdayIndexMonFirst(item.dateIso);
      buckets[idx].push(item);
    }
    return WEEKDAYS.map((day, idx) => ({ day, ...hitRateOf(buckets[idx]) }));
  }, [timeframeHistory]);

  const weekendAccuracy = useMemo(() => {
    const weekend = timeframeHistory.filter((i) => isoWeekdayIndexMonFirst(i.dateIso) >= 5);
    const midweek = timeframeHistory.filter((i) => isoWeekdayIndexMonFirst(i.dateIso) < 5);
    return { weekend: hitRateOf(weekend), midweek: hitRateOf(midweek) };
  }, [timeframeHistory]);

  const handleExportCsv = () => {
    const csv = exportHistoryToCsv(filteredHistory);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pitchslip-history-${todayKey}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onExportedCsv(filteredHistory.length);
  };

  return (
    <div className="space-y-5">
      {/* Page Title */}
      <div>
        <h2 className="text-[21px] font-bold tracking-tight text-[#111827]">
          Results &amp; History
        </h2>
        <p className="mt-0.5 text-[12.5px] text-[#64748B]">
          Full lane scorecards, dual-dot calendar, accuracy insights, and searchable picks log
        </p>
      </div>

      {/* Top Filter Bar */}
      <div className="rounded-xl border border-[#E5E9E7] bg-white px-4 py-3 shadow-sm flex flex-wrap items-center gap-3">
        {/* Timeframe */}
        <div className="flex items-center gap-1.5">
          <span className="text-[11px] font-semibold text-[#64748B]">Range</span>
          <div className="inline-flex rounded-lg border border-[#E5E9E7] bg-[#F4F6F5] p-0.5 text-[11px]">
            {(['7D', '30D', 'All-Time', 'Custom'] as TimeframeOption[]).map((tf) => (
              <button
                key={tf}
                type="button"
                onClick={() => setTimeframe(tf)}
                className={`rounded-md px-2.5 py-1 font-semibold transition-colors whitespace-nowrap ${
                  timeframe === tf
                    ? 'bg-white text-[#111827] shadow-sm'
                    : 'text-[#64748B] hover:text-[#111827]'
                }`}
              >
                {tf}
              </button>
            ))}
          </div>
        </div>

        {timeframe === 'Custom' && (
          <div className="flex items-center gap-1.5 text-[11px]">
            <input
              type="date"
              value={customStart}
              onChange={(e) => setCustomStart(e.target.value)}
              aria-label="Start date"
              className="rounded-md border border-[#E5E9E7] bg-white px-2 py-1 font-mono text-[11px] text-[#111827]"
            />
            <span className="text-[#94A3B8]">to</span>
            <input
              type="date"
              value={customEnd}
              onChange={(e) => setCustomEnd(e.target.value)}
              aria-label="End date"
              className="rounded-md border border-[#E5E9E7] bg-white px-2 py-1 font-mono text-[11px] text-[#111827]"
            />
          </div>
        )}

        {/* Lane */}
        <div className="flex items-center gap-1.5">
          <span className="text-[11px] font-semibold text-[#64748B]">Lane</span>
          <select
            value={laneFilter}
            onChange={(e) => setLaneFilter(e.target.value as 'all' | SlipLane)}
            aria-label="Filter by lane"
            className="rounded-lg border border-[#E5E9E7] bg-white px-2.5 py-1 text-[11.5px] font-medium text-[#334155] focus:border-[#0F6B4B] focus:outline-none"
          >
            <option value="all">All Lanes</option>
            <option value="safe">Safe Anchor</option>
            <option value="daily2">Daily 2.00</option>
          </select>
        </div>

        {/* Result */}
        <div className="flex items-center gap-1.5">
          <span className="text-[11px] font-semibold text-[#64748B]">Result</span>
          <select
            value={resultFilter}
            onChange={(e) =>
              setResultFilter(e.target.value as 'All' | 'Won' | 'Lost' | 'Void')
            }
            aria-label="Filter by result"
            className="rounded-lg border border-[#E5E9E7] bg-white px-2.5 py-1 text-[11.5px] font-medium text-[#334155] focus:border-[#0F6B4B] focus:outline-none"
          >
            <option value="All">All Results</option>
            <option value="Won">Won</option>
            <option value="Lost">Lost</option>
            <option value="Void">Void</option>
          </select>
        </div>
      </div>

      {/* Two Compact Lane Scorecards Side-by-Side */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <CompactLaneScorecard
          lane="safe"
          title="Safe Anchor"
          rangeLabel="1.30–1.40"
          stats={safeStats}
        />
        <CompactLaneScorecard
          lane="daily2"
          title="Daily 2.00"
          rangeLabel="1.90–2.15"
          stats={daily2Stats}
        />
      </div>

      {/* Separate Paper-Track Record for NOT QUALIFIED Fallback Slips */}
      {unqualifiedStats &&
        ((unqualifiedStats.safe.unitsStaked ?? 0) +
          (unqualifiedStats.daily2.unitsStaked ?? 0) >
          0 ||
          (unqualifiedHistory && unqualifiedHistory.length > 0)) && (
          <section className="rounded-xl border border-[#FCA5A5] bg-[#FEF2F2] px-4 py-3 text-[12px] flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="font-bold text-[#991B1B]">
                Paper-Track Only · NOT QUALIFIED Fallbacks (Excluded from Official Stats)
              </div>
              <p className="text-[11px] text-[#B91C1C]">
                Separate tracking so you can verify whether skipping weak days protects ROI.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-4 font-mono text-[11.5px] tabular-nums">
              <span className="text-[#991B1B]">
                Safe:{' '}
                <strong>
                  {unqualifiedStats.safe.won}-{unqualifiedStats.safe.lost}
                </strong>{' '}
                ({(unqualifiedStats.safe.profitUnits ?? 0) >= 0 ? '+' : ''}
                {(unqualifiedStats.safe.profitUnits ?? 0).toFixed(2)}u ·{' '}
                {(unqualifiedStats.safe.roiPct ?? 0).toFixed(1)}% ROI)
              </span>
              <span className="text-[#991B1B]">
                Daily 2.00:{' '}
                <strong>
                  {unqualifiedStats.daily2.won}-{unqualifiedStats.daily2.lost}
                </strong>{' '}
                ({(unqualifiedStats.daily2.profitUnits ?? 0) >= 0 ? '+' : ''}
                {(unqualifiedStats.daily2.profitUnits ?? 0).toFixed(2)}u ·{' '}
                {(unqualifiedStats.daily2.roiPct ?? 0).toFixed(1)}% ROI)
              </span>
            </div>
          </section>
        )}

      {/* Middle Row: Dual-Dot Calendar (left) + Selected Day Detail Card (right) */}
      <section className="rounded-xl border border-[#E5E9E7] bg-white p-5 shadow-sm">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Monthly Dual-Dot Calendar */}
          <div className="lg:col-span-6 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CalendarDays className="h-4 w-4 text-[#0F6B4B]" />
                <h3 className="text-[14.5px] font-bold text-[#111827]">
                  Dual-Dot Calendar
                </h3>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    if (viewMonth === 0) {
                      setViewMonth(11);
                      setViewYear((y) => y - 1);
                    } else {
                      setViewMonth((m) => m - 1);
                    }
                  }}
                  className="rounded-md border border-[#E5E9E7] p-1 text-[#64748B] hover:bg-[#F4F6F5] hover:text-[#111827]"
                  aria-label="Previous month"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                <span className="min-w-[108px] text-center text-[12.5px] font-semibold text-[#111827]">
                  {formatMonthYear(viewYear, viewMonth)}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    if (viewMonth === 11) {
                      setViewMonth(0);
                      setViewYear((y) => y + 1);
                    } else {
                      setViewMonth((m) => m + 1);
                    }
                  }}
                  className="rounded-md border border-[#E5E9E7] p-1 text-[#64748B] hover:bg-[#F4F6F5] hover:text-[#111827]"
                  aria-label="Next month"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1 text-center text-[10.5px] font-semibold text-[#64748B]">
              {WEEKDAYS.map((day) => (
                <div key={day} className="py-1">
                  {day}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1">
              {calendarCells.map((cell, idx) => {
                if (!cell.dateKey || !cell.dayNum) {
                  return <div key={`empty-${idx}`} className="h-10" />;
                }
                const isSelected = cell.dateKey === selectedDate;
                const isToday = cell.dateKey === todayKey;
                const safeStatus = cell.record?.safe?.status ?? null;
                const daily2Status = cell.record?.daily2?.status ?? null;

                return (
                  <button
                    key={cell.dateKey}
                    type="button"
                    onClick={() => setSelectedDate(cell.dateKey!)}
                    title={`${cell.dateKey} · Safe: ${safeStatus ?? 'Standby'} · Daily 2.00: ${daily2Status ?? 'Standby'}`}
                    className={`h-10 rounded-lg flex flex-col items-center justify-center gap-1 text-[11.5px] font-medium transition-colors ${
                      isSelected
                        ? 'bg-[#111827] text-white'
                        : isToday
                          ? 'bg-[#ECF7F2] text-[#0F6B4B] ring-1 ring-[#0F6B4B]/30 font-semibold'
                          : 'text-[#334155] hover:bg-[#F4F6F5]'
                    }`}
                  >
                    <span className="font-mono tabular-nums leading-none">
                      {cell.dayNum}
                    </span>
                    <span className="flex items-center gap-1 h-1.5">
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          !safeStatus
                            ? isSelected
                              ? 'bg-white/25'
                              : 'bg-transparent border border-[#E2E8F0]'
                            : getDualDotColorClass('safe', safeStatus)
                        }`}
                      />
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          !daily2Status
                            ? isSelected
                              ? 'bg-white/25'
                              : 'bg-transparent border border-[#E2E8F0]'
                            : getDualDotColorClass('daily2', daily2Status)
                        }`}
                      />
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5 pt-2 border-t border-[#F1F5F9] text-[10.5px] font-medium text-[#64748B]">
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-[#0F6B4B]" /> Safe Won
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-[#3730A3]" /> Daily 2.00 Won
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-[#DC2626]" /> Lost
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-[#D97706]" /> Pending
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full border border-[#CBD5E1]" /> Standby
              </span>
            </div>
          </div>

          {/* Selected Day Detail Card (Both Lanes Side-by-Side) */}
          <div className="lg:col-span-6 rounded-xl border border-[#E5E9E7] bg-[#FAFBFB] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h4 className="text-[14px] font-bold text-[#111827]">
                  {formatShortDate(selectedDate)}
                </h4>
                <p className="text-[11px] text-[#64748B]">
                  Side-by-side lane summary &amp; post-match notes
                </p>
              </div>
              {selectedDate === todayKey && (
                <span className="rounded-full bg-[#ECF7F2] px-2 py-0.5 text-[10.5px] font-semibold text-[#0F6B4B]">
                  Today
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <DayLaneDetailPanel
                lane="safe"
                title="Safe Anchor (1.30–1.40)"
                detail={selectedDayRecord?.safe ?? null}
              />
              <DayLaneDetailPanel
                lane="daily2"
                title="Daily 2.00 (1.90–2.15)"
                detail={selectedDayRecord?.daily2 ?? null}
              />
            </div>
          </div>
        </div>
      </section>

      {/* Insights Strip (Compact 4-Panel Breakdown Grid) */}
      <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* 1. Safe Anchor vs. Daily 2.00 Split */}
        <div className="rounded-xl border border-[#E5E9E7] bg-white p-4 shadow-sm space-y-3">
          <h3 className="text-[13px] font-bold text-[#111827]">
            Lane Comparison
          </h3>

          <div className="space-y-2.5 text-[12px]">
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[#0F6B4B]">Safe Anchor</span>
                <span className="font-mono font-bold text-[#0F6B4B] tabular-nums">
                  {laneBreakdown.safe.decided > 0
                    ? `${laneBreakdown.safe.pct.toFixed(0)}%`
                    : '—'}{' '}
                  <span className="font-normal text-[#94A3B8]">
                    ({laneBreakdown.safe.won}/{laneBreakdown.safe.decided})
                  </span>
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-[#ECF7F2] overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#0F6B4B]"
                  style={{ width: `${laneBreakdown.safe.pct}%` }}
                />
              </div>
              <div className="text-[10.5px] text-[#64748B]">
                Top league: {laneBreakdown.safe.topLeague}
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[#3730A3]">Daily 2.00</span>
                <span className="font-mono font-bold text-[#3730A3] tabular-nums">
                  {laneBreakdown.daily2.decided > 0
                    ? `${laneBreakdown.daily2.pct.toFixed(0)}%`
                    : '—'}{' '}
                  <span className="font-normal text-[#94A3B8]">
                    ({laneBreakdown.daily2.won}/{laneBreakdown.daily2.decided})
                  </span>
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-[#EEF2FF] overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#3730A3]"
                  style={{ width: `${laneBreakdown.daily2.pct}%` }}
                />
              </div>
              <div className="text-[10.5px] text-[#64748B]">
                Top market: {laneBreakdown.daily2.topMarket}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#F1F5F9] text-[11px]">
            <div className="rounded-md bg-[#ECF7F2] px-2 py-1">
              <div className="text-[#0F6B4B]">Safe Avg Odds</div>
              <div className="font-mono font-bold text-[#111827] tabular-nums">
                {safeStats.avgOddsLanded > 0
                  ? formatOddsBadge(safeStats.avgOddsLanded)
                  : '—'}
              </div>
            </div>
            <div className="rounded-md bg-[#EEF2FF] px-2 py-1">
              <div className="text-[#3730A3]">Daily Avg Odds</div>
              <div className="font-mono font-bold text-[#3730A3] tabular-nums">
                {daily2Stats.avgOddsLanded > 0
                  ? formatOddsBadge(daily2Stats.avgOddsLanded)
                  : '—'}
              </div>
            </div>
          </div>
        </div>

        {/* 2. Hit Rate & ROI by Market */}
        <div className="rounded-xl border border-[#E5E9E7] bg-white p-4 shadow-sm space-y-3">
          <h3 className="text-[13px] font-bold text-[#111827]">
            Market Accuracy &amp; ROI
          </h3>
          <div className="space-y-2.5 text-[12px]">
            {marketBreakdown.map((m) => (
              <div key={m.category} className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#334155] font-medium truncate">
                    {m.category}
                  </span>
                  <span className="font-mono font-bold text-[#111827] tabular-nums shrink-0 text-[11px]">
                    {m.decided > 0 ? `${m.pct.toFixed(0)}%` : '—'}{' '}
                    <span className="font-normal text-[#94A3B8]">
                      ({m.won}/{m.decided})
                    </span>
                    {m.decided > 0 && (
                      <span
                        className={`ml-1.5 font-semibold ${
                          m.roiPct > 0
                            ? 'text-[#15803D]'
                            : m.roiPct < 0
                              ? 'text-[#B91C1C]'
                              : 'text-[#64748B]'
                        }`}
                      >
                        {m.roiPct >= 0 ? '+' : ''}
                        {m.roiPct.toFixed(0)}%
                      </span>
                    )}
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-[#F1F5F9] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#0F6B4B]"
                    style={{ width: `${m.decided > 0 ? m.pct : 0}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* 3. Hit Rate by League */}
        <div className="rounded-xl border border-[#E5E9E7] bg-white p-4 shadow-sm space-y-3">
          <h3 className="text-[13px] font-bold text-[#111827]">
            Hit Rate by League
          </h3>
          {leagueBreakdown.length === 0 ? (
            <p className="text-[12px] text-[#64748B]">No settled leagues in range.</p>
          ) : (
            <div className="space-y-2.5 text-[12px]">
              {leagueBreakdown.slice(0, 4).map((lg, idx) => (
                <div key={lg.league} className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#334155] font-medium truncate">
                      {lg.league}
                    </span>
                    <span
                      className={`font-mono font-bold tabular-nums shrink-0 ${
                        idx === 0 && lg.pct >= 70
                          ? 'text-[#0F6B4B]'
                          : lg.pct < 55
                            ? 'text-[#B91C1C]'
                            : 'text-[#111827]'
                      }`}
                    >
                      {lg.decided > 0 ? `${lg.pct.toFixed(0)}%` : '—'}{' '}
                      <span className="font-normal text-[#94A3B8]">
                        ({lg.won}/{lg.decided})
                      </span>
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-[#F1F5F9] overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        lg.pct < 55 ? 'bg-[#DC2626]' : 'bg-[#3730A3]'
                      }`}
                      style={{ width: `${lg.decided > 0 ? lg.pct : 0}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 4. Hit Rate by Day of Week */}
        <div className="rounded-xl border border-[#E5E9E7] bg-white p-4 shadow-sm flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[13px] font-bold text-[#111827]">
              Day of Week Accuracy
            </h3>
            <BarChart3 className="h-3.5 w-3.5 text-[#64748B]" />
          </div>

          <div className="grid grid-cols-7 gap-1.5 items-end h-[88px] pt-2">
            {weekdayBreakdown.map((wd) => {
              const barPct = wd.decided > 0 ? Math.max(12, wd.pct) : 6;
              return (
                <div
                  key={wd.day}
                  title={`${wd.day}: ${wd.decided > 0 ? `${wd.pct.toFixed(0)}% (${wd.won}/${wd.decided})` : 'No picks'}`}
                  className="flex flex-col items-center justify-end gap-1 h-full"
                >
                  <span className="font-mono text-[9.5px] font-semibold text-[#475569] tabular-nums">
                    {wd.decided > 0 ? `${wd.pct.toFixed(0)}` : '—'}
                  </span>
                  <div className="w-full h-14 rounded-t bg-[#F1F5F9] flex items-end overflow-hidden">
                    <div
                      className={`w-full rounded-t transition-all ${
                        wd.decided === 0
                          ? 'bg-[#E2E8F0]'
                          : wd.day === 'Sat' || wd.day === 'Sun'
                            ? 'bg-[#3730A3]'
                            : 'bg-[#0F6B4B]'
                      }`}
                      style={{ height: `${barPct}%` }}
                    />
                  </div>
                  <span className="text-[10px] font-medium text-[#64748B]">
                    {wd.day.slice(0, 2)}
                  </span>
                </div>
              );
            })}
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-[#F1F5F9] text-[11px]">
            <span className="text-[#64748B]">
              Midweek:{' '}
              <strong className="font-mono text-[#0F6B4B] tabular-nums">
                {weekendAccuracy.midweek.decided > 0
                  ? `${weekendAccuracy.midweek.pct.toFixed(0)}%`
                  : '—'}
              </strong>
            </span>
            <span className="text-[#64748B]">
              Weekend:{' '}
              <strong className="font-mono text-[#3730A3] tabular-nums">
                {weekendAccuracy.weekend.decided > 0
                  ? `${weekendAccuracy.weekend.pct.toFixed(0)}%`
                  : '—'}
              </strong>
            </span>
          </div>
        </div>
      </section>

      {/* Past Picks Log */}
      <section className="rounded-xl border border-[#E5E9E7] bg-white shadow-sm overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5E9E7] px-5 py-3.5">
          <div>
            <h3 className="text-[15px] font-bold text-[#111827]">
              Past Picks Log
            </h3>
            <p className="text-[11.5px] text-[#64748B]">
              {filteredHistory.length} records matching current filters
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-[#94A3B8] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search match, market, reason..."
                className="w-48 sm:w-56 rounded-lg border border-[#E5E9E7] bg-white pl-8 pr-3 py-1.5 text-[12px] text-[#111827] placeholder-[#94A3B8] focus:border-[#0F6B4B] focus:outline-none"
              />
            </div>

            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E9E7] bg-white px-3 py-1.5 text-[12px] font-semibold text-[#334155] hover:bg-[#F4F6F5] whitespace-nowrap transition-colors"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-[12.5px] border-collapse">
            <thead>
              <tr className="border-b border-[#E5E9E7] bg-[#FAFBFB] text-[11px] font-semibold text-[#64748B]">
                <th className="py-2.5 px-4">Date</th>
                <th className="py-2.5 px-3">Lane</th>
                <th className="py-2.5 px-3">Match / Slip</th>
                <th className="py-2.5 px-3">Market</th>
                <th className="py-2.5 px-3 text-center">Odds</th>
                <th className="py-2.5 px-3">Result</th>
                <th className="py-2.5 px-4">Reason</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E9E7]">
              {filteredHistory.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="py-8 text-center text-[12.5px] text-[#64748B]"
                  >
                    No past picks match your current filters.
                  </td>
                </tr>
              ) : (
                filteredHistory.map((item) => (
                  <tr key={item.id} className="hover:bg-[#FAFBFB] transition-colors">
                    <td className="py-2.5 px-4 text-[11.5px] text-[#64748B] whitespace-nowrap font-mono tabular-nums">
                      {formatShortDate(item.dateIso)}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${
                          item.lane === 'safe'
                            ? 'bg-[#ECF7F2] text-[#0F6B4B]'
                            : 'bg-[#EEF2FF] text-[#3730A3]'
                        }`}
                      >
                        {item.lane === 'safe' ? 'Safe Anchor' : 'Daily 2.00'}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <div className="font-semibold text-[#111827]">
                        {item.matchOrSlip}
                      </div>
                      <div className="text-[10.5px] text-[#64748B]">
                        {item.league}
                        {item.score ? ` · FT ${item.score}` : ''}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-[#475569] whitespace-nowrap">
                      {item.market}
                    </td>
                    <td className="py-2.5 px-3 text-center whitespace-nowrap">
                      <div className="font-mono font-bold text-[#111827] tabular-nums">
                        {formatOddsBadge(item.odds)}
                      </div>
                      {(() => {
                        const u = computeHistoryUnits(item);
                        return (
                          <div
                            className={`font-mono text-[10px] font-semibold tabular-nums ${
                              u > 0
                                ? 'text-[#15803D]'
                                : u < 0
                                  ? 'text-[#B91C1C]'
                                  : 'text-[#64748B]'
                            }`}
                          >
                            {u >= 0 ? '+' : ''}
                            {u.toFixed(2)}u
                          </div>
                        );
                      })()}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${getStatusPillClass(
                          item.result
                        )}`}
                      >
                        {item.result}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-[11.5px] text-[#64748B] max-w-[260px]">
                      <div className="truncate" title={item.reason}>
                        {item.reason}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
