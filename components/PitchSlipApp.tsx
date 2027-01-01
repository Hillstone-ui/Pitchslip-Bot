'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Bot,
  CalendarCheck2,
  Goal,
  RefreshCw,
  Settings,
} from 'lucide-react';
import { createSeedState } from '@/lib/pitch-seed';
import {
  bucketForIsoDate,
  buildSlipCopyText,
  computeCombinedOdds,
  formatOddsBadge,
  formatShortDate,
  inferMarketCategory,
  mergeRemoteStateJson,
  todayIsoDate,
} from '@/lib/pitch-utils';
import type {
  DateFilter,
  HistoryItem,
  PitchSlipState,
  PitchToast,
  RemoteStateJson,
  SlipLane,
  SlipLeg,
} from '@/lib/pitch-types';
import { TodaysSlipTab } from './TodaysSlipTab';
import { PitchAiAnalystTab } from './PitchAiAnalystTab';
import { ResultsHistoryTab } from './ResultsHistoryTab';
import { AddCustomMatchModal } from './AddCustomMatchModal';
import { DataSourceModal } from './DataSourceModal';
import { PitchToasts } from './PitchToasts';

const STORAGE_KEY = 'pitchslip_v5_mens_state';

type MainTab = 'slips' | 'ai' | 'results';

let toastSeq = 1;
function makeToastId(): string {
  return `toast-${Date.now()}-${toastSeq++}`;
}

export function PitchSlipApp() {
  const [state, setState] = useState<PitchSlipState>(() => createSeedState());
  const [hydrated, setHydrated] = useState(false);
  const [activeTab, setActiveTab] = useState<MainTab>('slips');
  const [selectedDateIso, setSelectedDateIso] = useState<string>(() => todayIsoDate());
  const [selectedMatchId, setSelectedMatchId] = useState<string>('fx-ars-ips');
  const [contextLane, setContextLane] = useState<SlipLane | null>(null);
  const [contextLegIds, setContextLegIds] = useState<string[]>([]);
  const [addMatchOpen, setAddMatchOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [toasts, setToasts] = useState<PitchToast[]>([]);

  const notify = useCallback(
    (type: PitchToast['type'], title: string, description?: string) => {
      const id = makeToastId();
      setToasts((prev) => [...prev.slice(-3), { id, type, title, description }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 3400);
    },
    []
  );

  // Hydrate from localStorage
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as PitchSlipState;
          if (parsed && parsed.version === 5 && Array.isArray(parsed.fixtures)) {
            setState(parsed);
            if (parsed.fixtures[0]?.id) {
              setSelectedMatchId(parsed.fixtures[0].id);
            }
          }
        }
      } catch {
        // Stay on seeded Preview Data
      } finally {
        setHydrated(true);
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  // Persist to localStorage
  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore quota limits
    }
  }, [state, hydrated]);

  // HTTPS or same-origin /api/state fetch for data/state.json with cached fallback
  const fetchLiveStateJson = useCallback(
    async (url: string, showSuccessToast = true) => {
      const trimmed = url.trim();
      if (!trimmed) return;
      const isLocalApi = trimmed === '/api/state';
      if (!isLocalApi && !trimmed.startsWith('https://')) {
        notify(
          'warning',
          'HTTPS URL Required',
          'Paste a raw https://raw.githubusercontent.com/.../state.json URL.'
        );
        return;
      }

      setRefreshing(true);
      try {
        const cacheBusted = isLocalApi
          ? `${trimmed}?t=${Date.now()}`
          : `${trimmed}${trimmed.includes('?') ? '&' : '?'}t=${Date.now()}`;
        const res = await fetch(cacheBusted, { cache: 'no-store' });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = (await res.json()) as RemoteStateJson;
        if (!json || typeof json !== 'object' || !json.active_slips) {
          throw new Error('JSON does not match state.json schema');
        }
        setState((prev) => mergeRemoteStateJson(prev, json, trimmed));
        if (showSuccessToast) {
          notify('success', 'Live state.json Synced', 'Slips and history updated.');
        }
        setSettingsOpen(false);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Network unreachable';
        if (showSuccessToast) {
          notify(
            'warning',
            'Offline / Fallback Active',
            `Could not fetch state.json (${msg}). Showing cached data.`
          );
        }
      } finally {
        setRefreshing(false);
      }
    },
    [notify]
  );

  // Immediately load latest live state.json on mount (saved URL or repo /api/state)
  useEffect(() => {
    if (!hydrated) return;
    const targetUrl =
      state.dataMode === 'live' && state.dataSourceUrl
        ? state.dataSourceUrl
        : state.dataMode === 'preview' && !state.dataSourceUrl
          ? '/api/state'
          : '';
    if (!targetUrl) return;
    const timer = window.setTimeout(() => {
      void fetchLiveStateJson(targetUrl, false);
    }, 0);
    return () => window.clearTimeout(timer);
    // Run once after hydration completes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated]);

  // Auto-refresh live state.json every 5 min when active/pending matches exist (0 extra API-Football calls)
  useEffect(() => {
    if (!hydrated || state.dataMode !== 'live' || !state.dataSourceUrl) return;
    const todayLegs = state.slipsByBucket.Today;
    const hasPendingOrLive =
      todayLegs.safeIds.length > 0 ||
      todayLegs.daily2Ids.length > 0 ||
      Boolean(state.unqualifiedSlips?.safe || state.unqualifiedSlips?.daily2);
    if (!hasPendingOrLive) return;

    const interval = window.setInterval(() => {
      void fetchLiveStateJson(state.dataSourceUrl, false);
    }, 5 * 60 * 1000);
    return () => window.clearInterval(interval);
  }, [
    hydrated,
    state.dataMode,
    state.dataSourceUrl,
    state.slipsByBucket.Today,
    state.unqualifiedSlips,
    fetchLiveStateJson,
  ]);

  const handleRefresh = () => {
    if (state.dataMode === 'live' && state.dataSourceUrl) {
      void fetchLiveStateJson(state.dataSourceUrl, true);
      return;
    }
    setRefreshing(true);
    window.setTimeout(() => {
      setRefreshing(false);
      notify(
        'info',
        'Preview Data Refreshed',
        'Add a raw GitHub URL in Settings for live sync.'
      );
    }, 300);
  };

  const handleUsePreview = () => {
    const fresh = createSeedState();
    setState((prev) => ({
      ...fresh,
      dataSourceUrl: 'manual-preview',
      timezoneOverride: prev.timezoneOverride,
    }));
    setSelectedDateIso(todayIsoDate());
    setSettingsOpen(false);
    notify('info', 'Switched to Preview Data');
  };

  const handleResetDemo = () => {
    const fresh = createSeedState();
    setState(fresh);
    setSelectedDateIso(todayIsoDate());
    setContextLane(null);
    setContextLegIds([]);
    setSelectedMatchId(fresh.fixtures[0]?.id ?? '');
    setSettingsOpen(false);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(fresh));
    } catch {
      // ignore
    }
    notify('info', 'Demo Data Reset', 'Restored sample Men’s football history and slips.');
  };

  const activeBucket: DateFilter | null = bucketForIsoDate(selectedDateIso);
  const bucketData = activeBucket ? state.slipsByBucket[activeBucket] : null;
  const fixtureMap = useMemo(
    () => new Map(state.fixtures.map((f) => [f.id, f])),
    [state.fixtures]
  );

  const safeLegs = useMemo(
    () =>
      (bucketData?.safeIds ?? [])
        .map((id) => fixtureMap.get(id))
        .filter((f): f is SlipLeg => Boolean(f)),
    [bucketData, fixtureMap]
  );

  const daily2Legs = useMemo(
    () =>
      (bucketData?.daily2Ids ?? [])
        .map((id) => fixtureMap.get(id))
        .filter((f): f is SlipLeg => Boolean(f)),
    [bucketData, fixtureMap]
  );

  const contextLegs = useMemo(
    () =>
      contextLegIds
        .map((id) => fixtureMap.get(id))
        .filter((f): f is SlipLeg => Boolean(f)),
    [contextLegIds, fixtureMap]
  );

  const handleSetLaneStatus = (lane: SlipLane, status: 'Won' | 'Lost' | 'Void') => {
    if (!activeBucket) return;
    const legs = lane === 'safe' ? safeLegs : daily2Legs;
    if (legs.length === 0) return;

    const dateIso = selectedDateIso;
    const combined = Number(computeCombinedOdds(legs).toFixed(2));
    const summary = legs.map((l) => `${l.homeTeam} ${l.pick}`).join(' + ');
    const primaryLeague = legs[0].league;
    const primaryMarket = legs.length === 1 ? legs[0].market : `${legs[0].market}`;
    const primaryReason = legs[0].reason;
    const outcomeNote =
      status === 'Won'
        ? 'Marked won in preview mode — stats and dual-dot calendar updated.'
        : status === 'Lost'
          ? 'Marked lost in preview mode — review Risk Check in AI Analyst.'
          : 'Postponed or voided in preview mode.';
    const historyId = `slip-${dateIso}-${lane}`;

    setState((prev) => {
      const existingIdx = prev.history.findIndex((h) => h.id === historyId);
      const entry: HistoryItem = {
        id: historyId,
        dateIso,
        lane,
        matchOrSlip: summary,
        league: primaryLeague,
        market: primaryMarket,
        marketCategory: inferMarketCategory(primaryMarket),
        odds: combined,
        score: status === 'Void' ? 'PPD' : 'FT',
        result: status,
        reason: primaryReason,
        outcomeNote,
      };

      const nextHistory =
        existingIdx >= 0
          ? prev.history.map((h, i) => (i === existingIdx ? entry : h))
          : [entry, ...prev.history];

      const prevCal = prev.calendarDays[dateIso] ?? {
        dateIso,
        safe: null,
        daily2: null,
      };

      return {
        ...prev,
        remoteStatsOverride: null,
        slipsByBucket: {
          ...prev.slipsByBucket,
          [activeBucket]: {
            ...prev.slipsByBucket[activeBucket],
            ...(lane === 'safe' ? { safeStatus: status } : { daily2Status: status }),
          },
        },
        history: nextHistory,
        calendarDays: {
          ...prev.calendarDays,
          [dateIso]: {
            ...prevCal,
            [lane]: {
              status,
              matchOrSlip: summary,
              league: primaryLeague,
              market: primaryMarket,
              odds: combined,
              score: status === 'Void' ? 'PPD' : 'FT',
              reason: primaryReason,
              outcomeNote,
            },
          },
        },
      };
    });

    notify(
      status === 'Won' ? 'success' : status === 'Lost' ? 'error' : 'info',
      `${lane === 'safe' ? 'Safe Anchor' : 'Daily 2.00'} marked ${status}`,
      'Scorecards, dual-dot calendar, and log updated.'
    );
  };

  const handleCopyLaneSlip = async (
    lane: SlipLane,
    legs: SlipLeg[],
    dateIso: string
  ) => {
    const label = formatShortDate(dateIso);
    try {
      await navigator.clipboard.writeText(
        buildSlipCopyText(lane, legs, label, state.timezoneOverride)
      );
      notify(
        'success',
        `${lane === 'safe' ? 'Safe Anchor' : 'Daily 2.00'} Copied`,
        'Clean text ready to share.'
      );
    } catch {
      notify('warning', 'Clipboard access blocked');
    }
  };

  const handleAskAiLane = (lane: SlipLane, legs: SlipLeg[]) => {
    if (legs.length === 0) return;
    setContextLane(lane);
    setContextLegIds(legs.map((l) => l.id));
    setSelectedMatchId(legs[0].id);
    setActiveTab('ai');
  };

  const handleAnalyzeMatch = (legId: string) => {
    setContextLane(null);
    setContextLegIds([]);
    setSelectedMatchId(legId);
    setActiveTab('ai');
  };

  const handleSwapIntoLane = (
    lane: SlipLane,
    legId: string,
    bucket: DateFilter,
    replaceIndex?: number
  ) => {
    const leg = fixtureMap.get(legId);
    if (!leg) return;

    setState((prev) => {
      const target = prev.slipsByBucket[bucket];
      const key = lane === 'safe' ? 'safeIds' : 'daily2Ids';
      const statusKey = lane === 'safe' ? 'safeStatus' : 'daily2Status';
      const currentIds = target[key];
      if (currentIds.includes(legId)) return prev;
      let nextIds: string[];
      if (currentIds.length < 2) {
        nextIds = [...currentIds, legId];
      } else {
        const slot =
          replaceIndex === 0 || replaceIndex === 1 ? replaceIndex : 1;
        nextIds = currentIds.map((id, i) => (i === slot ? legId : id));
      }

      return {
        ...prev,
        slipsByBucket: {
          ...prev.slipsByBucket,
          [bucket]: {
            ...target,
            [key]: nextIds,
            [statusKey]: 'Pending',
          },
        },
      };
    });

    notify(
      'success',
      `Swapped into ${lane === 'safe' ? 'Safe Anchor' : 'Daily 2.00'}`,
      `${leg.homeTeam} vs ${leg.awayTeam} (${formatOddsBadge(leg.odds)})`
    );
  };

  const handleAddCustomMatch = (fixture: SlipLeg) => {
    setState((prev) => ({
      ...prev,
      fixtures: [fixture, ...prev.fixtures],
    }));
    setContextLane(null);
    setContextLegIds([]);
    setSelectedMatchId(fixture.id);
    notify(
      'success',
      'Custom match added',
      `${fixture.homeTeam} vs ${fixture.awayTeam}`
    );
  };

  const handleDeleteCustomMatch = (id: string) => {
    setState((prev) => ({
      ...prev,
      fixtures: prev.fixtures.filter((f) => f.id !== id),
      slipsByBucket: {
        Today: {
          ...prev.slipsByBucket.Today,
          safeIds: prev.slipsByBucket.Today.safeIds.filter((x) => x !== id),
          daily2Ids: prev.slipsByBucket.Today.daily2Ids.filter((x) => x !== id),
        },
        Tomorrow: {
          ...prev.slipsByBucket.Tomorrow,
          safeIds: prev.slipsByBucket.Tomorrow.safeIds.filter((x) => x !== id),
          daily2Ids: prev.slipsByBucket.Tomorrow.daily2Ids.filter((x) => x !== id),
        },
        Upcoming: {
          ...prev.slipsByBucket.Upcoming,
          safeIds: prev.slipsByBucket.Upcoming.safeIds.filter((x) => x !== id),
          daily2Ids: prev.slipsByBucket.Upcoming.daily2Ids.filter((x) => x !== id),
        },
      },
    }));
    notify('info', 'Custom match removed');
  };

  const tabs: Array<{ id: MainTab; label: string; icon: typeof CalendarCheck2 }> = [
    { id: 'slips', label: "Today's Slips", icon: CalendarCheck2 },
    { id: 'ai', label: 'AI Match Analyst', icon: Bot },
    { id: 'results', label: 'Results & History', icon: BarChart3 },
  ];

  return (
    <div className="min-h-screen bg-[#F4F6F5] text-[#111827] flex flex-col">
      {/* Minimal Editorial Top Header */}
      <header className="sticky top-0 z-30 border-b border-[#E5E9E7] bg-white/95 backdrop-blur-sm">
        <div className="mx-auto max-w-[1220px] px-4 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-2.5 py-2.5">
            {/* Brand + Status Pills */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex h-7.5 w-7.5 items-center justify-center rounded-lg bg-[#0F6B4B] text-white">
                <Goal className="h-4 w-4" aria-hidden="true" />
              </div>
              <h1 className="text-[16.5px] font-bold tracking-tight text-[#111827] leading-none">
                PitchSlip
              </h1>
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                  state.dataMode === 'live'
                    ? 'bg-[#EEF2FF] text-[#3730A3]'
                    : 'bg-[#F1F5F9] text-[#475569] hover:text-[#111827]'
                }`}
              >
                {state.dataMode === 'live' ? 'Live state.json' : 'Preview Data'}
              </button>
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                className="hidden sm:inline-flex items-center rounded-full bg-[#ECF7F2] px-2.5 py-0.5 text-[11px] font-medium text-[#0F6B4B] whitespace-nowrap"
                title="Background alerts managed automatically via GitHub Actions"
              >
                Bot: Active
              </button>
            </div>

            {/* Compact Header Controls */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={refreshing}
                onClick={handleRefresh}
                className="inline-flex items-center gap-1 rounded-lg border border-[#E5E9E7] bg-white px-2.5 py-1.5 text-[11.5px] font-medium text-[#475569] hover:bg-[#F4F6F5] hover:text-[#111827] disabled:opacity-50 whitespace-nowrap"
                aria-label="Refresh data"
                title="Refresh data"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`}
                />
                <span className="hidden sm:inline">Refresh</span>
              </button>

              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                className="inline-flex items-center justify-center rounded-lg border border-[#E5E9E7] bg-white p-1.5 text-[#475569] hover:bg-[#F4F6F5] hover:text-[#111827]"
                aria-label="Settings"
                title="Settings"
              >
                <Settings className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* 3 Main Tabs Only */}
          <nav
            className="flex overflow-x-auto items-center gap-1 -mb-px"
            aria-label="Primary navigation"
          >
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-[12.5px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'border-[#0F6B4B] text-[#111827]'
                      : 'border-transparent text-[#64748B] hover:text-[#111827]'
                  }`}
                >
                  <Icon
                    className={`h-3.5 w-3.5 ${active ? 'text-[#0F6B4B]' : 'text-[#94A3B8]'}`}
                    aria-hidden="true"
                  />
                  {tab.label}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-[1220px] flex-1 px-4 sm:px-6 py-5">
        {activeTab === 'slips' && (
          <TodaysSlipTab
            selectedDateIso={selectedDateIso}
            onSelectDateIso={setSelectedDateIso}
            timezoneOverride={state.timezoneOverride}
            isHydrated={hydrated}
            fixtures={state.fixtures}
            calendarDays={state.calendarDays}
            safeLegs={safeLegs}
            safeStatus={bucketData?.safeStatus ?? 'Pending'}
            daily2Legs={daily2Legs}
            daily2Status={bucketData?.daily2Status ?? 'Pending'}
            weeklyRollout={state.weeklyRollout}
            extraSlips={state.extraSlips}
            unqualifiedSlips={state.unqualifiedSlips}
            scannedMatches={state.scannedMatches}
            onSetLaneStatus={handleSetLaneStatus}
            onCopyLaneSlip={handleCopyLaneSlip}
            onAskAiLane={handleAskAiLane}
            onAnalyzeMatch={handleAnalyzeMatch}
            onSwapIntoLane={handleSwapIntoLane}
          />
        )}

        {activeTab === 'ai' && (
          <PitchAiAnalystTab
            fixtures={state.fixtures}
            selectedMatchId={selectedMatchId}
            contextLane={contextLane}
            contextLegs={contextLegs}
            timezoneOverride={state.timezoneOverride}
            isHydrated={hydrated}
            onSelectMatchId={setSelectedMatchId}
            onOpenAddMatch={() => setAddMatchOpen(true)}
            onDeleteCustomMatch={handleDeleteCustomMatch}
            onClearSlipContext={() => {
              setContextLane(null);
              setContextLegIds([]);
            }}
          />
        )}

        {activeTab === 'results' && (
          <ResultsHistoryTab
            history={state.history}
            calendarDays={state.calendarDays}
            remoteStatsOverride={state.remoteStatsOverride}
            unqualifiedStats={state.unqualifiedStats}
            unqualifiedHistory={state.unqualifiedHistory}
            onExportedCsv={(count) =>
              notify('success', 'CSV exported', `${count} rows downloaded.`)
            }
          />
        )}
      </main>

      <footer className="border-t border-[#E5E9E7] bg-white/80 py-3.5">
        <div className="mx-auto max-w-[1220px] px-4 sm:px-6 flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-[#64748B]">
          <span>PitchSlip · Men&apos;s Daily Football Predictions</span>
          <span>
            {state.dataMode === 'live'
              ? 'Live state.json sync active with local cache fallback'
              : 'Preview Data mode · Saved locally in your browser'}
          </span>
        </div>
      </footer>

      <AddCustomMatchModal
        open={addMatchOpen}
        onClose={() => setAddMatchOpen(false)}
        onAdd={handleAddCustomMatch}
      />

      <DataSourceModal
        open={settingsOpen}
        dataSourceUrl={state.dataSourceUrl}
        dataMode={state.dataMode}
        timezoneOverride={state.timezoneOverride}
        lastScanUtc={state.lastScanUtc}
        apiCallsToday={state.apiCallsToday}
        loading={refreshing}
        onClose={() => setSettingsOpen(false)}
        onSaveUrl={(url) => void fetchLiveStateJson(url, true)}
        onChangeTimezone={(tz) => {
          setState((prev) => ({ ...prev, timezoneOverride: tz }));
          notify('info', 'Timezone updated', tz || 'Using browser local time.');
        }}
        onUsePreview={handleUsePreview}
        onResetDemo={handleResetDemo}
      />

      <PitchToasts
        toasts={toasts}
        onDismiss={(id) =>
          setToasts((prev) => prev.filter((t) => t.id !== id))
        }
      />
    </div>
  );
}
