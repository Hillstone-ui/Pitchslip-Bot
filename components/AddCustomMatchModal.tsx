'use client';

import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Plus, X } from 'lucide-react';
import { makeKickoffUtc } from '@/lib/pitch-utils';
import type {
  DateFilter,
  LineupStatus,
  SlipLeg,
} from '@/lib/pitch-types';

interface AddCustomMatchModalProps {
  open: boolean;
  onClose: () => void;
  onAdd: (fixture: SlipLeg) => void;
}

let customSeq = 1;
function makeCustomId(): string {
  return `fx-custom-${Date.now()}-${customSeq++}`;
}

export function AddCustomMatchModal({
  open,
  onClose,
  onAdd,
}: AddCustomMatchModalProps) {
  const [dateBucket, setDateBucket] = useState<DateFilter>('Today');
  const [league, setLeague] = useState('Premier League');
  const [homeTeam, setHomeTeam] = useState('');
  const [awayTeam, setAwayTeam] = useState('');
  const [homeRank, setHomeRank] = useState('');
  const [awayRank, setAwayRank] = useState('');
  const [kickoffTime, setKickoffTime] = useState('16:00');
  const [market, setMarket] = useState('Over/Under: Over 1.5');
  const [odds, setOdds] = useState('1.32');
  const [confidencePct, setConfidencePct] = useState('78');
  const [lineupStatus, setLineupStatus] = useState<LineupStatus>('Expected');
  const [reason, setReason] = useState('');
  const [keyRisk, setKeyRisk] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedOdds = Number(odds);
    const parsedConf = Math.min(98, Math.max(20, Number(confidencePct) || 74));
    if (
      !homeTeam.trim() ||
      !awayTeam.trim() ||
      !Number.isFinite(parsedOdds) ||
      parsedOdds < 1.01
    ) {
      return;
    }

    const [hStr, mStr] = kickoffTime.split(':');
    const hour = Math.min(23, Math.max(0, Number(hStr) || 15));
    const min = Math.min(59, Math.max(0, Number(mStr) || 0));
    const dayOffset = dateBucket === 'Today' ? 0 : dateBucket === 'Tomorrow' ? 1 : 2;

    onAdd({
      id: makeCustomId(),
      dateBucket,
      league: league.trim() || 'Club Football',
      homeTeam: homeTeam.trim(),
      awayTeam: awayTeam.trim(),
      homeRank: homeRank.trim() || undefined,
      awayRank: awayRank.trim() || undefined,
      kickoffUtc: makeKickoffUtc(dayOffset, hour, min),
      market: market.trim() || 'Over/Under: Over 1.5',
      pick: market.includes(':') ? market.split(':')[1].trim() : market.trim(),
      odds: Number(parsedOdds.toFixed(2)),
      reason:
        reason.trim() ||
        'Added manually for quick tactical review and slip testing.',
      keyRisk:
        keyRisk.trim() || 'Verify final starting XI closer to kickoff.',
      goalsForHome: 1.9,
      goalsAgainstHome: 0.9,
      goalsForAway: 1.3,
      goalsAgainstAway: 1.4,
      homeForm: ['W', 'W', 'D', 'W', 'L'],
      awayForm: ['D', 'L', 'W', 'D', 'L'],
      h2hNote: 'Custom fixture — check recent meetings before kickoff.',
      restNote: 'Standard fixture rest window.',
      fatigueFlag: false,
      lineupStatus,
      confidencePct: Math.round(parsedConf),
      isCustom: true,
    });

    setHomeTeam('');
    setAwayTeam('');
    setHomeRank('');
    setAwayRank('');
    setReason('');
    setKeyRisk('');
    onClose();
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-match-modal-title"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={onClose}
            className="absolute inset-0 bg-[#111827]/35 backdrop-blur-[2px]"
          />
          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98 }}
            transition={{ duration: 0.18 }}
            className="relative z-10 w-full max-w-lg rounded-2xl border border-[#E5E9E7] bg-white shadow-xl overflow-hidden"
          >
            <div className="flex items-center justify-between border-b border-[#E5E9E7] px-6 py-4 bg-[#FAFBFB]">
              <div>
                <h2
                  id="add-match-modal-title"
                  className="text-[16px] font-bold text-[#111827]"
                >
                  Add Custom Match
                </h2>
                <p className="text-[12px] text-[#64748B]">
                  Add any Men&apos;s football fixture for analysis and slip swaps
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg p-1.5 text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#111827]"
                aria-label="Close modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={handleSubmit}
              className="p-6 space-y-4 max-h-[80vh] overflow-y-auto"
            >
              <label className="block text-[12px]">
                <span className="font-semibold text-[#334155]">Date Bucket</span>
                <select
                  value={dateBucket}
                  onChange={(e) => setDateBucket(e.target.value as DateFilter)}
                  className="mt-1 w-full rounded-lg border border-[#E5E9E7] bg-white px-3 py-2 text-[13px] text-[#111827] focus:border-[#0F6B4B] focus:outline-none"
                >
                  <option value="Today">Today</option>
                  <option value="Tomorrow">Tomorrow</option>
                  <option value="Upcoming">Upcoming</option>
                </select>
              </label>

              <div className="grid grid-cols-3 gap-3">
                <label className="block text-[12px] col-span-2">
                  <span className="font-semibold text-[#334155]">Home Team</span>
                  <input
                    type="text"
                    required
                    value={homeTeam}
                    onChange={(e) => setHomeTeam(e.target.value)}
                    placeholder="e.g. Celtic"
                    className="mt-1 w-full rounded-lg border border-[#E5E9E7] bg-white px-3 py-2 text-[13px] text-[#111827] placeholder-[#94A3B8] focus:border-[#0F6B4B] focus:outline-none"
                  />
                </label>
                <label className="block text-[12px]">
                  <span className="font-semibold text-[#334155]">Rank</span>
                  <input
                    type="text"
                    value={homeRank}
                    onChange={(e) => setHomeRank(e.target.value)}
                    placeholder="1st"
                    className="mt-1 w-full rounded-lg border border-[#E5E9E7] bg-white px-3 py-2 text-[13px] text-[#111827] placeholder-[#94A3B8] focus:border-[#0F6B4B] focus:outline-none"
                  />
                </label>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <label className="block text-[12px] col-span-2">
                  <span className="font-semibold text-[#334155]">Away Team</span>
                  <input
                    type="text"
                    required
                    value={awayTeam}
                    onChange={(e) => setAwayTeam(e.target.value)}
                    placeholder="e.g. Aberdeen"
                    className="mt-1 w-full rounded-lg border border-[#E5E9E7] bg-white px-3 py-2 text-[13px] text-[#111827] placeholder-[#94A3B8] focus:border-[#0F6B4B] focus:outline-none"
                  />
                </label>
                <label className="block text-[12px]">
                  <span className="font-semibold text-[#334155]">Rank</span>
                  <input
                    type="text"
                    value={awayRank}
                    onChange={(e) => setAwayRank(e.target.value)}
                    placeholder="3rd"
                    className="mt-1 w-full rounded-lg border border-[#E5E9E7] bg-white px-3 py-2 text-[13px] text-[#111827] placeholder-[#94A3B8] focus:border-[#0F6B4B] focus:outline-none"
                  />
                </label>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <label className="block text-[12px] col-span-2">
                  <span className="font-semibold text-[#334155]">League</span>
                  <input
                    type="text"
                    value={league}
                    onChange={(e) => setLeague(e.target.value)}
                    placeholder="Premier League, La Liga, UAE Pro League..."
                    className="mt-1 w-full rounded-lg border border-[#E5E9E7] bg-white px-3 py-2 text-[13px] text-[#111827] focus:border-[#0F6B4B] focus:outline-none"
                  />
                </label>
                <label className="block text-[12px]">
                  <span className="font-semibold text-[#334155]">Kickoff (UTC)</span>
                  <input
                    type="text"
                    value={kickoffTime}
                    onChange={(e) => setKickoffTime(e.target.value)}
                    placeholder="16:00"
                    className="mt-1 w-full rounded-lg border border-[#E5E9E7] bg-white px-3 py-2 font-mono text-[13px] text-[#111827] focus:border-[#0F6B4B] focus:outline-none"
                  />
                </label>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <label className="block text-[12px] col-span-2">
                  <span className="font-semibold text-[#334155]">Market &amp; Pick</span>
                  <input
                    type="text"
                    required
                    value={market}
                    onChange={(e) => setMarket(e.target.value)}
                    placeholder="Double Chance: 1X"
                    className="mt-1 w-full rounded-lg border border-[#E5E9E7] bg-white px-3 py-2 text-[13px] text-[#111827] focus:border-[#0F6B4B] focus:outline-none"
                  />
                </label>
                <label className="block text-[12px]">
                  <span className="font-semibold text-[#334155]">Odds</span>
                  <input
                    type="number"
                    step="0.01"
                    min="1.05"
                    max="15"
                    required
                    value={odds}
                    onChange={(e) => setOdds(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#E5E9E7] bg-white px-3 py-2 font-mono text-[13px] text-[#111827] tabular-nums focus:border-[#0F6B4B] focus:outline-none"
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <label className="block text-[12px]">
                  <span className="font-semibold text-[#334155]">Est. Chance %</span>
                  <input
                    type="number"
                    min="20"
                    max="98"
                    value={confidencePct}
                    onChange={(e) => setConfidencePct(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#E5E9E7] bg-white px-3 py-2 font-mono text-[13px] text-[#111827] tabular-nums focus:border-[#0F6B4B] focus:outline-none"
                  />
                </label>
                <label className="block text-[12px]">
                  <span className="font-semibold text-[#334155]">Lineup Status</span>
                  <select
                    value={lineupStatus}
                    onChange={(e) => setLineupStatus(e.target.value as LineupStatus)}
                    className="mt-1 w-full rounded-lg border border-[#E5E9E7] bg-white px-3 py-2 text-[13px] text-[#111827] focus:border-[#0F6B4B] focus:outline-none"
                  >
                    <option value="Confirmed XI">Confirmed XI</option>
                    <option value="Expected">Expected</option>
                    <option value="Unconfirmed">Unconfirmed</option>
                  </select>
                </label>
              </div>

              <label className="block text-[12px]">
                <span className="font-semibold text-[#334155]">1-Line Reason</span>
                <input
                  type="text"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Concise plain-English explanation"
                  className="mt-1 w-full rounded-lg border border-[#E5E9E7] bg-white px-3 py-2 text-[13px] text-[#111827] placeholder-[#94A3B8] focus:border-[#0F6B4B] focus:outline-none"
                />
              </label>

              <label className="block text-[12px]">
                <span className="font-semibold text-[#334155]">Key Risk (optional)</span>
                <input
                  type="text"
                  value={keyRisk}
                  onChange={(e) => setKeyRisk(e.target.value)}
                  placeholder="Main factor that could disrupt the pick"
                  className="mt-1 w-full rounded-lg border border-[#E5E9E7] bg-white px-3 py-2 text-[13px] text-[#111827] placeholder-[#94A3B8] focus:border-[#0F6B4B] focus:outline-none"
                />
              </label>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#E5E9E7]">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-lg border border-[#E5E9E7] bg-white px-4 py-2 text-[13px] font-semibold text-[#475569] hover:bg-[#F4F6F5]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F6B4B] px-4 py-2 text-[13px] font-semibold text-white hover:bg-[#0D5A3F]"
                >
                  <Plus className="h-4 w-4" />
                  Save Match
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
