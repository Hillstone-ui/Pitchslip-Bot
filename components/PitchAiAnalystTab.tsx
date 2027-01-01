'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart2,
  Bot,
  CalendarClock,
  ChevronDown,
  Loader2,
  Plus,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  computeCombinedOdds,
  formatLocalKickoff,
  formatOddsBadge,
  formToString,
} from '@/lib/pitch-utils';
import type {
  PitchChatMessage,
  SlipLane,
  SlipLeg,
} from '@/lib/pitch-types';
import { MatchStatsCenter } from './MatchStatsCenter';

interface PitchAiAnalystTabProps {
  fixtures: SlipLeg[];
  selectedMatchId: string;
  contextLane: SlipLane | null;
  contextLegs: SlipLeg[];
  timezoneOverride: string;
  isHydrated: boolean;
  onSelectMatchId: (id: string) => void;
  onOpenAddMatch: () => void;
  onDeleteCustomMatch: (id: string) => void;
  onClearSlipContext: () => void;
}

const MATCH_QUICK_PROMPTS = [
  'Why 1X instead of Over 1.5?',
  'Biggest risk here?',
  'Check form & goals balance',
];

const SLIP_QUICK_PROMPTS = [
  'Biggest risk on this slip?',
  'Which leg is weakest?',
  'Check rest & lineup risks',
];

let msgSeq = 1;
function makeMsgId(): string {
  return `msg-${Date.now()}-${msgSeq++}`;
}

function toMatchContext(leg: SlipLeg, kickoffTz: string) {
  return {
    league: leg.league,
    homeTeam: leg.homeTeam,
    awayTeam: leg.awayTeam,
    kickoff: `${leg.dateBucket} · ${formatLocalKickoff(leg.kickoffUtc, kickoffTz)}`,
    market: leg.market,
    odds: leg.odds,
    confidencePct: leg.confidencePct,
    goalsForHome: leg.goalsForHome,
    goalsAgainstHome: leg.goalsAgainstHome,
    goalsForAway: leg.goalsForAway,
    goalsAgainstAway: leg.goalsAgainstAway,
    homeForm: formToString(leg.homeForm),
    awayForm: formToString(leg.awayForm),
    h2hNote: leg.h2hNote,
    motivationNote: leg.restNote,
    lineupStatus: leg.lineupStatus,
    reasoning: leg.reason,
    keyRisk: leg.keyRisk,
  };
}

export function PitchAiAnalystTab({
  fixtures,
  selectedMatchId,
  contextLane,
  contextLegs,
  timezoneOverride,
  isHydrated,
  onSelectMatchId,
  onOpenAddMatch,
  onDeleteCustomMatch,
  onClearSlipContext,
}: PitchAiAnalystTabProps) {
  const [threads, setThreads] = useState<Record<string, PitchChatMessage[]>>({});
  const [input, setInput] = useState('');
  const [loadingKey, setLoadingKey] = useState<string | null>(null);
  const [expandedSlipLegId, setExpandedSlipLegId] = useState<string | null>(null);
  const [lastFailed, setLastFailed] = useState<{
    key: string;
    question: string;
    error: string;
  } | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const kickoffTz = isHydrated ? timezoneOverride : 'UTC';

  const isSlipMode = Boolean(contextLane && contextLegs.length > 0);

  const selectedMatch = useMemo(
    () =>
      fixtures.find((f) => f.id === selectedMatchId) ??
      fixtures[0] ??
      null,
    [fixtures, selectedMatchId]
  );

  const chatKey = isSlipMode
    ? `lane:${contextLane}:${contextLegs.map((l) => l.id).join(',')}`
    : selectedMatch
      ? `match:${selectedMatch.id}`
      : 'empty';

  const isLoading = loadingKey === chatKey;

  const activeMessages = useMemo(() => {
    const existing = threads[chatKey];
    if (existing && existing.length > 0) return existing;

    if (isSlipMode && contextLane) {
      const label =
        contextLane === 'safe' ? 'Safe Anchor (1.30–1.40)' : 'Daily 2.00';
      return [
        {
          id: `welcome-${chatKey}`,
          role: 'assistant' as const,
          text: `Reviewing ${label} (${contextLegs.length} legs · @ ${formatOddsBadge(
            computeCombinedOdds(contextLegs)
          )}): ${contextLegs
            .map((l) => `${l.homeTeam} vs ${l.awayTeam} (${l.market})`)
            .join(' + ')}. Ask about combined risk, the weakest leg, or lineup checks.`,
          timestamp: 'Ready',
        },
      ];
    }

    if (selectedMatch) {
      return [
        {
          id: `welcome-${selectedMatch.id}`,
          role: 'assistant' as const,
          text: `Loaded ${selectedMatch.homeTeam} (${selectedMatch.homeRank || '—'}) vs ${selectedMatch.awayTeam} (${selectedMatch.awayRank || '—'}). Use a quick prompt below or ask your own question.`,
          timestamp: 'Ready',
        },
      ];
    }

    return [];
  }, [threads, chatKey, isSlipMode, contextLane, contextLegs, selectedMatch]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [activeMessages.length, isLoading]);

  const askQuestion = async (raw: string, isRetry = false) => {
    const q = raw.trim();
    if (!q || isLoading || (!isSlipMode && !selectedMatch)) return;

    const targetKey = chatKey;
    const now = new Date().toLocaleTimeString(undefined, {
      hour: '2-digit',
      minute: '2-digit',
    });

    setLastFailed(null);
    if (!isRetry) {
      const userMsg: PitchChatMessage = {
        id: makeMsgId(),
        role: 'user',
        text: q,
        timestamp: now,
      };
      setThreads((map) => ({
        ...map,
        [targetKey]: [...(map[targetKey] ?? activeMessages), userMsg],
      }));
      setInput('');
    }

    setLoadingKey(targetKey);
    try {
      const payload = isSlipMode
        ? {
            mode: 'slip',
            question: q,
            slipMatches: contextLegs.map((leg) => toMatchContext(leg, kickoffTz)),
          }
        : {
            mode: 'match',
            question: q,
            match: selectedMatch ? toMatchContext(selectedMatch, kickoffTz) : undefined,
          };

      const res = await fetch('/api/ai/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = (await res.json().catch(() => ({}))) as {
        answer?: string;
        error?: string;
      };

      if (!res.ok || !data.answer) {
        let friendly = data.error || `Request failed (HTTP ${res.status}).`;
        if (data.error === 'SERVER_KEY_MISSING' || data.error === 'API_KEY_ERROR') {
          friendly =
            'Gemini API key is missing or invalid. Please check your key in Settings > Secrets.';
        } else if (data.error === 'RATE_LIMITED') {
          friendly =
            'AI analyst quota reached. Please wait a moment or check your billing tier in Settings > Secrets.';
        }
        throw new Error(friendly);
      }

      const replyMsg: PitchChatMessage = {
        id: makeMsgId(),
        role: 'assistant',
        text: data.answer,
        timestamp: new Date().toLocaleTimeString(undefined, {
          hour: '2-digit',
          minute: '2-digit',
        }),
      };

      setThreads((map) => ({
        ...map,
        [targetKey]: [...(map[targetKey] ?? []), replyMsg],
      }));
    } catch (err: unknown) {
      const errorText =
        err instanceof Error
          ? err.message
          : 'Unable to reach AI analyst right now.';
      setLastFailed({ key: targetKey, question: q, error: errorText });
    } finally {
      setLoadingKey((current) => (current === targetKey ? null : current));
    }
  };

  if (!selectedMatch && !isSlipMode) {
    return (
      <div className="rounded-xl border border-[#E5E9E7] bg-white p-10 text-center">
        <p className="text-[14px] text-[#64748B]">
          No matches loaded. Add a custom fixture to start analysis.
        </p>
        <button
          type="button"
          onClick={onOpenAddMatch}
          className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[#0F6B4B] px-4 py-2 text-[13px] font-semibold text-white hover:bg-[#0D5A3F]"
        >
          <Plus className="h-4 w-4" />
          Add Custom Match
        </button>
      </div>
    );
  }

  const quickPrompts = isSlipMode ? SLIP_QUICK_PROMPTS : MATCH_QUICK_PROMPTS;
  const activeError = lastFailed?.key === chatKey ? lastFailed : null;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Match Selector */}
      <aside className="lg:col-span-4 rounded-xl border border-[#E5E9E7] bg-white shadow-sm overflow-hidden">
        <div className="flex items-center justify-between gap-2 border-b border-[#E5E9E7] px-5 py-4">
          <div>
            <h2 className="text-[15px] font-bold text-[#111827]">Matches</h2>
            <p className="text-[12px] text-[#64748B]">
              {fixtures.length} active &amp; backup fixtures
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenAddMatch}
            className="inline-flex items-center gap-1 rounded-lg bg-[#ECF7F2] px-2.5 py-1.5 text-[12px] font-semibold text-[#0F6B4B] hover:bg-[#D8EFE5] whitespace-nowrap transition-colors"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Custom
          </button>
        </div>

        <div className="max-h-[600px] overflow-y-auto divide-y divide-[#E5E9E7]">
          {fixtures.map((fx) => {
            const active = !isSlipMode && fx.id === selectedMatch?.id;
            return (
              <div
                key={fx.id}
                role="button"
                tabIndex={0}
                onClick={() => {
                  onClearSlipContext();
                  onSelectMatchId(fx.id);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onClearSlipContext();
                    onSelectMatchId(fx.id);
                  }
                }}
                className={`flex items-start justify-between gap-2 px-5 py-3.5 cursor-pointer transition-colors ${
                  active ? 'bg-[#ECF7F2]/60' : 'hover:bg-[#F8FAF9]'
                }`}
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#64748B]">
                    <span className="font-medium text-[#475569]">{fx.league}</span>
                    <span className="text-[#CBD5E1]">·</span>
                    <span>{fx.dateBucket}</span>
                    <span className="text-[#CBD5E1]">·</span>
                    <span className="font-mono tabular-nums">
                      {formatLocalKickoff(fx.kickoffUtc, kickoffTz)}
                    </span>
                  </div>
                  <div className="text-[13px] font-bold text-[#111827] truncate">
                    {fx.homeTeam} vs {fx.awayTeam}
                  </div>
                  <div className="flex items-center gap-2 text-[11px] text-[#64748B]">
                    <span className="font-semibold text-[#0F6B4B] truncate">
                      {fx.market}
                    </span>
                    <span className="truncate">
                      {fx.homeRank || '—'} vs {fx.awayRank || '—'}
                    </span>
                  </div>
                </div>
                <div className="flex flex-col items-end gap-1.5 shrink-0">
                  <span className="rounded-md bg-[#F4F6F5] px-2 py-0.5 font-mono text-[12px] font-bold text-[#111827] tabular-nums">
                    {formatOddsBadge(fx.odds)}
                  </span>
                  {fx.isCustom && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteCustomMatch(fx.id);
                      }}
                      className="rounded p-1 text-[#94A3B8] hover:bg-[#FEE2E2] hover:text-[#B91C1C]"
                      aria-label={`Delete ${fx.homeTeam} vs ${fx.awayTeam}`}
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </aside>

      {/* Breakdown & Interactive Q&A */}
      <div className="lg:col-span-8 space-y-6">
        {isSlipMode && contextLane && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E5E9E7] bg-[#EEF2FF] px-4 py-3 text-[12px]">
            <div className="flex items-center gap-2 font-medium text-[#3730A3]">
              <Sparkles className="h-4 w-4 shrink-0" />
              <span>
                Reviewing full{' '}
                <strong>
                  {contextLane === 'safe' ? 'Safe Anchor' : 'Daily 2.00'}
                </strong>{' '}
                slip ({contextLegs.map((l) => l.homeTeam).join(' + ')})
              </span>
            </div>
            <button
              type="button"
              onClick={onClearSlipContext}
              className="rounded-md bg-white px-2.5 py-1 text-[11px] font-semibold text-[#3730A3] hover:bg-[#F4F6F5]"
            >
              Switch to single match
            </button>
          </div>
        )}

        {/* Structured Breakdown Card: Multi-Leg Slip OR Single Match */}
        {isSlipMode && contextLane ? (
          <section
            className={`rounded-xl border border-[#E5E9E7] border-t-[3px] ${
              contextLane === 'safe'
                ? 'border-t-[#0F6B4B]'
                : 'border-t-[#3730A3]'
            } bg-white shadow-sm overflow-hidden`}
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5E9E7] px-6 py-4">
              <div>
                <h2 className="text-[18px] font-bold text-[#111827] tracking-tight">
                  {contextLane === 'safe'
                    ? 'Safe Anchor Slip Overview'
                    : 'Daily 2.00 Slip Overview'}
                </h2>
                <p className="text-[12px] text-[#64748B]">
                  {contextLegs.length} legs analyzed together in AI Match Q&amp;A
                </p>
              </div>
              <span
                className={`rounded-lg px-3 py-1.5 font-mono text-[17px] font-bold tabular-nums ${
                  contextLane === 'safe'
                    ? 'bg-[#ECF7F2] text-[#0F6B4B]'
                    : 'bg-[#EEF2FF] text-[#3730A3]'
                }`}
              >
                @ {formatOddsBadge(computeCombinedOdds(contextLegs))}
              </span>
            </div>

            <div className="divide-y divide-[#E5E9E7]">
              {contextLegs.map((leg, idx) => (
                <div key={leg.id} className="px-6 py-4 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#F1F5F9] font-mono text-[10.5px] font-bold text-[#475569]">
                        {idx + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          onClearSlipContext();
                          onSelectMatchId(leg.id);
                        }}
                        className="text-[14px] font-bold text-[#111827] hover:underline text-left"
                      >
                        {leg.homeTeam} vs {leg.awayTeam}
                      </button>
                      <span className="text-[11.5px] text-[#64748B]">
                        {leg.league} ·{' '}
                        <span className="font-mono tabular-nums">
                          {formatLocalKickoff(leg.kickoffUtc, kickoffTz)}
                        </span>
                      </span>
                    </div>
                    <span className="rounded-md bg-[#F4F6F5] px-2.5 py-0.5 font-mono text-[12px] font-bold text-[#111827] tabular-nums">
                      {leg.market} @ {formatOddsBadge(leg.odds)}
                    </span>
                  </div>

                  <p className="text-[12.5px] text-[#334155] leading-relaxed">
                    <strong className="text-[#111827]">Why:</strong> {leg.reason}
                  </p>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-[#64748B]">
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                      <span>
                        <strong className="text-[#B91C1C]">Risk:</strong> {leg.keyRisk}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        Lineup:{' '}
                        <strong className="text-[#334155]">{leg.lineupStatus}</strong>
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedSlipLegId((curr) =>
                          curr === leg.id ? null : leg.id
                        )
                      }
                      className="inline-flex items-center gap-1 rounded-md border border-[#E5E9E7] bg-[#FAFBFB] px-2 py-0.5 text-[11px] font-semibold text-[#334155] hover:bg-[#ECF7F2] hover:text-[#0F6B4B] transition-colors whitespace-nowrap"
                    >
                      <BarChart2 className="h-3 w-3" />
                      {expandedSlipLegId === leg.id ? 'Hide Stats' : 'Match Stats'}
                      <ChevronDown
                        className={`h-3 w-3 transition-transform ${
                          expandedSlipLegId === leg.id ? 'rotate-180' : ''
                        }`}
                      />
                    </button>
                  </div>

                  {expandedSlipLegId === leg.id && (
                    <div className="pt-2.5 border-t border-[#F1F5F9]">
                      <MatchStatsCenter key={leg.id} match={leg} compact />
                    </div>
                  )}
                </div>
              ))}
            </div>
          </section>
        ) : (
          selectedMatch && (
            <section className="rounded-xl border border-[#E5E9E7] border-t-[3px] border-t-[#0F6B4B] bg-white shadow-sm overflow-hidden">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E5E9E7] px-6 py-5">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2 text-[12px] text-[#64748B]">
                    <span className="font-medium text-[#475569]">
                      {selectedMatch.league}
                    </span>
                    <span className="text-[#CBD5E1]">·</span>
                    <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                      <CalendarClock className="h-3.5 w-3.5" />
                      {selectedMatch.dateBucket} ·{' '}
                      {formatLocalKickoff(selectedMatch.kickoffUtc, kickoffTz)}
                    </span>
                  </div>
                  <h2 className="text-[20px] font-bold text-[#111827] tracking-tight">
                    {selectedMatch.homeTeam} vs {selectedMatch.awayTeam}
                  </h2>
                </div>

                <div className="flex items-center gap-3">
                  <div className="text-right">
                    <div className="text-[12px] font-semibold text-[#0F6B4B]">
                      {selectedMatch.market}
                    </div>
                    <div className="font-mono text-[11px] text-[#64748B] tabular-nums">
                      {selectedMatch.confidencePct}% estimated chance
                    </div>
                  </div>
                  <span className="rounded-lg bg-[#ECF7F2] px-3 py-1.5 font-mono text-[18px] font-bold text-[#0F6B4B] tabular-nums">
                    {formatOddsBadge(selectedMatch.odds)}
                  </span>
                </div>
              </div>

              <div className="p-6 space-y-5">
                <div className="space-y-1.5">
                  <div className="flex items-center gap-1.5 text-[13px] font-bold text-[#0F6B4B]">
                    <ShieldCheck className="h-4 w-4" />
                    Why This Pick Fits
                  </div>
                  <p className="text-[14px] text-[#334155] leading-relaxed">
                    {selectedMatch.reason} {selectedMatch.h2hNote}
                  </p>
                </div>

                <div className="border-t border-[#E5E9E7] pt-4 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-[13px] font-bold text-[#111827]">
                      Match Stats Center
                    </h3>
                    <span className="text-[11px] text-[#64748B]">
                      Tabs &amp; expandable sections · H2H, Table, Form, Trends
                    </span>
                  </div>
                  <MatchStatsCenter key={selectedMatch.id} match={selectedMatch} />
                </div>

                <div className="rounded-lg border border-[#FEE2E2] bg-[#FEF2F2]/70 p-4 space-y-1">
                  <div className="flex items-center gap-1.5 text-[12px] font-bold text-[#B91C1C]">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    Key Risk Check
                  </div>
                  <p className="text-[13px] text-[#7F1D1D] leading-relaxed">
                    {selectedMatch.keyRisk}
                  </p>
                </div>
              </div>
            </section>
          )
        )}

        {/* Live AI Match Q&A Panel */}
        <section className="rounded-xl border border-[#E5E9E7] bg-white shadow-sm overflow-hidden">
          <div className="flex items-center gap-2.5 border-b border-[#E5E9E7] px-6 py-4">
            <div className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#EEF2FF] text-[#3730A3]">
              <Bot className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-[14px] font-bold text-[#111827]">
                {isSlipMode ? 'Slip Q&A' : 'Match Q&A'}
              </h3>
              <p className="text-[12px] text-[#64748B]">
                {isSlipMode
                  ? 'Live AI analysis across every leg in this slip'
                  : 'Live AI analysis from the selected match profile'}
              </p>
            </div>
          </div>

          <div className="p-6 space-y-4">
            <div className="flex flex-wrap gap-2">
              {quickPrompts.map((q) => (
                <button
                  key={q}
                  type="button"
                  disabled={isLoading}
                  onClick={() => void askQuestion(q)}
                  className="rounded-full border border-[#E5E9E7] bg-[#F4F6F5] px-3 py-1.5 text-[12px] font-medium text-[#334155] hover:border-[#3730A3]/40 hover:bg-[#EEF2FF] hover:text-[#3730A3] disabled:opacity-50 transition-colors"
                >
                  {q}
                </button>
              ))}
            </div>

            <div className="max-h-80 overflow-y-auto space-y-3 rounded-xl border border-[#E5E9E7] bg-[#FAFBFB] p-4">
              {activeMessages.map((m) => (
                <div
                  key={m.id}
                  className={`flex ${
                    m.role === 'user' ? 'justify-end' : 'justify-start'
                  }`}
                >
                  <div
                    className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-[13px] leading-relaxed whitespace-pre-line ${
                      m.role === 'user'
                        ? 'bg-[#0F6B4B] text-white rounded-br-sm'
                        : 'bg-white border border-[#E5E9E7] text-[#111827] rounded-bl-sm shadow-sm'
                    }`}
                  >
                    {m.text}
                    <div
                      className={`mt-1 text-[10px] ${
                        m.role === 'user'
                          ? 'text-white/75 text-right'
                          : 'text-[#94A3B8]'
                      }`}
                    >
                      {m.timestamp}
                    </div>
                  </div>
                </div>
              ))}

              {isLoading && (
                <div className="flex justify-start">
                  <div className="inline-flex items-center gap-2 rounded-2xl rounded-bl-sm border border-[#E5E9E7] bg-white px-4 py-2.5 text-[12.5px] text-[#64748B] shadow-sm">
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-[#3730A3]" />
                    Analyzing {isSlipMode ? 'slip legs' : 'match profile'}...
                  </div>
                </div>
              )}

              {activeError && (
                <div className="flex items-start justify-between gap-3 rounded-xl border border-[#FEE2E2] bg-[#FEF2F2] px-4 py-3 text-[12.5px] text-[#991B1B]">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-[#DC2626]" />
                    <span>{activeError.error}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void askQuestion(activeError.question, true)}
                    className="inline-flex items-center gap-1 rounded-md bg-white border border-[#FECACA] px-2.5 py-1 text-[11px] font-semibold text-[#B91C1C] hover:bg-[#FEE2E2] shrink-0"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Retry
                  </button>
                </div>
              )}

              <div ref={bottomRef} />
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void askQuestion(input);
              }}
              className="flex items-center gap-2"
            >
              <input
                type="text"
                value={input}
                disabled={isLoading}
                onChange={(e) => setInput(e.target.value)}
                placeholder={
                  isSlipMode
                    ? 'Ask a question about this slip...'
                    : 'Ask a question about this fixture...'
                }
                className="flex-1 rounded-lg border border-[#E5E9E7] bg-white px-3.5 py-2.5 text-[13px] text-[#111827] placeholder-[#94A3B8] focus:border-[#3730A3] focus:outline-none disabled:opacity-60"
              />
              <button
                type="submit"
                disabled={!input.trim() || isLoading}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#3730A3] px-4 py-2.5 text-[13px] font-semibold text-white hover:bg-[#312E81] disabled:opacity-40 transition-colors"
              >
                {isLoading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Send className="h-3.5 w-3.5" />
                )}
                Ask
              </button>
            </form>
          </div>
        </section>
      </div>
    </div>
  );
}
