'use client';

import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  BarChart2,
  CheckCircle2,
  ChevronDown,
  History,
  ListOrdered,
  Swords,
  TrendingUp,
} from 'lucide-react';
import {
  buildMatchStatsPack,
  type RecentMatchRow,
  type VenueSplit,
} from '@/lib/pitch-stats';
import type { FormResult, SlipLeg } from '@/lib/pitch-types';
import { FormDots } from './FormDots';

type StatsTab = 'overview' | 'h2h' | 'table' | 'matches' | 'trends';

interface MatchStatsCenterProps {
  match: SlipLeg;
  compact?: boolean;
}

const TABS: Array<{ id: StatsTab; label: string; icon: typeof BarChart2 }> = [
  { id: 'overview', label: 'Overview', icon: BarChart2 },
  { id: 'h2h', label: 'H2H', icon: Swords },
  { id: 'table', label: 'Table', icon: ListOrdered },
  { id: 'matches', label: 'Matches', icon: History },
  { id: 'trends', label: 'Trends', icon: TrendingUp },
];

function CollapsibleSection({
  title,
  badge,
  defaultOpen = true,
  children,
}: {
  title: string;
  badge?: string;
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="rounded-lg border border-[#E5E9E7] bg-white overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 text-left bg-[#FAFBFB] hover:bg-[#F4F6F5] transition-colors"
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-[12px] font-bold text-[#111827] truncate">
            {title}
          </span>
          {badge && (
            <span className="rounded-full bg-[#F1F5F9] px-2 py-0 text-[10px] font-semibold text-[#475569] font-mono tabular-nums whitespace-nowrap">
              {badge}
            </span>
          )}
        </div>
        <ChevronDown
          className={`h-3.5 w-3.5 text-[#64748B] shrink-0 transition-transform duration-150 ${
            open ? 'rotate-180 text-[#0F6B4B]' : ''
          }`}
        />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="overflow-hidden border-t border-[#E5E9E7]"
          >
            <div className="p-3.5">{children}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function VenueToggle({
  value,
  onChange,
}: {
  value: VenueSplit;
  onChange: (next: VenueSplit) => void;
}) {
  return (
    <div
      className="inline-flex items-center rounded-md border border-[#E5E9E7] bg-[#F4F6F5] p-0.5 text-[10.5px]"
      role="group"
      aria-label="Venue filter"
    >
      {(['All', 'Home', 'Away'] as VenueSplit[]).map((opt) => (
        <button
          key={opt}
          type="button"
          onClick={() => onChange(opt)}
          className={`rounded px-2 py-0.5 font-semibold transition-colors whitespace-nowrap ${
            value === opt
              ? 'bg-white text-[#111827] shadow-sm'
              : 'text-[#64748B] hover:text-[#111827]'
          }`}
        >
          {opt}
        </button>
      ))}
    </div>
  );
}

function ResultBadge({ result }: { result: FormResult }) {
  const cls =
    result === 'W'
      ? 'bg-[#DCFCE7] text-[#15803D]'
      : result === 'D'
        ? 'bg-[#FEF3C7] text-[#B45309]'
        : 'bg-[#FEE2E2] text-[#B91C1C]';
  return (
    <span
      className={`inline-flex h-5 w-5 items-center justify-center rounded text-[10px] font-bold font-mono shrink-0 ${cls}`}
    >
      {result}
    </span>
  );
}

function ExpandableMatchRow({ row }: { row: RecentMatchRow }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <div className="rounded-md border border-[#E5E9E7] bg-white overflow-hidden">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="w-full flex items-center justify-between gap-2 px-2.5 py-2 text-left hover:bg-[#FAFBFB] transition-colors"
      >
        <div className="flex items-center gap-2 min-w-0">
          <ResultBadge result={row.result} />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[11.5px] font-semibold text-[#111827] truncate">
              <span className="truncate">{row.homeTeam}</span>
              <span className="text-[#94A3B8] font-normal">v</span>
              <span className="truncate">{row.awayTeam}</span>
            </div>
            <div className="text-[10px] text-[#64748B] font-mono tabular-nums">
              {row.dateLabel} · {row.venue === 'H' ? 'Home' : 'Away'}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="rounded bg-[#F4F6F5] px-2 py-0.5 font-mono text-[11.5px] font-bold text-[#111827] tabular-nums">
            {row.homeGoals}–{row.awayGoals}
          </span>
          <ChevronDown
            className={`h-3 w-3 text-[#94A3B8] transition-transform ${
              expanded ? 'rotate-180 text-[#0F6B4B]' : ''
            }`}
          />
        </div>
      </button>
      {expanded && (
        <div className="flex flex-wrap items-center gap-1.5 border-t border-[#F1F5F9] bg-[#FAFBFB] px-2.5 py-2 text-[10px] font-semibold">
          <span
            className={`rounded-full px-2 py-0.5 ${
              row.over15
                ? 'bg-[#DCFCE7] text-[#15803D]'
                : 'bg-[#F1F5F9] text-[#64748B]'
            }`}
          >
            O1.5 {row.over15 ? 'Yes' : 'No'}
          </span>
          <span
            className={`rounded-full px-2 py-0.5 ${
              row.over25
                ? 'bg-[#DCFCE7] text-[#15803D]'
                : 'bg-[#F1F5F9] text-[#64748B]'
            }`}
          >
            O2.5 {row.over25 ? 'Yes' : 'No'}
          </span>
          <span
            className={`rounded-full px-2 py-0.5 ${
              row.btts
                ? 'bg-[#EEF2FF] text-[#3730A3]'
                : 'bg-[#F1F5F9] text-[#64748B]'
            }`}
          >
            BTTS {row.btts ? 'Yes' : 'No'}
          </span>
          <span className="rounded-full bg-[#F1F5F9] px-2 py-0.5 text-[#475569] font-mono tabular-nums">
            Corners {row.corners}
          </span>
          <span className="rounded-full bg-[#FEF3C7] px-2 py-0.5 text-[#B45309] font-mono tabular-nums">
            Yellows {row.yellowCards}
          </span>
        </div>
      )}
    </div>
  );
}

export function MatchStatsCenter({ match, compact = false }: MatchStatsCenterProps) {
  const [activeTab, setActiveTab] = useState<StatsTab>('overview');
  const [tableSplit, setTableSplit] = useState<VenueSplit>('All');
  const [showFullTable, setShowFullTable] = useState(false);
  const [matchesSplit, setMatchesSplit] = useState<VenueSplit>('All');
  const [matchesTeam, setMatchesTeam] = useState<'both' | 'home' | 'away'>('both');

  const stats = useMemo(() => buildMatchStatsPack(match), [match]);

  const tableRows = useMemo(() => {
    const full = stats.standings[tableSplit];
    if (showFullTable || full.length <= 7) return full;
    const keyIdx = new Set<number>();
    // Always show top 3 + both fixture teams and immediate neighbors
    [0, 1, 2].forEach((i) => {
      if (i < full.length) keyIdx.add(i);
    });
    full.forEach((row, idx) => {
      if (row.role === 'home' || row.role === 'away') {
        if (idx - 1 >= 0) keyIdx.add(idx - 1);
        keyIdx.add(idx);
        if (idx + 1 < full.length) keyIdx.add(idx + 1);
      }
    });
    return full.filter((_, idx) => keyIdx.has(idx));
  }, [stats.standings, tableSplit, showFullTable]);

  return (
    <div className="space-y-3">
      {/* Compact SportyBet-Style Tab Bar */}
      <div className="flex items-center justify-between gap-2 border-b border-[#E5E9E7] pb-0">
        <div
          className="flex overflow-x-auto items-center gap-0.5 -mb-px"
          role="tablist"
          aria-label="Match statistics sections"
        >
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 border-b-2 px-2.5 py-2 text-[11.5px] font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'border-[#0F6B4B] text-[#111827]'
                    : 'border-transparent text-[#64748B] hover:text-[#111827]'
                }`}
              >
                <Icon
                  className={`h-3 w-3 ${
                    active ? 'text-[#0F6B4B]' : 'text-[#94A3B8]'
                  }`}
                />
                {tab.label}
              </button>
            );
          })}
        </div>
        {!compact && (
          <span className="hidden sm:inline text-[10.5px] text-[#94A3B8] font-mono whitespace-nowrap pb-1.5">
            #{stats.quickBadges.homePos} vs #{stats.quickBadges.awayPos}
          </span>
        )}
      </div>

      {/* TAB 1: OVERVIEW */}
      {activeTab === 'overview' && (
        <div className="space-y-2.5">
          {/* Win Probability 3-Way Bar */}
          <div className="rounded-lg border border-[#E5E9E7] bg-[#FAFBFB] p-3 space-y-2">
            <div className="flex items-center justify-between text-[11px] font-semibold">
              <span className="text-[#0F6B4B] truncate pr-2">
                {match.homeTeam}{' '}
                <span className="font-mono tabular-nums">{stats.winProb.home}%</span>
              </span>
              <span className="text-[#64748B] shrink-0 font-mono tabular-nums">
                Draw {stats.winProb.draw}%
              </span>
              <span className="text-[#3730A3] truncate pl-2 text-right">
                <span className="font-mono tabular-nums">{stats.winProb.away}%</span>{' '}
                {match.awayTeam}
              </span>
            </div>
            <div className="flex h-2 w-full overflow-hidden rounded-full bg-[#E2E8F0]">
              <div
                className="bg-[#0F6B4B] transition-all"
                style={{ width: `${stats.winProb.home}%` }}
              />
              <div
                className="bg-[#CBD5E1] transition-all"
                style={{ width: `${stats.winProb.draw}%` }}
              />
              <div
                className="bg-[#3730A3] transition-all"
                style={{ width: `${stats.winProb.away}%` }}
              />
            </div>
          </div>

          {/* Form & Quick Team Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div className="rounded-lg border border-[#E5E9E7] bg-white px-3 py-2.5 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[12px] font-bold text-[#111827] truncate">
                  {match.homeTeam}{' '}
                  <span className="font-mono text-[10.5px] font-medium text-[#64748B]">
                    {match.homeRank || `#${stats.quickBadges.homePos}`}
                  </span>
                </div>
                <div className="text-[10.5px] text-[#64748B] font-mono tabular-nums">
                  {match.goalsForHome.toFixed(1)} GF · {match.goalsAgainstHome.toFixed(1)} GA
                </div>
              </div>
              <FormDots form={match.homeForm} showLabels />
            </div>

            <div className="rounded-lg border border-[#E5E9E7] bg-white px-3 py-2.5 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[12px] font-bold text-[#111827] truncate">
                  {match.awayTeam}{' '}
                  <span className="font-mono text-[10.5px] font-medium text-[#64748B]">
                    {match.awayRank || `#${stats.quickBadges.awayPos}`}
                  </span>
                </div>
                <div className="text-[10.5px] text-[#64748B] font-mono tabular-nums">
                  {match.goalsForAway.toFixed(1)} GF · {match.goalsAgainstAway.toFixed(1)} GA
                </div>
              </div>
              <FormDots form={match.awayForm} showLabels />
            </div>
          </div>

          {/* Collapsible Head-to-Head Metric Bars */}
          <CollapsibleSection
            title="Key Stat Comparison"
            badge="Per Match"
            defaultOpen={!compact}
          >
            <div className="space-y-2.5">
              {stats.overviewBars.map((row) => (
                <div key={row.label} className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span
                      className={`font-mono tabular-nums ${
                        row.highlight === 'home'
                          ? 'font-bold text-[#0F6B4B]'
                          : 'font-medium text-[#475569]'
                      }`}
                    >
                      {row.homeValue}
                    </span>
                    <span className="text-[10.5px] font-medium text-[#64748B]">
                      {row.label}
                    </span>
                    <span
                      className={`font-mono tabular-nums ${
                        row.highlight === 'away'
                          ? 'font-bold text-[#3730A3]'
                          : 'font-medium text-[#475569]'
                      }`}
                    >
                      {row.awayValue}
                    </span>
                  </div>
                  <div className="flex h-1.5 w-full gap-0.5 overflow-hidden rounded-full">
                    <div
                      className={`rounded-l-full ${
                        row.highlight === 'home' ? 'bg-[#0F6B4B]' : 'bg-[#0F6B4B]/40'
                      }`}
                      style={{ width: `${row.homePct}%` }}
                    />
                    <div
                      className={`rounded-r-full ${
                        row.highlight === 'away' ? 'bg-[#3730A3]' : 'bg-[#3730A3]/40'
                      }`}
                      style={{ width: `${row.awayPct}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </CollapsibleSection>

          {/* Collapsible Streaks, Rest & Lineup Notes */}
          <CollapsibleSection
            title="Form Streaks, Rest & Lineup"
            badge={match.lineupStatus}
            defaultOpen={false}
          >
            <div className="space-y-2.5 text-[12px]">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <div className="text-[11px] font-bold text-[#0F6B4B]">
                    {match.homeTeam}
                  </div>
                  {stats.streakNotes.home.map((n) => (
                    <div key={n} className="flex items-start gap-1.5 text-[#334155]">
                      <CheckCircle2 className="h-3.5 w-3.5 text-[#0F6B4B] shrink-0 mt-0.5" />
                      <span>{n}</span>
                    </div>
                  ))}
                </div>
                <div className="space-y-1">
                  <div className="text-[11px] font-bold text-[#3730A3]">
                    {match.awayTeam}
                  </div>
                  {stats.streakNotes.away.map((n) => (
                    <div key={n} className="flex items-start gap-1.5 text-[#334155]">
                      <CheckCircle2 className="h-3.5 w-3.5 text-[#3730A3] shrink-0 mt-0.5" />
                      <span>{n}</span>
                    </div>
                  ))}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-2 border-t border-[#F1F5F9] text-[11.5px] text-[#475569]">
                <span>
                  <strong className="text-[#111827]">H2H:</strong> {match.h2hNote}
                </span>
                <span>
                  <strong className="text-[#111827]">Rest:</strong> {match.restNote}
                  {match.fatigueFlag && (
                    <span className="ml-1.5 inline-flex items-center rounded-full bg-[#FEF3C7] px-2 py-0 text-[10px] font-semibold text-[#B45309]">
                      Short turnaround
                    </span>
                  )}
                </span>
                <span
                  className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${
                    match.lineupStatus === 'Confirmed XI'
                      ? 'bg-[#DCFCE7] text-[#15803D]'
                      : match.lineupStatus === 'Expected'
                        ? 'bg-[#FEF3C7] text-[#B45309]'
                        : 'bg-[#F1F5F9] text-[#475569]'
                  }`}
                >
                  {match.lineupStatus}
                </span>
              </div>
            </div>
          </CollapsibleSection>
        </div>
      )}

      {/* TAB 2: H2H */}
      {activeTab === 'h2h' && (
        <div className="space-y-2.5">
          {/* Compact H2H Tally */}
          <div className="rounded-lg border border-[#E5E9E7] bg-[#FAFBFB] p-3 space-y-2.5">
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-md bg-[#ECF7F2] px-2 py-1.5">
                <div className="font-mono text-[16px] font-bold text-[#0F6B4B] tabular-nums leading-none">
                  {stats.h2h.homeWins}
                </div>
                <div className="mt-0.5 text-[10px] font-semibold text-[#0F6B4B] truncate">
                  {match.homeTeam} Wins
                </div>
              </div>
              <div className="rounded-md bg-[#F1F5F9] px-2 py-1.5">
                <div className="font-mono text-[16px] font-bold text-[#475569] tabular-nums leading-none">
                  {stats.h2h.draws}
                </div>
                <div className="mt-0.5 text-[10px] font-semibold text-[#64748B]">
                  Draws
                </div>
              </div>
              <div className="rounded-md bg-[#EEF2FF] px-2 py-1.5">
                <div className="font-mono text-[16px] font-bold text-[#3730A3] tabular-nums leading-none">
                  {stats.h2h.awayWins}
                </div>
                <div className="mt-0.5 text-[10px] font-semibold text-[#3730A3] truncate">
                  {match.awayTeam} Wins
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#475569]">
              <span>
                Avg Goals:{' '}
                <strong className="font-mono text-[#111827] tabular-nums">
                  {stats.h2h.avgGoals}
                </strong>
              </span>
              <span>
                Over 1.5:{' '}
                <strong className="font-mono text-[#0F6B4B] tabular-nums">
                  {stats.h2h.over15Pct}%
                </strong>
              </span>
              <span>
                Over 2.5:{' '}
                <strong className="font-mono text-[#111827] tabular-nums">
                  {stats.h2h.over25Pct}%
                </strong>
              </span>
              <span>
                BTTS:{' '}
                <strong className="font-mono text-[#3730A3] tabular-nums">
                  {stats.h2h.bttsPct}%
                </strong>
              </span>
            </div>
            <p className="text-[11px] text-[#64748B] border-t border-[#E5E9E7] pt-2">
              {match.h2hNote}
            </p>
          </div>

          <CollapsibleSection
            title="Last 5 Head-to-Head Meetings"
            badge={`${stats.h2h.total} games`}
            defaultOpen={true}
          >
            <div className="space-y-1.5">
              {stats.h2h.meetings.map((m) => (
                <div
                  key={m.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#E5E9E7] px-3 py-2 text-[11.5px]"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono text-[10px] text-[#64748B] tabular-nums w-14 shrink-0">
                      {m.dateLabel}
                    </span>
                    <span className="font-semibold text-[#111827] truncate">
                      {m.homeTeam} vs {m.awayTeam}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {m.over15 && (
                      <span className="rounded bg-[#ECF7F2] px-1.5 py-0 text-[9.5px] font-semibold text-[#0F6B4B]">
                        O1.5
                      </span>
                    )}
                    {m.btts && (
                      <span className="rounded bg-[#EEF2FF] px-1.5 py-0 text-[9.5px] font-semibold text-[#3730A3]">
                        BTTS
                      </span>
                    )}
                    <span className="rounded bg-[#F4F6F5] px-2 py-0.5 font-mono text-[11px] font-bold text-[#111827] tabular-nums">
                      {m.homeGoals}–{m.awayGoals}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </CollapsibleSection>
        </div>
      )}

      {/* TAB 3: LEAGUE TABLE */}
      {activeTab === 'table' && (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11.5px] font-bold text-[#111827]">
              {match.league} Standings
            </span>
            <VenueToggle value={tableSplit} onChange={setTableSplit} />
          </div>

          <div className="rounded-lg border border-[#E5E9E7] bg-white overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[11.5px] border-collapse">
                <thead>
                  <tr className="border-b border-[#E5E9E7] bg-[#FAFBFB] text-[10px] font-semibold text-[#64748B]">
                    <th className="py-2 px-2.5 w-8 text-center">#</th>
                    <th className="py-2 px-2">Team</th>
                    <th className="py-2 px-1.5 text-center">P</th>
                    <th className="py-2 px-1.5 text-center">W</th>
                    <th className="py-2 px-1.5 text-center">D</th>
                    <th className="py-2 px-1.5 text-center">L</th>
                    <th className="py-2 px-1.5 text-center">GD</th>
                    <th className="py-2 px-2 text-center">Pts</th>
                    <th className="py-2 px-2.5 text-right hidden sm:table-cell">
                      Form
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {tableRows.map((row) => {
                    const isHome = row.role === 'home';
                    const isAway = row.role === 'away';
                    return (
                      <tr
                        key={`${row.team}-${row.pos}`}
                        className={
                          isHome
                            ? 'bg-[#ECF7F2]/75 font-semibold'
                            : isAway
                              ? 'bg-[#EEF2FF]/75 font-semibold'
                              : 'hover:bg-[#FAFBFB]'
                        }
                      >
                        <td className="py-1.5 px-2.5 text-center font-mono text-[10.5px] text-[#64748B] tabular-nums">
                          {row.pos}
                        </td>
                        <td className="py-1.5 px-2 whitespace-nowrap">
                          <span
                            className={
                              isHome
                                ? 'text-[#0F6B4B] font-bold'
                                : isAway
                                  ? 'text-[#3730A3] font-bold'
                                  : 'text-[#111827]'
                            }
                          >
                            {row.team}
                          </span>
                          {(isHome || isAway) && (
                            <span
                              className={`ml-1.5 rounded px-1 py-0 text-[9px] font-bold uppercase ${
                                isHome
                                  ? 'bg-[#0F6B4B] text-white'
                                  : 'bg-[#3730A3] text-white'
                              }`}
                            >
                              {isHome ? 'H' : 'A'}
                            </span>
                          )}
                        </td>
                        <td className="py-1.5 px-1.5 text-center font-mono text-[#475569] tabular-nums">
                          {row.played}
                        </td>
                        <td className="py-1.5 px-1.5 text-center font-mono text-[#475569] tabular-nums">
                          {row.won}
                        </td>
                        <td className="py-1.5 px-1.5 text-center font-mono text-[#475569] tabular-nums">
                          {row.drawn}
                        </td>
                        <td className="py-1.5 px-1.5 text-center font-mono text-[#475569] tabular-nums">
                          {row.lost}
                        </td>
                        <td className="py-1.5 px-1.5 text-center font-mono text-[#475569] tabular-nums">
                          {row.gd > 0 ? `+${row.gd}` : row.gd}
                        </td>
                        <td className="py-1.5 px-2 text-center font-mono font-bold text-[#111827] tabular-nums">
                          {row.pts}
                        </td>
                        <td className="py-1.5 px-2.5 text-right hidden sm:table-cell">
                          <div className="inline-flex justify-end">
                            <FormDots form={row.form} />
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {stats.standings[tableSplit].length > 7 && (
              <button
                type="button"
                onClick={() => setShowFullTable((v) => !v)}
                className="w-full border-t border-[#E5E9E7] bg-[#FAFBFB] py-1.5 text-[11px] font-semibold text-[#0F6B4B] hover:bg-[#ECF7F2]/60 transition-colors"
              >
                {showFullTable
                  ? 'Show compact view'
                  : `Show full table (${stats.standings[tableSplit].length} teams)`}
              </button>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: RECENT MATCHES / FORM */}
      {activeTab === 'matches' && (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center rounded-md border border-[#E5E9E7] bg-[#F4F6F5] p-0.5 text-[10.5px]">
              {(
                [
                  { id: 'both', label: 'Both' },
                  { id: 'home', label: match.homeTeam },
                  { id: 'away', label: match.awayTeam },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setMatchesTeam(opt.id)}
                  className={`rounded px-2 py-0.5 font-semibold max-w-[115px] truncate transition-colors ${
                    matchesTeam === opt.id
                      ? 'bg-white text-[#111827] shadow-sm'
                      : 'text-[#64748B] hover:text-[#111827]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <VenueToggle value={matchesSplit} onChange={setMatchesSplit} />
          </div>

          <div className="space-y-2">
            {(matchesTeam === 'both' || matchesTeam === 'home') && (
              <CollapsibleSection
                title={`${match.homeTeam} — Last 5 (${matchesSplit})`}
                badge={match.homeForm.join('')}
                defaultOpen={true}
              >
                <div className="space-y-1.5">
                  {stats.recentMatches.home[matchesSplit].map((row) => (
                    <ExpandableMatchRow key={row.id} row={row} />
                  ))}
                </div>
              </CollapsibleSection>
            )}

            {(matchesTeam === 'both' || matchesTeam === 'away') && (
              <CollapsibleSection
                title={`${match.awayTeam} — Last 5 (${matchesSplit})`}
                badge={match.awayForm.join('')}
                defaultOpen={matchesTeam === 'away' || !compact}
              >
                <div className="space-y-1.5">
                  {stats.recentMatches.away[matchesSplit].map((row) => (
                    <ExpandableMatchRow key={row.id} row={row} />
                  ))}
                </div>
              </CollapsibleSection>
            )}
          </div>
          <p className="text-[10.5px] text-[#94A3B8]">
            Tap any match row to expand corners, cards, O1.5/O2.5, and BTTS hits.
          </p>
        </div>
      )}

      {/* TAB 5: MARKET TRENDS & GOAL TIMING */}
      {activeTab === 'trends' && (
        <div className="space-y-2.5">
          <CollapsibleSection
            title="Market Hit Rates (Last 5)"
            badge={`${match.homeTeam} vs ${match.awayTeam}`}
            defaultOpen={true}
          >
            <div className="space-y-2.5">
              {stats.marketTrends.map((t) => (
                <div key={t.label} className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-mono font-bold text-[#0F6B4B] tabular-nums w-16">
                      {t.homePct}%{' '}
                      <span className="font-normal text-[#94A3B8]">
                        {t.homeRecord}
                      </span>
                    </span>
                    <span className="text-[10.5px] font-semibold text-[#334155] text-center">
                      {t.label}
                    </span>
                    <span className="font-mono font-bold text-[#3730A3] tabular-nums w-16 text-right">
                      <span className="font-normal text-[#94A3B8]">
                        {t.awayRecord}
                      </span>{' '}
                      {t.awayPct}%
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <div className="h-1.5 rounded-full bg-[#F1F5F9] overflow-hidden flex justify-end">
                      <div
                        className="h-full rounded-full bg-[#0F6B4B]"
                        style={{ width: `${t.homePct}%` }}
                      />
                    </div>
                    <div className="h-1.5 rounded-full bg-[#F1F5F9] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#3730A3]"
                        style={{ width: `${t.awayPct}%` }}
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </CollapsibleSection>

          <CollapsibleSection
            title="Goal Timing Distribution"
            badge="15-min intervals"
            defaultOpen={false}
          >
            <div className="space-y-2">
              <div className="grid grid-cols-6 gap-1.5 items-end h-[88px] pt-2">
                {stats.goalTiming.map((b) => (
                  <div
                    key={b.period}
                    className="flex flex-col items-center justify-end gap-1 h-full"
                    title={`${b.period} · ${match.homeTeam} ${b.homePct}% | ${match.awayTeam} ${b.awayPct}%`}
                  >
                    <div className="w-full h-14 flex items-end justify-center gap-0.5">
                      <div
                        className="w-2.5 rounded-t bg-[#0F6B4B]"
                        style={{ height: `${Math.max(12, b.homePct * 3)}%` }}
                      />
                      <div
                        className="w-2.5 rounded-t bg-[#3730A3]"
                        style={{ height: `${Math.max(12, b.awayPct * 3)}%` }}
                      />
                    </div>
                    <span className="font-mono text-[9.5px] font-medium text-[#64748B] whitespace-nowrap">
                      {b.period}
                    </span>
                  </div>
                ))}
              </div>
              <div className="flex items-center justify-center gap-4 pt-1.5 border-t border-[#F1F5F9] text-[10.5px] font-medium text-[#64748B]">
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-[#0F6B4B]" />
                  {match.homeTeam}
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-[#3730A3]" />
                  {match.awayTeam}
                </span>
              </div>
            </div>
          </CollapsibleSection>
        </div>
      )}
    </div>
  );
}
