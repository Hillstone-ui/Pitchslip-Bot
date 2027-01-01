'use client';

import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Database, Globe, RefreshCw, RotateCcw, X } from 'lucide-react';

interface DataSourceModalProps {
  open: boolean;
  dataSourceUrl: string;
  dataMode: 'preview' | 'live';
  timezoneOverride: string;
  lastScanUtc: string;
  apiCallsToday: number;
  loading: boolean;
  onClose: () => void;
  onSaveUrl: (url: string) => void;
  onChangeTimezone: (tz: string) => void;
  onUsePreview: () => void;
  onResetDemo: () => void;
}

const TIMEZONES = [
  { value: '', label: 'Browser Local Time (Auto)' },
  { value: 'UTC', label: 'UTC' },
  { value: 'Africa/Nairobi', label: 'East Africa Time (EAT)' },
  { value: 'Europe/London', label: 'London (GMT / BST)' },
  { value: 'Asia/Dubai', label: 'Dubai (GST)' },
  { value: 'America/New_York', label: 'New York (ET)' },
];

export function DataSourceModal({
  open,
  dataSourceUrl,
  dataMode,
  timezoneOverride,
  lastScanUtc,
  apiCallsToday,
  loading,
  onClose,
  onSaveUrl,
  onChangeTimezone,
  onUsePreview,
  onResetDemo,
}: DataSourceModalProps) {
  const initialUrl =
    dataSourceUrl && dataSourceUrl.startsWith('https://') ? dataSourceUrl : '';
  const [urlInput, setUrlInput] = useState(initialUrl);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveUrl(urlInput.trim());
  };

  const formattedScan = (() => {
    const d = new Date(lastScanUtc);
    if (Number.isNaN(d.getTime())) return lastScanUtc;
    try {
      return new Intl.DateTimeFormat('en-GB', {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
        timeZone: timezoneOverride || 'UTC',
      }).format(d);
    } catch {
      return new Intl.DateTimeFormat('en-GB', {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
        timeZone: 'UTC',
      }).format(d);
    }
  })();

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="settings-modal-title"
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
            key={dataSourceUrl}
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98 }}
            transition={{ duration: 0.18 }}
            className="relative z-10 w-full max-w-lg rounded-2xl border border-[#E5E9E7] bg-white shadow-xl overflow-hidden"
          >
            <div className="flex items-center justify-between border-b border-[#E5E9E7] bg-[#FAFBFB] px-6 py-4">
              <div className="flex items-center gap-2.5">
                <div className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#ECF7F2] text-[#0F6B4B]">
                  <Database className="h-4 w-4" />
                </div>
                <div>
                  <h2
                    id="settings-modal-title"
                    className="text-[15px] font-bold text-[#111827]"
                  >
                    Data Source &amp; Settings
                  </h2>
                  <p className="text-[12px] text-[#64748B]">
                    Configure live GitHub <span className="font-mono">state.json</span> and display timezone
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg p-1.5 text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#111827]"
                aria-label="Close settings"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-5">
              {/* Source & Background Bot Status */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E5E9E7] bg-[#FAFBFB] px-4 py-3 text-[12px]">
                <div>
                  <div className="font-semibold text-[#111827]">
                    Source:{' '}
                    <span
                      className={
                        dataMode === 'live' ? 'text-[#3730A3]' : 'text-[#0F6B4B]'
                      }
                    >
                      {dataMode === 'live' ? 'Live state.json' : 'Preview Data'}
                    </span>
                  </div>
                  <div className="mt-0.5 text-[11px] text-[#64748B]">
                    Last scan: {formattedScan} · API calls today:{' '}
                    <span className="font-mono tabular-nums font-medium">
                      {apiCallsToday}
                    </span>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#DCFCE7] px-2.5 py-0.5 text-[11px] font-semibold text-[#15803D]">
                  Bot: Active
                </span>
              </div>

              {/* Raw GitHub state.json URL */}
              <label className="block text-[12px]">
                <span className="font-semibold text-[#334155]">
                  Raw GitHub <span className="font-mono">data/state.json</span> URL
                </span>
                <input
                  type="url"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  placeholder="https://raw.githubusercontent.com/<owner>/<repo>/main/data/state.json"
                  className="mt-1.5 w-full rounded-lg border border-[#E5E9E7] bg-white px-3 py-2 font-mono text-[12px] text-[#111827] placeholder-[#94A3B8] focus:border-[#0F6B4B] focus:outline-none"
                />
                <span className="mt-1.5 block text-[11px] text-[#64748B]">
                  Fetches over HTTPS and falls back to cached localStorage data if unreachable.
                </span>
              </label>

              {/* Optional Timezone Override */}
              <label className="block text-[12px]">
                <span className="inline-flex items-center gap-1.5 font-semibold text-[#334155]">
                  <Globe className="h-3.5 w-3.5 text-[#64748B]" />
                  Kickoff Timezone Override (optional)
                </span>
                <select
                  value={timezoneOverride}
                  onChange={(e) => onChangeTimezone(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-[#E5E9E7] bg-white px-3 py-2 text-[13px] text-[#111827] focus:border-[#0F6B4B] focus:outline-none"
                >
                  {TIMEZONES.map((tz) => (
                    <option key={tz.value || 'auto'} value={tz.value}>
                      {tz.label}
                    </option>
                  ))}
                </select>
              </label>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#E5E9E7]">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setUrlInput('');
                      onUsePreview();
                    }}
                    className="rounded-lg border border-[#E5E9E7] bg-white px-3 py-2 text-[12px] font-semibold text-[#475569] hover:bg-[#F4F6F5]"
                  >
                    Use Preview
                  </button>
                  <button
                    type="button"
                    onClick={onResetDemo}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#FEE2E2] px-3 py-2 text-[12px] font-semibold text-[#B91C1C] hover:bg-[#FECACA]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Reset Demo Data
                  </button>
                </div>

                <button
                  type="submit"
                  disabled={loading || !urlInput.trim()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F6B4B] px-4 py-2 text-[12px] font-semibold text-white hover:bg-[#0D5A3F] disabled:opacity-40 transition-colors"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                  {loading ? 'Fetching...' : 'Save & Fetch'}
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
