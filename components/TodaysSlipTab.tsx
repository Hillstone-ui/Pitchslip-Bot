'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  BarChart2,
  Bot,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  MinusCircle,
  ShieldCheck,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { buildMatchStatsPack } from '@/lib/pitch-stats';
import {
  bucketForIsoDate,
  computeCombinedOdds,
  dateForBucket,
  formatLocalKickoff,
  formatLongDate,
  formatMonthYear,
  formatOddsBadge,
  formatReadableChoice,
  formToString,
  getDualDotColorClass,
  getStatusPillClass,
  offsetIsoDate,
  todayIsoDate,
} from '@/lib/pitch-utils';
import type {
  CalendarLaneDetail,
  CalendarSummary,
  DateFilter,
  ExtraSlipSummary,
  ScannedMatchItem,
  SlipLane,
  SlipLeg,
  SlipStatus,
  UnqualifiedSlipSummary,
  WeeklyRolloutSummary,
} from '@/lib/pitch-types';
import { FormDots } from './FormDots';

interface TodaysSlipTabProps {
  selectedDateIso: string;
  onSelectDateIso: (iso: string) => void;
  timezoneOverride: string;
  isHydrated: boolean;
  fixtures: SlipLeg[];
  calendarDays: Record<string, CalendarSummary>;
  safeLegs: SlipLeg[];
  safeStatus: SlipStatus;
  daily2Legs: SlipLeg[];
  daily2Status: SlipStatus;
  weeklyRollout?: WeeklyRolloutSummary | null;
  extraSlips?: ExtraSlipSummary[];
  unqualifiedSlips?: {
    safe: UnqualifiedSlipSummary | null;
    daily2: UnqualifiedSlipSummary | null;
  } | null;
  scannedMatches?: ScannedMatchItem[];
  onSetLaneStatus: (lane: SlipLane, status: 'Won' | 'Lost' | 'Void') => void;
  onCopyLaneSlip: (lane: SlipLane, legs: SlipLeg[], dateIso: string) => void;
  onAskAiLane: (lane: SlipLane, legs: SlipLeg[]) => void;
  onAnalyzeMatch: (legId: string) => void;
  onSwapIntoLane: (
    lane: SlipLane,
    legId: string,
    bucket: DateFilter,
    replaceIndex?: number
  ) => void;
}

function LiveStatusBadge({ leg }: { leg: SlipLeg }) {
  const status = leg.matchStatus;
  const hasLive =
    status &&
    status !== 'NS' &&
    status !== 'TBD' &&
    (leg.liveScore || status === 'HT' || status === 'FT' || status === 'PST' || status === 'CANC');
  if (!hasLive) return null;

  const isInPlay = ['1H', 'HT', '2H', 'ET', 'BT', 'P', 'LIVE', 'INT'].includes(status);
  const timeText =
    status === 'HT'
      ? 'HT'
      : isInPlay && leg.elapsed
        ? `${status} ${leg.elapsed}'`
        : status;

  const outcome = leg.liveOutcome || 'pending';
  const badgeStyle =
    outcome === 'won'
      ? 'bg-[#DCFCE7] text-[#15803D]'
      : outcome === 'lost' || outcome === 'losing'
        ? 'bg-[#FEE2E2] text-[#B91C1C]'
        : outcome === 'winning'
          ? 'bg-[#ECF7F2] text-[#0F6B4B]'
          : 'bg-[#FEF3C7] text-[#B45309]';

  const outcomeLabel =
    outcome === 'winning'
      ? 'Winning'
      : outcome === 'losing'
        ? 'Losing'
        : outcome === 'won'
          ? 'Won'
          : outcome === 'lost'
            ? 'Lost'
            : outcome === 'void'
              ? 'Void'
              : '';

  return (
    <span
      className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums whitespace-nowrap ${badgeStyle}`}
    >
      {isInPlay && <span className="h-1.5 w-1.5 rounded-full bg-current animate-pulse" />}
      <span>{timeText}</span>
      {leg.liveScore && <span>· {leg.liveScore}</span>}
      {outcomeLabel && <span>· {outcomeLabel}</span>}
    </span>
  );
}

const WEEKDAYS_MINI = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

interface ActiveLaneCardProps {
  lane: SlipLane;
  title: string;
  rangeLabel: string;
  legs: SlipLeg[];
  status: SlipStatus;
  kickoffTz: string;
  historicalDetail: CalendarLaneDetail | null;
  isHistoricalView: boolean;
  onSetStatus: (status: 'Won' | 'Lost' | 'Void') => void;
  onCopy: () => void;
  onAskAi: () => void;
  onAnalyzeMatch: (legId: string) => void;
}

function CompactLaneCard({
  lane,
  title,
  rangeLabel,
  legs,
  status,
  kickoffTz,
  historicalDetail,
  isHistoricalView,
  onSetStatus,
  onCopy,
  onAskAi,
  onAnalyzeMatch,
}: ActiveLaneCardProps) {
  const [copied, setCopied] = useState(false);
  const [expandedLegId, setExpandedLegId] = useState<string | null>(null);
  const isSafe = lane === 'safe';
  const Icon = isSafe ? ShieldCheck : Sparkles;

  const topBarClass = isSafe ? 'border-t-[#0F6B4B]' : 'border-t-[#3730A3]';
  const badgeClass = isSafe
    ? 'bg-[#ECF7F2] text-[#0F6B4B]'
    : 'bg-[#EEF2FF] text-[#3730A3]';
  const oddsTextClass = isSafe ? 'text-[#0F6B4B]' : 'text-[#3730A3]';
  const oddsChipClass = isSafe
    ? 'bg-[#ECF7F2] text-[#0F6B4B]'
    : 'bg-[#EEF2FF] text-[#3730A3]';

  const combined = computeCombinedOdds(legs);
  const effectiveStatus: SlipStatus = isHistoricalView
    ? (historicalDetail?.status ?? 'Standby')
    : legs.length === 0
      ? 'Standby'
      : status;

  const headerOdds = isHistoricalView
    ? historicalDetail
      ? formatOddsBadge(historicalDetail.odds)
      : '—'
    : legs.length > 0
      ? formatOddsBadge(combined)
      : '—';

  return (
    <section
      className={`rounded-xl border border-[#E5E9E7] border-t-[3px] ${topBarClass} bg-white shadow-sm flex flex-col`}
    >
      {/* Tight 1-Row Header */}
      <div className="flex items-center justify-between gap-2 border-b border-[#E5E9E7] px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[12px] font-semibold whitespace-nowrap ${badgeClass}`}
          >
            <Icon className="h-3.5 w-3.5" aria-hidden="true" />
            {title}
          </span>
          <span className="hidden sm:inline text-[11px] text-[#64748B] whitespace-nowrap">
            {rangeLabel}
          </span>
          <span
            className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${getStatusPillClass(
              effectiveStatus
            )}`}
          >
            {effectiveStatus}
          </span>
        </div>

        <span
          className={`shrink-0 rounded-md px-2 py-0.5 font-mono text-[14px] font-bold leading-tight tabular-nums ${oddsChipClass}`}
        >
          {headerOdds}
        </span>
      </div>

      {/* Legs or Historical Outcome */}
      {isHistoricalView ? (
        historicalDetail ? (
          <div className="flex-1 px-4 py-3.5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                <span className="text-[14px] font-bold text-[#111827] leading-snug">
                  {historicalDetail.matchOrSlip}
                </span>
              </div>
              {historicalDetail.score && (
                <span className="rounded bg-[#F4F6F5] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#111827] tabular-nums">
                  FT {historicalDetail.score}
                </span>
              )}
            </div>
            <div className="text-[12px] text-[#64748B]">
              <span className="font-medium text-[#334155]">
                {historicalDetail.market}
              </span>{' '}
              · {historicalDetail.league}
            </div>
            <p className="text-[12px] text-[#475569] leading-relaxed">
              <strong className="text-[#111827]">Pick reason:</strong>{' '}
              {historicalDetail.reason}
            </p>
            {historicalDetail.outcomeNote && (
              <p className="text-[12px] text-[#64748B] leading-relaxed">
                <strong className="text-[#334155]">Outcome:</strong>{' '}
                {historicalDetail.outcomeNote}
              </p>
            )}
          </div>
        ) : (
          <div className="flex-1 px-4 py-6 text-center">
            <p className="text-[13px] font-semibold text-[#334155]">
              Standby — No Qualified Slip
            </p>
            <p className="mt-0.5 text-[12px] text-[#64748B]">
              Skipped this lane because no fixture met criteria.
            </p>
          </div>
        )
      ) : legs.length === 0 ? (
        <div className="flex-1 px-4 py-6 text-center">
          <p className="text-[13px] font-semibold text-[#111827]">
            Standby — no qualified picks met criteria today
          </p>
          <p className="mt-0.5 text-[12px] text-[#64748B]">
            Missed slots roll into this week’s carryover pool for stronger days.
          </p>
        </div>
      ) : (
        <div className="flex-1 divide-y divide-[#E5E9E7]">
          {legs.map((leg) => (
            <article
              key={leg.id}
              className="px-4 py-2.5 space-y-1 hover:bg-[#F8FAF9] transition-colors"
            >
              {/* Line 1: Match · League · Division · Kickoff · Pick & Odds pill */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 min-w-0">
                  <button
                    type="button"
                    onClick={() => onAnalyzeMatch(leg.id)}
                    className="text-left text-[13.5px] font-bold text-[#111827] hover:underline leading-snug truncate"
                  >
                    {leg.homeTeam} vs {leg.awayTeam}
                  </button>
                  <span className="text-[#CBD5E1] text-[11px]">·</span>
                  <span className="text-[11.5px] text-[#64748B] whitespace-nowrap">
                    {leg.league}
                  </span>
                  <span className="inline-flex items-center gap-0.5 font-mono text-[11px] text-[#64748B] tabular-nums whitespace-nowrap">
                    <Clock className="h-2.5 w-2.5" aria-hidden="true" />
                    {formatLocalKickoff(leg.kickoffUtc, kickoffTz)}
                  </span>
                  <LiveStatusBadge leg={leg} />
                </div>

                <span
                  className={`shrink-0 rounded-md px-2 py-0.5 font-mono text-[11.5px] font-bold tabular-nums whitespace-nowrap ${oddsChipClass}`}
                >
                  {formatReadableChoice(leg)} @ {formatOddsBadge(leg.odds)}
                </span>
              </div>

              {/* Line 2: Mini rank/form + concise 1-line reason + compact Stats toggle */}
              <div className="flex items-center justify-between gap-2 text-[11.5px] text-[#64748B] min-w-0">
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <span className="shrink-0 font-mono text-[10.5px] font-medium text-[#475569] tabular-nums">
                    {leg.homeRank || '—'} · {formToString(leg.homeForm)}
                  </span>
                  <span className="text-[#CBD5E1]">|</span>
                  <span className={`truncate ${oddsTextClass === 'text-[#0F6B4B]' ? 'text-[#475569]' : 'text-[#475569]'}`}>
                    {leg.reason}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    setExpandedLegId((curr) => (curr === leg.id ? null : leg.id))
                  }
                  aria-expanded={expandedLegId === leg.id}
                  className="shrink-0 inline-flex items-center gap-1 rounded border border-[#E5E9E7] bg-[#FAFBFB] px-1.5 py-0.5 text-[10px] font-semibold text-[#475569] hover:bg-[#ECF7F2] hover:text-[#0F6B4B] transition-colors"
                >
                  <BarChart2 className="h-2.5 w-2.5" />
                  Stats
                  <ChevronDown
                    className={`h-2.5 w-2.5 transition-transform ${
                      expandedLegId === leg.id ? 'rotate-180' : ''
                    }`}
                  />
                </button>
              </div>

              {(typeof leg.edgePct === 'number' ||
                typeof leg.bookmakersCount === 'number' ||
                leg.aiVerdict) && (
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[10.5px]">
                  <span className="rounded bg-[#F1F5F9] px-1.5 py-0.5 font-mono font-semibold text-[#334155] tabular-nums">
                    Conf {leg.confidencePct}%
                  </span>
                  {typeof leg.edgePct === 'number' && (
                    <span
                      className={`rounded px-1.5 py-0.5 font-mono font-semibold tabular-nums ${
                        leg.edgePct >= 0
                          ? 'bg-[#DCFCE7] text-[#15803D]'
                          : 'bg-[#FEF3C7] text-[#B45309]'
                      }`}
                    >
                      Edge {leg.edgePct >= 0 ? '+' : ''}
                      {leg.edgePct.toFixed(1)}%
                    </span>
                  )}
                  {typeof leg.bookmakersCount === 'number' && (
                    <span className="rounded bg-[#F1F5F9] px-1.5 py-0.5 font-mono text-[#64748B] tabular-nums">
                      {leg.bookmakersCount} books
                    </span>
                  )}
                  {leg.aiVerdict && (
                    <span
                      title={leg.aiNote || leg.aiVerdict}
                      className={`rounded px-1.5 py-0.5 font-semibold ${
                        leg.aiVerdict === 'APPROVE'
                          ? 'bg-[#ECF7F2] text-[#0F6B4B]'
                          : 'bg-[#FEF3C7] text-[#B45309]'
                      }`}
                    >
                      AI: {leg.aiVerdict}
                    </span>
                  )}
                </div>
              )}

              {/* Collapsible Quick Match Stats Strip */}
              {expandedLegId === leg.id && (() => {
                const quick = buildMatchStatsPack(leg);
                return (
                  <div className="mt-2 rounded-lg border border-[#E5E9E7] bg-[#FAFBFB] p-2.5 space-y-2 text-[10.5px]">
                    <div className="space-y-1">
                      <div className="flex items-center justify-between font-semibold">
                        <span className="text-[#0F6B4B]">
                          H {quick.winProb.home}%
                        </span>
                        <span className="text-[#64748B]">
                          D {quick.winProb.draw}%
                        </span>
                        <span className="text-[#3730A3]">
                          A {quick.winProb.away}%
                        </span>
                      </div>
                      <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-[#E2E8F0]">
                        <div
                          className="bg-[#0F6B4B]"
                          style={{ width: `${quick.winProb.home}%` }}
                        />
                        <div
                          className="bg-[#CBD5E1]"
                          style={{ width: `${quick.winProb.draw}%` }}
                        />
                        <div
                          className="bg-[#3730A3]"
                          style={{ width: `${quick.winProb.away}%` }}
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[#475569]">
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 font-mono tabular-nums">
                        <span>
                          H2H{' '}
                          <strong className="text-[#111827]">
                            {quick.h2h.homeWins}-{quick.h2h.draws}-{quick.h2h.awayWins}
                          </strong>
                        </span>
                        <span>
                          O1.5{' '}
                          <strong className="text-[#0F6B4B]">
                            {quick.quickBadges.homeO15Pct}%/{quick.quickBadges.awayO15Pct}%
                          </strong>
                        </span>
                        <span>
                          BTTS{' '}
                          <strong className="text-[#3730A3]">
                            {quick.quickBadges.homeBttsPct}%/{quick.quickBadges.awayBttsPct}%
                          </strong>
                        </span>
                        <span>
                          Pos{' '}
                          <strong className="text-[#111827]">
                            #{quick.quickBadges.homePos} v #{quick.quickBadges.awayPos}
                          </strong>
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => onAnalyzeMatch(leg.id)}
                        className="font-sans font-semibold text-[#0F6B4B] hover:underline whitespace-nowrap"
                      >
                        Full Table &amp; H2H →
                      </button>
                    </div>
                  </div>
                );
              })()}
            </article>
          ))}
        </div>
      )}

      {/* Slim Footer Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E5E9E7] px-4 py-2 bg-[#FAFBFB] rounded-b-xl">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={isHistoricalView || legs.length === 0}
            onClick={() => {
              onCopy();
              setCopied(true);
              window.setTimeout(() => setCopied(false), 1600);
            }}
            className="inline-flex items-center gap-1 rounded-md border border-[#E5E9E7] bg-white px-2.5 py-1 text-[11px] font-medium text-[#334155] hover:bg-[#F4F6F5] disabled:opacity-40 transition-colors whitespace-nowrap"
          >
            {copied ? (
              <Check className="h-3 w-3 text-[#15803D]" />
            ) : (
              <Copy className="h-3 w-3 text-[#64748B]" />
            )}
            {copied ? 'Copied' : 'Copy Slip'}
          </button>
          <button
            type="button"
            disabled={isHistoricalView || legs.length === 0}
            onClick={onAskAi}
            className="inline-flex items-center gap-1 rounded-md border border-[#E5E9E7] bg-white px-2.5 py-1 text-[11px] font-medium text-[#334155] hover:bg-[#F4F6F5] disabled:opacity-40 transition-colors whitespace-nowrap"
          >
            <Bot className="h-3 w-3 text-[#3730A3]" />
            Ask AI
          </button>
        </div>

        {!isHistoricalView && (
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={legs.length === 0}
              onClick={() => onSetStatus('Won')}
              className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-semibold transition-colors disabled:opacity-40 ${
                status === 'Won'
                  ? 'bg-[#15803D] text-white'
                  : 'bg-[#DCFCE7] text-[#15803D] hover:bg-[#BBF7D0]'
              }`}
            >
              <CheckCircle2 className="h-3 w-3" />
              Won
            </button>
            <button
              type="button"
              disabled={legs.length === 0}
              onClick={() => onSetStatus('Lost')}
              className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-semibold transition-colors disabled:opacity-40 ${
                status === 'Lost'
                  ? 'bg-[#B91C1C] text-white'
                  : 'bg-[#FEE2E2] text-[#B91C1C] hover:bg-[#FECACA]'
              }`}
            >
              <XCircle className="h-3 w-3" />
              Lost
            </button>
            <button
              type="button"
              disabled={legs.length === 0}
              onClick={() => onSetStatus('Void')}
              className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-semibold transition-colors disabled:opacity-40 ${
                status === 'Void'
                  ? 'bg-[#475569] text-white'
                  : 'bg-[#F1F5F9] text-[#475569] hover:bg-[#E2E8F0]'
              }`}
            >
              <MinusCircle className="h-3 w-3" />
              Void
            </button>
          </div>
        )}
      </div>
    </section>
  );
}

export function TodaysSlipTab({
  selectedDateIso,
  onSelectDateIso,
  timezoneOverride,
  isHydrated,
  fixtures,
  calendarDays,
  safeLegs,
  safeStatus,
  daily2Legs,
  daily2Status,
  weeklyRollout,
  extraSlips,
  unqualifiedSlips,
  scannedMatches,
  onSetLaneStatus,
  onCopyLaneSlip,
  onAskAiLane,
  onAnalyzeMatch,
  onSwapIntoLane,
}: TodaysSlipTabProps) {
  const [swapTarget, setSwapTarget] = useState<SlipLane>('safe');
  const [replaceSlot, setReplaceSlot] = useState<0 | 1>(1);
  const [scannedOpen, setScannedOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerYear, setPickerYear] = useState(() => Number(selectedDateIso.slice(0, 4)) || new Date().getUTCFullYear());
  const [pickerMonth, setPickerMonth] = useState(() => (Number(selectedDateIso.slice(5, 7)) || new Date().getUTCMonth() + 1) - 1);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  const kickoffTz = isHydrated ? timezoneOverride : 'UTC';
  const activeBucket = bucketForIsoDate(selectedDateIso);
  const isHistoricalView = activeBucket === null;
  const calDay = calendarDays[selectedDateIso] ?? null;

  const todayIso = todayIsoDate();
  const yesterdayIso = offsetIsoDate(-1);
  const tomorrowIso = offsetIsoDate(1);
  const upcomingIso = offsetIsoDate(2);

  useEffect(() => {
    if (!pickerOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setPickerOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPickerOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [pickerOpen]);

  const pickerCells = useMemo(() => {
    const first = new Date(Date.UTC(pickerYear, pickerMonth, 1));
    const daysInMonth = new Date(Date.UTC(pickerYear, pickerMonth + 1, 0)).getUTCDate();
    const startOffset = (first.getUTCDay() + 6) % 7;

    const cells: Array<{
      dateKey: string | null;
      dayNum: number | null;
      safeStatus: SlipStatus | null;
      daily2Status: SlipStatus | null;
    }> = [];

    for (let i = 0; i < startOffset; i++) {
      cells.push({ dateKey: null, dayNum: null, safeStatus: null, daily2Status: null });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const key = `${pickerYear}-${String(pickerMonth + 1).padStart(2, '0')}-${String(
        d
      ).padStart(2, '0')}`;
      const record = calendarDays[key];
      const isFutureActive = key === tomorrowIso || key === upcomingIso;
      cells.push({
        dateKey: key,
        dayNum: d,
        safeStatus: record?.safe?.status ?? (isFutureActive ? 'Pending' : null),
        daily2Status: record?.daily2?.status ?? (isFutureActive ? 'Pending' : null),
      });
    }
    return cells;
  }, [pickerYear, pickerMonth, calendarDays, tomorrowIso, upcomingIso]);

  const tableBucket: DateFilter = activeBucket ?? 'Today';
  const backupFixtures = useMemo(() => {
    const activeIds =
      activeBucket !== null
        ? new Set([
            ...safeLegs.map((l) => l.id),
            ...daily2Legs.map((l) => l.id),
          ])
        : new Set<string>();
    return fixtures
      .filter((f) => f.dateBucket === tableBucket && !activeIds.has(f.id))
      .slice(0, 5);
  }, [fixtures, activeBucket, safeLegs, daily2Legs, tableBucket]);

  const dateTag =
    selectedDateIso === todayIso
      ? 'Today'
      : selectedDateIso === yesterdayIso
        ? 'Yesterday'
        : selectedDateIso === tomorrowIso
          ? 'Tomorrow'
          : activeBucket === 'Upcoming'
            ? 'Upcoming'
            : 'Archive';

  return (
    <div className="space-y-4">
      {/* Clickable Date Selector Headline */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="relative" ref={popoverRef}>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setPickerOpen((v) => !v)}
              className="group inline-flex items-center gap-2 rounded-lg px-1.5 py-0.5 -ml-1.5 text-[21px] font-bold tracking-tight text-[#111827] hover:bg-white hover:shadow-sm transition-all"
              aria-expanded={pickerOpen}
              aria-haspopup="dialog"
            >
              <span>{formatLongDate(selectedDateIso)}</span>
              <ChevronDown
                className={`h-4 w-4 text-[#64748B] transition-transform ${
                  pickerOpen ? 'rotate-180 text-[#0F6B4B]' : 'group-hover:text-[#111827]'
                }`}
              />
            </button>
            <span
              className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                dateTag === 'Today'
                  ? 'bg-[#ECF7F2] text-[#0F6B4B]'
                  : dateTag === 'Archive'
                    ? 'bg-[#F1F5F9] text-[#475569]'
                    : 'bg-[#EEF2FF] text-[#3730A3]'
              }`}
            >
              {dateTag}
            </span>
          </div>

          {/* Compact Popover Calendar Picker */}
          {pickerOpen && (
            <div
              role="dialog"
              aria-label="Select slip date"
              className="absolute left-0 top-full mt-2 z-40 w-[290px] rounded-xl border border-[#E5E9E7] bg-white p-3.5 shadow-lg space-y-3"
            >
              {/* Quick Jump Chips */}
              <div className="flex items-center gap-1.5">
                {[
                  { label: 'Yesterday', iso: yesterdayIso },
                  { label: 'Today', iso: todayIso },
                  { label: 'Tomorrow', iso: tomorrowIso },
                ].map((chip) => (
                  <button
                    key={chip.label}
                    type="button"
                    onClick={() => {
                      onSelectDateIso(chip.iso);
                      setPickerOpen(false);
                    }}
                    className={`flex-1 rounded-md px-2 py-1 text-[11px] font-semibold transition-colors ${
                      selectedDateIso === chip.iso
                        ? 'bg-[#0F6B4B] text-white'
                        : 'bg-[#F4F6F5] text-[#334155] hover:bg-[#E5E9E7]'
                    }`}
                  >
                    {chip.label}
                  </button>
                ))}
              </div>

              {/* Month Header */}
              <div className="flex items-center justify-between pt-1">
                <button
                  type="button"
                  onClick={() => {
                    if (pickerMonth === 0) {
                      setPickerMonth(11);
                      setPickerYear((y) => y - 1);
                    } else {
                      setPickerMonth((m) => m - 1);
                    }
                  }}
                  className="rounded p-1 text-[#64748B] hover:bg-[#F4F6F5] hover:text-[#111827]"
                  aria-label="Previous month"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                <span className="text-[12px] font-bold text-[#111827]">
                  {formatMonthYear(pickerYear, pickerMonth)}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    if (pickerMonth === 11) {
                      setPickerMonth(0);
                      setPickerYear((y) => y + 1);
                    } else {
                      setPickerMonth((m) => m + 1);
                    }
                  }}
                  className="rounded p-1 text-[#64748B] hover:bg-[#F4F6F5] hover:text-[#111827]"
                  aria-label="Next month"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>

              {/* Mini Weekday Grid */}
              <div className="grid grid-cols-7 gap-0.5 text-center text-[10px] font-semibold text-[#94A3B8]">
                {WEEKDAYS_MINI.map((w, i) => (
                  <div key={`${w}-${i}`} className="py-0.5">
                    {w}
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-7 gap-1">
                {pickerCells.map((cell, idx) => {
                  if (!cell.dateKey || !cell.dayNum) {
                    return <div key={`empty-${idx}`} className="h-8" />;
                  }
                  const isSelected = cell.dateKey === selectedDateIso;
                  const isToday = cell.dateKey === todayIso;
                  return (
                    <button
                      key={cell.dateKey}
                      type="button"
                      onClick={() => {
                        onSelectDateIso(cell.dateKey!);
                        setPickerOpen(false);
                      }}
                      className={`h-8 rounded-md flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors ${
                        isSelected
                          ? 'bg-[#111827] text-white'
                          : isToday
                            ? 'bg-[#ECF7F2] text-[#0F6B4B] font-bold'
                            : 'text-[#334155] hover:bg-[#F4F6F5]'
                      }`}
                    >
                      <span className="font-mono tabular-nums leading-none">
                        {cell.dayNum}
                      </span>
                      <span className="flex items-center gap-0.5 h-1">
                        {cell.safeStatus && (
                          <span
                            className={`h-1 w-1 rounded-full ${
                              isSelected
                                ? 'bg-[#6EE7B7]'
                                : getDualDotColorClass('safe', cell.safeStatus)
                            }`}
                          />
                        )}
                        {cell.daily2Status && (
                          <span
                            className={`h-1 w-1 rounded-full ${
                              isSelected
                                ? 'bg-[#A5B4FC]'
                                : getDualDotColorClass('daily2', cell.daily2Status)
                            }`}
                          />
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center justify-between pt-1.5 border-t border-[#E5E9E7] text-[10px] text-[#64748B]">
                <span className="inline-flex items-center gap-1">
                  <Calendar className="h-3 w-3" /> Dots = Safe / Daily 2.00
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onSelectDateIso(dateForBucket('Upcoming'));
                    setPickerOpen(false);
                  }}
                  className="font-semibold text-[#3730A3] hover:underline"
                >
                  Upcoming
                </button>
              </div>
            </div>
          )}
        </div>

        <p className="text-[12px] text-[#64748B]">
          Kickoffs in {timezoneOverride || 'local time'}
        </p>
      </div>

      {/* Compact Dual-Lane Hero Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
        <CompactLaneCard
          lane="safe"
          title="Safe Anchor"
          rangeLabel="1.30–1.40"
          legs={safeLegs}
          status={safeStatus}
          kickoffTz={kickoffTz}
          historicalDetail={calDay?.safe ?? null}
          isHistoricalView={isHistoricalView}
          onSetStatus={(s) => onSetLaneStatus('safe', s)}
          onCopy={() => onCopyLaneSlip('safe', safeLegs, selectedDateIso)}
          onAskAi={() => onAskAiLane('safe', safeLegs)}
          onAnalyzeMatch={onAnalyzeMatch}
        />

        <CompactLaneCard
          lane="daily2"
          title="Daily 2.00"
          rangeLabel="1.90–2.15"
          legs={daily2Legs}
          status={daily2Status}
          kickoffTz={kickoffTz}
          historicalDetail={calDay?.daily2 ?? null}
          isHistoricalView={isHistoricalView}
          onSetStatus={(s) => onSetLaneStatus('daily2', s)}
          onCopy={() => onCopyLaneSlip('daily2', daily2Legs, selectedDateIso)}
          onAskAi={() => onAskAiLane('daily2', daily2Legs)}
          onAnalyzeMatch={onAnalyzeMatch}
        />
      </div>

      {/* Red Warning Box — ONLY shown when BOTH lanes have zero qualified slips today */}
      {activeBucket === 'Today' &&
        safeLegs.length === 0 &&
        daily2Legs.length === 0 &&
        (!extraSlips || extraSlips.length === 0) &&
        (unqualifiedSlips?.safe || unqualifiedSlips?.daily2) && (
          <section className="rounded-xl border-2 border-[#DC2626]/50 bg-[#FEF2F2] p-4 shadow-sm space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="flex items-start gap-2.5">
                <span className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#FEE2E2] text-[#B91C1C]">
                  <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <h3 className="text-[14px] font-bold text-[#991B1B]">
                    NOT QUALIFIED · HIGH RISK FALLBACK
                  </h3>
                  <p className="text-[12px] text-[#B91C1C]">
                    Zero qualified slips met today’s strict rules. Shown for visibility only — paper-tracked separately and excluded from official Hit Rate, ROI, and Weekly Rollout.
                  </p>
                </div>
              </div>
              <span className="rounded-full bg-[#DC2626] px-2.5 py-0.5 text-[10.5px] font-bold text-white whitespace-nowrap">
                Risky / Skip Advised
              </span>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              {(['safe', 'daily2'] as SlipLane[]).map((lane) => {
                const slip = unqualifiedSlips?.[lane];
                const label =
                  lane === 'safe'
                    ? 'Safe Anchor Range (1.30–1.40)'
                    : 'Daily 2.00 Range (1.90–2.15)';
                if (!slip) {
                  return (
                    <div
                      key={lane}
                      className="rounded-lg border border-dashed border-[#FCA5A5] bg-white/75 p-3 text-[12px] text-[#991B1B]"
                    >
                      <div className="font-bold">{label}</div>
                      <p className="mt-0.5 text-[11.5px] text-[#B91C1C]">
                        No extra fixture with odds available for this fallback slot.
                      </p>
                    </div>
                  );
                }
                return (
                  <div
                    key={lane}
                    className="rounded-lg border border-[#FCA5A5] bg-white p-3.5 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="rounded-full bg-[#FEE2E2] px-2 py-0.5 text-[10.5px] font-bold text-[#B91C1C]">
                        {label}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${getStatusPillClass(
                            slip.status
                          )}`}
                        >
                          {slip.status}
                        </span>
                        <span className="font-mono text-[13px] font-bold text-[#991B1B] tabular-nums">
                          @ {formatOddsBadge(slip.combinedOdds)}
                        </span>
                      </div>
                    </div>

                    <div className="divide-y divide-[#FEE2E2]">
                      {slip.legs.map((leg) => (
                        <div key={leg.id} className="py-1.5 space-y-1">
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <button
                              type="button"
                              onClick={() => onAnalyzeMatch(leg.id)}
                              className="text-left text-[13px] font-bold text-[#111827] hover:underline"
                            >
                              {leg.homeTeam} vs {leg.awayTeam}
                            </button>
                            <div className="flex items-center gap-1.5">
                              <LiveStatusBadge leg={leg} />
                              <span className="rounded bg-[#FEE2E2] px-2 py-0.5 font-mono text-[11px] font-bold text-[#991B1B] tabular-nums">
                                {formatReadableChoice(leg)} @ {formatOddsBadge(leg.odds)}
                              </span>
                            </div>
                          </div>
                          <div className="text-[11px] text-[#64748B]">
                            {leg.league} · {formatLocalKickoff(leg.kickoffUtc, kickoffTz)} · {leg.reason}
                          </div>
                        </div>
                      ))}
                    </div>

                    {slip.failedRules.length > 0 && (
                      <div className="rounded-md bg-[#FEF2F2] px-2.5 py-1.5 text-[11px] text-[#991B1B]">
                        <strong>Failed rule(s):</strong> {slip.failedRules.join(' · ')}
                      </div>
                    )}
                    {slip.aiNote && (
                      <div className="text-[11px] text-[#7F1D1D]">
                        <strong>AI ({slip.aiVerdict}):</strong> {slip.aiNote}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}

      {/* Weekly Rollout Progress & Carryover Bonus Slips (Live Only When Present) */}
      {(weeklyRollout || (extraSlips && extraSlips.length > 0)) && activeBucket === 'Today' && (
        <section className="rounded-xl border border-[#E5E9E7] bg-white px-4 py-3 shadow-sm space-y-2.5">
          {weeklyRollout && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
              <div className="font-semibold text-[#111827]">
                Weekly Rollout ({weeklyRollout.weekKey})
              </div>
              <div className="flex flex-wrap items-center gap-3 font-mono text-[11.5px] tabular-nums">
                <span className="text-[#0F6B4B]">
                  Safe <strong>{weeklyRollout.safePlaced}/{weeklyRollout.safeTarget}</strong>
                  {weeklyRollout.safeCarryoverOpen > 0
                    ? ` (${weeklyRollout.safeCarryoverOpen} open)`
                    : ''}
                </span>
                <span className="text-[#3730A3]">
                  Daily 2.00 <strong>{weeklyRollout.daily2Placed}/{weeklyRollout.daily2Target}</strong>
                  {weeklyRollout.daily2CarryoverOpen > 0
                    ? ` (${weeklyRollout.daily2CarryoverOpen} open)`
                    : ''}
                </span>
              </div>
            </div>
          )}

          {extraSlips && extraSlips.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-[#F1F5F9]">
              {extraSlips.map((es) => (
                <div
                  key={es.id}
                  className="rounded-lg border border-[#E5E9E7] bg-[#FAFBFB] p-3 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${
                        es.lane === 'safe'
                          ? 'bg-[#ECF7F2] text-[#0F6B4B]'
                          : 'bg-[#EEF2FF] text-[#3730A3]'
                      }`}
                    >
                      {es.lane === 'safe' ? 'Safe Anchor' : 'Daily 2.00'} · Carryover
                    </span>
                    <span className="font-mono text-[12px] font-bold text-[#111827] tabular-nums">
                      @ {formatOddsBadge(es.combinedOdds)}
                    </span>
                  </div>
                  {es.legs.map((l) => (
                    <div key={l.id} className="flex items-center justify-between gap-2 text-[11.5px]">
                      <button
                        type="button"
                        onClick={() => onAnalyzeMatch(l.id)}
                        className="font-semibold text-[#111827] hover:underline truncate text-left"
                      >
                        {l.homeTeam} vs {l.awayTeam}
                      </button>
                      <span className="font-mono text-[11px] font-semibold text-[#475569] shrink-0">
                        {formatReadableChoice(l)} @ {formatOddsBadge(l.odds)}
                      </span>
                    </div>
                  ))}
                  {es.aiNote && (
                    <p className="text-[11px] text-[#64748B]">
                      <strong className="text-[#334155]">AI ({es.aiVerdict}):</strong> {es.aiNote}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Compact Backup & Slate Table (Starts Above the Fold) */}
      <section className="rounded-xl border border-[#E5E9E7] bg-white shadow-sm overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E9E7] px-4 py-2.5 bg-[#FAFBFB]">
          <div className="flex items-center gap-2">
            <h3 className="text-[14px] font-bold text-[#111827] tracking-tight">
              Backup &amp; Slate Options
            </h3>
            <span className="text-[12px] text-[#64748B]">
              {tableBucket} · {backupFixtures.length} fixtures
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center rounded-lg border border-[#E5E9E7] bg-white p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setSwapTarget('safe')}
                className={`rounded-md px-2.5 py-0.5 font-semibold transition-colors whitespace-nowrap ${
                  swapTarget === 'safe'
                    ? 'bg-[#ECF7F2] text-[#0F6B4B]'
                    : 'text-[#64748B] hover:text-[#111827]'
                }`}
              >
                Swap → Safe Anchor
              </button>
              <button
                type="button"
                onClick={() => setSwapTarget('daily2')}
                className={`rounded-md px-2.5 py-0.5 font-semibold transition-colors whitespace-nowrap ${
                  swapTarget === 'daily2'
                    ? 'bg-[#EEF2FF] text-[#3730A3]'
                    : 'text-[#64748B] hover:text-[#111827]'
                }`}
              >
                Swap → Daily 2.00
              </button>
            </div>

            {(() => {
              const targetLegs = swapTarget === 'safe' ? safeLegs : daily2Legs;
              if (targetLegs.length < 2) return null;
              return (
                <div className="inline-flex items-center gap-1 rounded-lg border border-[#E5E9E7] bg-white p-0.5 text-[10.5px]">
                  <span className="pl-1.5 pr-0.5 font-medium text-[#64748B]">
                    Replace:
                  </span>
                  {[0, 1].map((idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setReplaceSlot(idx as 0 | 1)}
                      className={`rounded-md px-2 py-0.5 font-semibold transition-colors whitespace-nowrap max-w-[110px] truncate ${
                        replaceSlot === idx
                          ? 'bg-[#111827] text-white'
                          : 'text-[#475569] hover:bg-[#F4F6F5]'
                      }`}
                      title={`Replace ${targetLegs[idx].homeTeam} vs ${targetLegs[idx].awayTeam}`}
                    >
                      #{idx + 1} {targetLegs[idx].homeTeam}
                    </button>
                  ))}
                </div>
              );
            })()}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-[12.5px] border-collapse">
            <thead>
              <tr className="border-b border-[#E5E9E7] bg-white text-[11px] font-semibold text-[#64748B]">
                <th className="py-2 px-4">Match</th>
                <th className="py-2 px-3">League</th>
                <th className="py-2 px-3">Kickoff</th>
                <th className="py-2 px-3">Market &amp; Pick</th>
                <th className="py-2 px-3 text-center">Odds</th>
                <th className="py-2 px-3">Form</th>
                <th className="py-2 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E9E7]">
              {backupFixtures.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="py-6 text-center text-[12.5px] text-[#64748B]"
                  >
                    No backup fixtures remaining for this day.
                  </td>
                </tr>
              ) : (
                backupFixtures.map((leg) => (
                  <tr
                    key={leg.id}
                    className="hover:bg-[#F8FAF9] transition-colors"
                  >
                    <td className="py-2 px-4 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onAnalyzeMatch(leg.id)}
                        className="font-bold text-[#111827] hover:underline text-left"
                      >
                        {leg.homeTeam} vs {leg.awayTeam}
                      </button>
                      <span className="ml-1.5 font-mono text-[10.5px] text-[#94A3B8]">
                        {leg.homeRank || '—'} v {leg.awayRank || '—'}
                      </span>
                    </td>
                    <td className="py-2 px-3 text-[#475569] whitespace-nowrap">
                      {leg.league}
                    </td>
                    <td className="py-2 px-3 font-mono text-[11.5px] text-[#64748B] tabular-nums whitespace-nowrap">
                      {formatLocalKickoff(leg.kickoffUtc, kickoffTz)}
                    </td>
                    <td className="py-2 px-3 font-medium text-[#334155] whitespace-nowrap">
                      {leg.market}
                    </td>
                    <td className="py-2 px-3 text-center whitespace-nowrap">
                      <span className="inline-block rounded bg-[#F4F6F5] px-2 py-0.5 font-mono text-[12px] font-bold text-[#111827] tabular-nums">
                        {formatOddsBadge(leg.odds)}
                      </span>
                    </td>
                    <td className="py-2 px-3 whitespace-nowrap">
                      <FormDots form={leg.homeForm} />
                    </td>
                    <td className="py-2 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() =>
                          onSwapIntoLane(swapTarget, leg.id, tableBucket, replaceSlot)
                        }
                        className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                          swapTarget === 'safe'
                            ? 'border-[#0F6B4B]/25 bg-[#ECF7F2] text-[#0F6B4B] hover:bg-[#D8EFE5]'
                            : 'border-[#3730A3]/25 bg-[#EEF2FF] text-[#3730A3] hover:bg-[#E0E7FF]'
                        }`}
                      >
                        <ArrowLeftRight className="h-3 w-3" />
                        Swap
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Collapsible Scanned Matches (EAT) — Live state.json visibility */}
      {activeBucket === 'Today' && scannedMatches && scannedMatches.length > 0 && (
        <section className="rounded-xl border border-[#E5E9E7] bg-white shadow-sm overflow-hidden">
          <button
            type="button"
            onClick={() => setScannedOpen((v) => !v)}
            aria-expanded={scannedOpen}
            className="flex w-full items-center justify-between gap-2 px-4 py-2.5 bg-[#FAFBFB] hover:bg-[#F4F6F5] transition-colors text-left"
          >
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-[13.5px] font-bold text-[#111827] tracking-tight">
                Scanned Matches (EAT)
              </h3>
              <span className="rounded-full bg-[#F1F5F9] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#475569] tabular-nums">
                {scannedMatches.length} fixtures
              </span>
              <span className="hidden sm:inline text-[11.5px] text-[#64748B]">
                UTC+3 · East Africa Time
              </span>
            </div>
            <ChevronDown
              className={`h-4 w-4 text-[#64748B] transition-transform ${
                scannedOpen ? 'rotate-180 text-[#0F6B4B]' : ''
              }`}
            />
          </button>

          {scannedOpen && (
            <div className="overflow-x-auto border-t border-[#E5E9E7]">
              <table className="w-full text-left text-[12px] border-collapse">
                <thead>
                  <tr className="border-b border-[#E5E9E7] bg-white text-[11px] font-semibold text-[#64748B]">
                    <th className="py-2 px-4">Kickoff (EAT)</th>
                    <th className="py-2 px-3">Match</th>
                    <th className="py-2 px-3">League</th>
                    <th className="py-2 px-4">Outcome</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {scannedMatches.map((sm) => {
                    const pillClass =
                      sm.status === 'qualified_safe'
                        ? 'bg-[#ECF7F2] text-[#0F6B4B]'
                        : sm.status === 'qualified_daily2'
                          ? 'bg-[#EEF2FF] text-[#3730A3]'
                          : sm.status === 'fallback_safe' || sm.status === 'fallback_daily2'
                            ? 'bg-[#FEE2E2] text-[#B91C1C]'
                            : sm.status === 'too_close'
                              ? 'bg-[#FEF3C7] text-[#B45309]'
                              : 'bg-[#F1F5F9] text-[#475569]';
                    const statusLabel =
                      sm.status === 'qualified_safe'
                        ? 'Safe Pick'
                        : sm.status === 'qualified_daily2'
                          ? 'Daily 2.00'
                          : sm.status === 'fallback_safe'
                            ? 'Fallback Safe'
                            : sm.status === 'fallback_daily2'
                              ? 'Fallback 2.00'
                              : sm.status === 'too_close'
                                ? 'Too Close'
                                : sm.status === 'filtered_out'
                                  ? 'Filtered'
                                  : 'No Odds';
                    const matchedLeg = [
                      ...safeLegs,
                      ...daily2Legs,
                      ...(extraSlips?.flatMap((e) => e.legs) ?? []),
                      ...(unqualifiedSlips?.safe?.legs ?? []),
                      ...(unqualifiedSlips?.daily2?.legs ?? []),
                    ].find(
                      (l) =>
                        `${l.homeTeam} vs ${l.awayTeam}`.toLowerCase() ===
                        sm.match.toLowerCase()
                    );
                    const choiceText =
                      sm.choice || (matchedLeg ? formatReadableChoice(matchedLeg) : '');
                    const oddsNum =
                      typeof sm.odds === 'number' ? sm.odds : matchedLeg?.odds;
                    return (
                      <tr key={`${sm.fixture_id}-${sm.match}`} className="hover:bg-[#F8FAF9]">
                        <td className="py-2 px-4 font-mono text-[11.5px] text-[#475569] tabular-nums whitespace-nowrap">
                          {sm.kickoff_eat}
                        </td>
                        <td className="py-2 px-3 font-semibold text-[#111827] whitespace-nowrap">
                          {sm.match}
                        </td>
                        <td className="py-2 px-3 text-[#64748B] whitespace-nowrap">
                          {sm.league}
                        </td>
                        <td className="py-2 px-4">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10.5px] font-semibold whitespace-nowrap ${pillClass}`}
                            >
                              {statusLabel}
                            </span>
                            {choiceText && (
                              <span className="rounded bg-[#F8FAF9] border border-[#E5E9E7] px-1.5 py-0.5 font-mono text-[10.5px] font-bold text-[#111827] tabular-nums whitespace-nowrap">
                                {choiceText}
                                {typeof oddsNum === 'number' ? ` @ ${formatOddsBadge(oddsNum)}` : ''}
                              </span>
                            )}
                            <span className="text-[11.5px] text-[#64748B]">{sm.note}</span>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
