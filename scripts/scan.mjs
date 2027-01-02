/**
 * PitchSlip Live Scanner, Quantitative Scorer, Weekly Rollout,
 * Live Score Tracker & Telegram Notifier (Men's Football Only)
 * Zero external npm dependencies (Node.js 20+)
 *
 * Required GitHub Actions Secrets:
 *   FOOTBALL_API_KEY    - API-Football (api-sports.io) key (free tier: 100 req/day, 10 req/min)
 *   TELEGRAM_BOT_TOKEN  - BotFather token
 *   TELEGRAM_CHAT_ID    - Target chat/channel ID
 *   GEMINI_API_KEY      - Mandatory Gemini AI risk review (gemini-helium)
 *
 * Optional env vars:
 *   SCAN_MODE           - "morning" | "live" | "settle" | "auto" (default: "auto")
 *   DRY_RUN             - "true" to skip saving state.json and sending Telegram
 *   FORCE_SEND          - "true" to resend morning Telegram alert even if sent today
 *   PREFERRED_BOOKMAKER - Preferred sportsbook name for odds & quick-entry (default: "SportyBet")
 */

import fs from 'node:fs';
import path from 'node:path';

const STATE_PATH = path.resolve('data/state.json');
const API_BASE = 'https://v3.football.api-sports.io';
const GEMINI_INTERACTIONS_URL = 'https://generativelanguage.googleapis.com/v1beta/interactions';

const FOOTBALL_API_KEY = process.env.FOOTBALL_API_KEY || '';
const TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN || '';
const TELEGRAM_CHAT_ID = process.env.TELEGRAM_CHAT_ID || '';
const GEMINI_API_KEY = process.env.GEMINI_API_KEY || '';
const SCAN_MODE = (process.env.SCAN_MODE || 'auto').toLowerCase();
const DRY_RUN = process.env.DRY_RUN === 'true';
const FORCE_SEND = process.env.FORCE_SEND === 'true';
const PREFERRED_BOOKMAKER = (process.env.PREFERRED_BOOKMAKER || 'SportyBet').trim();
const DISPLAY_TZ = 'Africa/Nairobi'; // East Africa Time (EAT = UTC+3)

// API-Football free-tier safety limits
const MAX_FREE_ODDS_PAGE = 3;
const MAX_CALLS_PER_RUN = 28;
const MAX_CALLS_PER_MINUTE = 8; // Free plan allows 10/min
const MAX_ODDS_DIRECT_FIXTURES = 16;
const MAX_PREDICTION_CHECKS = 6;
const MAX_INJURY_CHECKS = 3;
const KICKOFF_BUFFER_MIN = 45;

// Weekly rollout budget (balanced-strict discipline, qualified slips only)
const WEEKLY_TARGETS = {
  safe: 7,
  daily2: 7,
};
const MAX_BONUS_SLIPS_PER_LANE_PER_DAY = 1;

// Qualified lane thresholds
const SAFE_RULE = {
  minOdds: 1.3,
  maxOdds: 1.4,
  allowedPicks: new Set(['1X', 'O1.5', 'Home']),
  maxSingleHomeOdd: 1.42,
  minLegConfidence: 68,
  minAvgEdge: -2.5,
};
const DAILY2_RULE = {
  minOdds: 1.9,
  maxOdds: 2.15,
  allowedPicks: new Set(['1X', 'O1.5', 'BTTS', 'Home']),
  minLegConfidence: 58,
  minAvgEdge: -1.0,
};

// Major Men's leagues & cups (API-Football league IDs)
const MENS_LEAGUE_IDS = new Set([
  2, 3, 848, // UEFA competitions
  39, 140, 135, 78, 61, // Top 5 Europe
  88, 94, 179, 144, 203, 218, 207, 119, 103, 113, // Major Europe domestic
  40, 141, 136, 79, // Strong 2nd tiers
  45, 48, 143, 137, 81, 66, // Domestic cups (penalized for rotation risk)
  301, 307, 253, 71, 128, 12, 20, // Global & regional Men's leagues/cups
]);

const CUP_LEAGUE_IDS = new Set([45, 48, 143, 137, 81, 66]);

const LEAGUE_PRIORITY = new Map([
  [2, 1], [39, 2], [140, 3], [135, 4], [78, 5], [61, 6],
  [3, 7], [848, 8], [88, 9], [94, 10], [40, 11], [179, 12],
  [144, 13], [203, 14], [307, 15], [301, 16], [141, 17], [136, 18],
  [79, 19], [253, 20], [71, 21], [128, 22], [218, 23], [207, 24],
  [119, 25], [103, 26], [113, 27], [12, 28], [20, 29],
  [45, 40], [48, 41], [143, 42], [137, 43], [81, 44], [66, 45],
]);

const EXCLUDED_KEYWORDS = [
  'women', 'woman', 'femin', 'fem.', 'wsl', 'nwsl',
  'u19', 'u20', 'u21', 'u23', 'youth', 'reserve', 'friendly',
];

const IN_PLAY_STATUSES = new Set(['1H', 'HT', '2H', 'ET', 'BT', 'P', 'LIVE', 'INT']);
const FINISHED_STATUSES = new Set(['FT', 'AET', 'PEN']);
const VOID_STATUSES = new Set(['PST', 'CANC', 'ABD', 'AWD', 'WO']);

let apiCallsUsed = 0;
const requestTimestamps = [];

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function todayUtcIso() {
  return new Date().toISOString().slice(0, 10);
}

function formatEatTime(utcIso) {
  const d = new Date(utcIso);
  if (Number.isNaN(d.getTime())) return '—';
  try {
    return `${new Intl.DateTimeFormat('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
      timeZone: DISPLAY_TZ,
    }).format(d)} EAT`;
  } catch {
    return utcIso;
  }
}

function isoWeekdayMon1(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const day = dt.getUTCDay();
  return day === 0 ? 7 : day;
}

function isoWeekKey(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const dayNum = dt.getUTCDay() || 7;
  dt.setUTCDate(dt.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(dt.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((dt - yearStart) / 86400000 + 1) / 7);
  return `${dt.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

function isMensClubMatch(leagueName, homeName, awayName) {
  const combined = `${leagueName} ${homeName} ${awayName}`.toLowerCase();
  return !EXCLUDED_KEYWORDS.some((kw) => combined.includes(kw));
}

function median(values) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function parsePct(val, fallback = 0) {
  if (val === undefined || val === null) return fallback;
  const num = Number(String(val).replace('%', '').trim());
  return Number.isFinite(num) ? num : fallback;
}

function parseAvg(val, fallback = 1.25) {
  const num = Number(val);
  return Number.isFinite(num) && num >= 0 ? num : fallback;
}

function parseFormArray(formStr) {
  if (!formStr || typeof formStr !== 'string') return null;
  const cleaned = formStr.toUpperCase().replace(/[^WDL]/g, '').slice(-5);
  return cleaned.length > 0 ? cleaned.split('') : null;
}

function formPointsRatio(formArr) {
  if (!formArr || formArr.length === 0) return 0.5;
  const pts = formArr.reduce((s, r) => s + (r === 'W' ? 3 : r === 'D' ? 1 : 0), 0);
  return pts / (formArr.length * 3);
}

function clamp(n, min, max) {
  return Math.max(min, Math.min(max, n));
}

function round2(n) {
  return Number(Number(n).toFixed(2));
}

function round1(n) {
  return Number(Number(n).toFixed(1));
}

function poissonCdf(lambda, k) {
  let term = Math.exp(-lambda);
  let sum = term;
  for (let i = 1; i <= k; i++) {
    term *= lambda / i;
    sum += term;
  }
  return sum;
}

function emptyLaneStats() {
  return {
    hit_rate_pct: 0,
    won: 0,
    lost: 0,
    void: 0,
    avg_odds_landed: 0,
    current_streak: 0,
    best_streak: 0,
    standby_days: 0,
    units_staked: 0,
    profit_units: 0,
    roi_pct: 0,
  };
}

function loadState() {
  try {
    if (fs.existsSync(STATE_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(STATE_PATH, 'utf8'));
      return {
        active_slips: parsed.active_slips || { safe: null, daily2: null },
        extra_slips: Array.isArray(parsed.extra_slips) ? parsed.extra_slips : [],
        unqualified_slips: parsed.unqualified_slips || { safe: null, daily2: null },
        history: Array.isArray(parsed.history) ? parsed.history : [],
        unqualified_history: Array.isArray(parsed.unqualified_history)
          ? parsed.unqualified_history
          : [],
        stats: parsed.stats || { safe: emptyLaneStats(), daily2: emptyLaneStats() },
        unqualified_stats: parsed.unqualified_stats || {
          safe: emptyLaneStats(),
          daily2: emptyLaneStats(),
        },
        market_stats: parsed.market_stats || {},
        weekly_rollout: parsed.weekly_rollout || null,
        scanned_matches: Array.isArray(parsed.scanned_matches) ? parsed.scanned_matches : [],
        last_scan_utc: parsed.last_scan_utc || new Date().toISOString(),
        api_calls_today: parsed.api_calls_today || 0,
        meta: {
          last_morning_sent_date: parsed.meta?.last_morning_sent_date || '',
          last_settled_ids: Array.isArray(parsed.meta?.last_settled_ids)
            ? parsed.meta.last_settled_ids
            : [],
          last_unqualified_settled_ids: Array.isArray(parsed.meta?.last_unqualified_settled_ids)
            ? parsed.meta.last_unqualified_settled_ids
            : [],
          standby_dates: parsed.meta?.standby_dates || { safe: [], daily2: [] },
          live_alerts_sent: parsed.meta?.live_alerts_sent || {},
        },
      };
    }
  } catch {
    // Fall back to fresh state
  }
  return {
    active_slips: { safe: null, daily2: null },
    extra_slips: [],
    unqualified_slips: { safe: null, daily2: null },
    history: [],
    unqualified_history: [],
    stats: { safe: emptyLaneStats(), daily2: emptyLaneStats() },
    unqualified_stats: { safe: emptyLaneStats(), daily2: emptyLaneStats() },
    market_stats: {},
    weekly_rollout: null,
    scanned_matches: [],
    last_scan_utc: new Date().toISOString(),
    api_calls_today: 0,
    meta: {
      last_morning_sent_date: '',
      last_settled_ids: [],
      last_unqualified_settled_ids: [],
      standby_dates: { safe: [], daily2: [] },
      live_alerts_sent: {},
    },
  };
}

function saveState(state) {
  const dir = path.dirname(STATE_PATH);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  fs.writeFileSync(STATE_PATH, JSON.stringify(state, null, 2) + '\n', 'utf8');
}

async function paceApiRequest() {
  const now = Date.now();
  while (requestTimestamps.length > 0 && now - requestTimestamps[0] > 61000) {
    requestTimestamps.shift();
  }
  if (requestTimestamps.length >= MAX_CALLS_PER_MINUTE) {
    const waitMs = Math.max(500, 61500 - (now - requestTimestamps[0]));
    console.log(`[API Pacing] Waiting ${Math.ceil(waitMs / 1000)}s to stay under 10 req/min...`);
    await sleep(waitMs);
  }
  requestTimestamps.push(Date.now());
}

async function apiGetWithPaging(endpoint) {
  await paceApiRequest();
  apiCallsUsed += 1;
  const res = await fetch(`${API_BASE}${endpoint}`, {
    headers: { 'x-apisports-key': FOOTBALL_API_KEY },
  });
  if (!res.ok) {
    throw new Error(`API-Football HTTP ${res.status} on ${endpoint}`);
  }
  const json = await res.json();
  if (json.errors && Object.keys(json.errors).length > 0) {
    throw new Error(`API-Football error: ${JSON.stringify(json.errors)}`);
  }
  return {
    response: json.response || [],
    current: Number(json.paging?.current || 1),
    total: Number(json.paging?.total || 1),
  };
}

async function apiGet(endpoint) {
  const { response } = await apiGetWithPaging(endpoint);
  return response;
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function stripHtmlTags(html) {
  return String(html ?? '')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

function verdictIcon(verdict) {
  if (verdict === 'APPROVE') return '✅';
  if (verdict === 'CAUTION') return '⚠️';
  if (verdict === 'REJECT') return '🚫';
  return '🤖';
}

function outcomeBadge(outcome) {
  const key = String(outcome || 'pending').toLowerCase();
  if (key === 'won') return '✅ WON';
  if (key === 'winning') return '🟢 WINNING';
  if (key === 'losing') return '🟠 LOSING';
  if (key === 'lost') return '❌ LOST';
  if (key === 'void') return '⚪ VOID';
  return '⏳ PENDING';
}

async function sendTelegram(text, options = {}) {
  const useHtml = options.parseMode !== 'plain';
  if (!TELEGRAM_BOT_TOKEN || !TELEGRAM_CHAT_ID) {
    console.log('[Telegram] Missing token/chat_id — skipping send.');
    return false;
  }
  const safeText = text.length > 4000 ? text.slice(0, 3980) + '\n…' : text;
  if (DRY_RUN) {
    console.log('[Telegram DRY_RUN]\n' + safeText);
    return true;
  }
  const url = `https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`;
  const payload = {
    chat_id: TELEGRAM_CHAT_ID,
    text: safeText,
    disable_web_page_preview: true,
    ...(useHtml ? { parse_mode: 'HTML' } : {}),
  };
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const body = await res.text();
    console.error(`[Telegram] Failed HTTP ${res.status}: ${body}`);
    if (useHtml && res.status === 400) {
      console.log('[Telegram] Retrying as plain text fallback...');
      return sendTelegram(stripHtmlTags(safeText), { parseMode: 'plain' });
    }
    return false;
  }
  console.log('[Telegram] Notification sent.');
  return true;
}

// ---------------------------------------------------------------------------
// 1. MULTI-BOOKMAKER CONSENSUS & ODDS EXTRACTION
// ---------------------------------------------------------------------------
function extractCandidates(oddsRows, fixtureMap) {
  const candidates = [];
  const nowMs = Date.now();
  const minKickoffMs = nowMs + KICKOFF_BUFFER_MIN * 60 * 1000;

  const seenBookmakers = new Set();
  let preferredMatchedLegs = 0;

  for (const row of oddsRows) {
    const fixtureId = row?.fixture?.id;
    const fx = fixtureMap.get(fixtureId);
    if (!fx) continue;

    const status = fx?.fixture?.status?.short;
    if (status && status !== 'NS' && status !== 'TBD') continue;

    const kickoffUtc = fx.fixture?.date || new Date().toISOString();
    const kickoffMs = new Date(kickoffUtc).getTime();
    if (Number.isFinite(kickoffMs) && kickoffMs < minKickoffMs) continue;

    const leagueId = Number(fx.league?.id);
    const leagueName = fx.league?.name || 'Men’s Football';
    const homeTeam = fx.teams?.home?.name || 'Home';
    const awayTeam = fx.teams?.away?.name || 'Away';
    if (!isMensClubMatch(leagueName, homeTeam, awayTeam)) continue;

    const isCup = CUP_LEAGUE_IDS.has(leagueId);
    const bookmakers = Array.isArray(row.bookmakers) ? row.bookmakers : [];
    if (bookmakers.length === 0) continue;

    const bucket = {
      dc1x: [], dcX2: [], dc12: [],
      o15: [], u15: [],
      bttsYes: [], bttsNo: [],
      home: [], draw: [], away: [],
    };
    const prefOdds = {
      dc1x: null, o15: null, bttsYes: null, home: null,
    };
    let prefExactName = null;
    const prefNeedle = PREFERRED_BOOKMAKER.toLowerCase();

    for (const bm of bookmakers) {
      const bmName = String(bm?.name || '').trim();
      if (bmName) seenBookmakers.add(bmName);
      const isPreferred = Boolean(prefNeedle && bmName.toLowerCase().includes(prefNeedle));
      if (isPreferred) prefExactName = bmName;

      const bets = Array.isArray(bm?.bets) ? bm.bets : [];
      for (const bet of bets) {
        const name = String(bet.name || '');
        const values = Array.isArray(bet.values) ? bet.values : [];
        const getOdd = (label) => {
          const found = values.find((v) => String(v.value) === label);
          const n = Number(found?.odd);
          return Number.isFinite(n) && n > 1.01 && n < 25 ? n : null;
        };

        if (name === 'Double Chance') {
          const v1x = getOdd('Home/Draw');
          const vx2 = getOdd('Draw/Away');
          const v12 = getOdd('Home/Away');
          if (v1x) {
            bucket.dc1x.push(v1x);
            if (isPreferred) prefOdds.dc1x = v1x;
          }
          if (vx2) bucket.dcX2.push(vx2);
          if (v12) bucket.dc12.push(v12);
        } else if (name === 'Goals Over/Under') {
          const vo = getOdd('Over 1.5');
          const vu = getOdd('Under 1.5');
          if (vo) {
            bucket.o15.push(vo);
            if (isPreferred) prefOdds.o15 = vo;
          }
          if (vu) bucket.u15.push(vu);
        } else if (name === 'Both Teams Score') {
          const vy = getOdd('Yes');
          const vn = getOdd('No');
          if (vy) {
            bucket.bttsYes.push(vy);
            if (isPreferred) prefOdds.bttsYes = vy;
          }
          if (vn) bucket.bttsNo.push(vn);
        } else if (name === 'Match Winner') {
          const vh = getOdd('Home');
          const vd = getOdd('Draw');
          const va = getOdd('Away');
          if (vh) {
            bucket.home.push(vh);
            if (isPreferred) prefOdds.home = vh;
          }
          if (vd) bucket.draw.push(vd);
          if (va) bucket.away.push(va);
        }
      }
    }

    const pushMarket = ({
      suffix, market, marketCategory, pick, oddsList, prefOdd, oppLists, minOdd, maxOdd,
    }) => {
      if (oddsList.length === 0) return;
      const med = median(oddsList);
      if (med < minOdd || med > maxOdd) return;

      const bestRaw = Math.max(...oddsList);
      const outlierFlag = oddsList.length >= 3 && bestRaw > med * 1.18;
      let selectedOdd = outlierFlag ? med : Math.min(bestRaw, med * 1.06);
      let bookmakerSource = 'Consensus';

      if (prefOdd && prefOdd >= minOdd && prefOdd <= maxOdd && !(oddsList.length >= 3 && prefOdd > med * 1.18)) {
        selectedOdd = prefOdd;
        bookmakerSource = prefExactName || PREFERRED_BOOKMAKER;
        preferredMatchedLegs += 1;
      }

      let fairImplied = 1 / med;
      const oppMedians = (oppLists || [])
        .filter((arr) => arr.length > 0)
        .map((arr) => median(arr));

      if (oppLists && oppMedians.length === oppLists.length) {
        const rawSum = 1 / med + oppMedians.reduce((s, o) => s + 1 / o, 0);
        if (rawSum > 0.9 && rawSum < 1.35) {
          fairImplied = (1 / med) / rawSum;
        }
      } else if (suffix === '1x' && bucket.away.length > 0) {
        const awayMed = median(bucket.away);
        const rawSum = 1 / med + 1 / awayMed;
        if (rawSum > 0.95 && rawSum < 1.25) {
          fairImplied = (1 / med) / rawSum;
        }
      }

      const sourceNote = `${oddsList.length} bookmaker(s)`;

      candidates.push({
        id: `api-${fixtureId}-${suffix}`,
        fixtureId,
        leagueId,
        league: leagueName,
        isCup,
        match: `${homeTeam} vs ${awayTeam}`,
        homeTeam,
        awayTeam,
        kickoff_utc: kickoffUtc,
        market,
        market_category: marketCategory,
        pick,
        odds: round2(selectedOdd),
        median_odds: round2(med),
        best_odds: round2(bestRaw),
        bookmakers_count: oddsList.length,
        bookmaker_source: bookmakerSource,
        outlier_filtered: outlierFlag,
        implied_prob_pct: round1((1 / selectedOdd) * 100),
        fair_prob_pct: round1(fairImplied * 100),
        reason: `${market} priced at ${round2(selectedOdd).toFixed(2)} across ${sourceNote}.`,
        lineup_status: 'Expected',
        confidence_pct: Math.round(fairImplied * 100),
        edge_pct: 0,
        score: Math.round(fairImplied * 100),
        has_prediction: false,
      });
    };

    pushMarket({
      suffix: '1x', market: 'Double Chance: 1X', marketCategory: 'Double Chance',
      pick: '1X', oddsList: bucket.dc1x, prefOdd: prefOdds.dc1x, oppLists: null, minOdd: 1.08, maxOdd: 1.55,
    });
    pushMarket({
      suffix: 'o15', market: 'Over/Under: Over 1.5', marketCategory: 'Over 1.5 Goals',
      pick: 'O1.5', oddsList: bucket.o15, prefOdd: prefOdds.o15, oppLists: [bucket.u15], minOdd: 1.12, maxOdd: 1.55,
    });
    pushMarket({
      suffix: 'btts', market: 'BTTS: Yes', marketCategory: 'BTTS',
      pick: 'BTTS', oddsList: bucket.bttsYes, prefOdd: prefOdds.bttsYes, oppLists: [bucket.bttsNo], minOdd: 1.42, maxOdd: 2.05,
    });
    pushMarket({
      suffix: 'home', market: '1X2: Home Win', marketCategory: 'Match Winner',
      pick: 'Home', oddsList: bucket.home, prefOdd: prefOdds.home, oppLists: [bucket.draw, bucket.away], minOdd: 1.18, maxOdd: 2.25,
    });
  }

  if (seenBookmakers.size > 0) {
    const names = [...seenBookmakers].sort();
    console.log(`[Bookmakers] API-Football returned ${names.length}: ${names.join(', ')}`);
    const hasPref = names.some((n) => n.toLowerCase().includes(PREFERRED_BOOKMAKER.toLowerCase()));
    console.log(
      hasPref
        ? `[Bookmakers] Preferred "${PREFERRED_BOOKMAKER}" MATCHED (${preferredMatchedLegs} market option(s)).`
        : `[Bookmakers] Preferred "${PREFERRED_BOOKMAKER}" not in feed — using multi-book consensus odds + ${PREFERRED_BOOKMAKER} quick-entry checklist.`
    );
  }

  return candidates;
}

// ---------------------------------------------------------------------------
// 2. ODDS FETCHING (FREE-TIER SAFE)
// ---------------------------------------------------------------------------
async function fetchTargetOdds(dateStr, filteredFixtures) {
  const checkedFixtureIds = new Set();
  const oddsErrors = new Map();
  if (filteredFixtures.length === 0) {
    return { oddsRows: [], checkedFixtureIds, oddsErrors };
  }

  const nowMs = Date.now();
  const minKoMs = nowMs + KICKOFF_BUFFER_MIN * 60 * 1000;

  // Prefer eligible (not-yet-started, >= 45m buffer) non-cup top leagues first
  const eligible = filteredFixtures
    .filter((fx) => {
      const koMs = new Date(fx.fixture?.date || 0).getTime();
      return !Number.isFinite(koMs) || koMs >= minKoMs;
    })
    .sort((a, b) => {
      const cupA = CUP_LEAGUE_IDS.has(Number(a.league?.id)) ? 1 : 0;
      const cupB = CUP_LEAGUE_IDS.has(Number(b.league?.id)) ? 1 : 0;
      if (cupA !== cupB) return cupA - cupB;
      const pa = LEAGUE_PRIORITY.get(Number(a.league?.id)) ?? 99;
      const pb = LEAGUE_PRIORITY.get(Number(b.league?.id)) ?? 99;
      if (pa !== pb) return pa - pb;
      return new Date(a.fixture?.date || 0) - new Date(b.fixture?.date || 0);
    });

  const allOddsRows = [];
  let calls = 0;
  const targets = eligible.slice(0, MAX_ODDS_DIRECT_FIXTURES);
  const reserveCalls = MAX_PREDICTION_CHECKS + 1;

  for (const fx of targets) {
    const fid = fx.fixture?.id;
    if (!fid) continue;
    if (apiCallsUsed >= MAX_CALLS_PER_RUN - reserveCalls) break;
    checkedFixtureIds.add(fid);
    calls += 1;
    try {
      // Proven Free-plan endpoint: /odds?fixture=<id> (avoids league+season & page>3 quirks)
      const rows = await apiGet(`/odds?fixture=${fid}`);
      allOddsRows.push(...rows);
      if (rows.length === 0) {
        console.log(`[Odds] Empty response for fixture ${fid} (${fx.teams?.home?.name} vs ${fx.teams?.away?.name}).`);
      }
    } catch (err) {
      const shortMsg = String(err?.message || 'error').slice(0, 110);
      oddsErrors.set(fid, shortMsg);
      console.warn(`[Scan] Skipping fixture ${fid} odds: ${shortMsg}`);
      if (/requests|limit|quota/i.test(shortMsg)) {
        console.warn('[Scan] Hit API quota/rate limit — stopping further odds calls.');
        break;
      }
    }
  }

  console.log(
    `[Scan] Direct odds check: ${calls}/${eligible.length} eligible fixture(s) queried → ${allOddsRows.length} odds entries (${oddsErrors.size} error(s)).`
  );
  return { oddsRows: allOddsRows, checkedFixtureIds, oddsErrors };
}

// ---------------------------------------------------------------------------
// 3. REAL /predictions & /injuries SCORING ENGINE
// ---------------------------------------------------------------------------
async function enrichWithPredictions(candidates) {
  if (candidates.length === 0) return candidates;

  const byFixture = new Map();
  for (const c of candidates) {
    const existing = byFixture.get(c.fixtureId) || {
      fixtureId: c.fixtureId,
      isCup: c.isCup,
      leaguePriority: LEAGUE_PRIORITY.get(c.leagueId) ?? 99,
      maxBooks: 0,
      marketCount: 0,
    };
    existing.maxBooks = Math.max(existing.maxBooks, c.bookmakers_count);
    existing.marketCount += 1;
    byFixture.set(c.fixtureId, existing);
  }

  const shortlistedIds = [...byFixture.values()]
    .sort((a, b) => {
      if (a.isCup !== b.isCup) return a.isCup ? 1 : -1;
      if (a.maxBooks !== b.maxBooks) return b.maxBooks - a.maxBooks;
      if (a.leaguePriority !== b.leaguePriority) return a.leaguePriority - b.leaguePriority;
      return b.marketCount - a.marketCount;
    })
    .slice(0, MAX_PREDICTION_CHECKS)
    .map((f) => f.fixtureId);

  const predMap = new Map();
  for (const fixtureId of shortlistedIds) {
    if (apiCallsUsed >= MAX_CALLS_PER_RUN - 2) break;
    try {
      const rows = await apiGet(`/predictions?fixture=${fixtureId}`);
      if (rows[0]) predMap.set(fixtureId, rows[0]);
    } catch (err) {
      console.warn(`[Predictions] Skipping fixture ${fixtureId}: ${err.message}`);
    }
  }
  console.log(`[Predictions] Loaded real stats for ${predMap.size}/${shortlistedIds.length} shortlisted fixture(s).`);

  const injuryMap = new Map();
  for (const fixtureId of [...predMap.keys()].slice(0, MAX_INJURY_CHECKS)) {
    if (apiCallsUsed >= MAX_CALLS_PER_RUN) break;
    try {
      const rows = await apiGet(`/injuries?fixture=${fixtureId}`);
      if (Array.isArray(rows) && rows.length > 0) injuryMap.set(fixtureId, rows);
    } catch (err) {
      console.warn(`[Injuries] Skipping fixture ${fixtureId}: ${err.message}`);
    }
  }
  if (injuryMap.size > 0) {
    console.log(`[Injuries] Checked absences for ${injuryMap.size} fixture(s).`);
  }

  return candidates.map((c) => {
    const pred = predMap.get(c.fixtureId);
    const injuries = injuryMap.get(c.fixtureId) || [];
    const injuryCount = injuries.length;
    const keyInjuryNames = injuries.slice(0, 2).map((i) => i.player?.name).filter(Boolean);
    const cupPenalty = c.isCup ? 8 : 0;
    const injuryPenalty = injuryCount >= 5 ? 8 : injuryCount >= 3 ? 4 : 0;

    if (!pred) {
      const baseConf = clamp(c.fair_prob_pct - 6 - cupPenalty, 25, 72);
      return {
        ...c,
        confidence_pct: Math.round(baseConf),
        edge_pct: 0,
        score: Math.round(baseConf),
        key_risk: c.isCup
          ? 'Domestic cup rotation risk; stats unavailable.'
          : 'Pre-match prediction feed unavailable; consensus odds only.',
      };
    }

    const homePct = parsePct(pred.predictions?.percent?.home, 38) / 100;
    const drawPct = parsePct(pred.predictions?.percent?.draw, 28) / 100;

    const homeTeamData = pred.teams?.home || {};
    const awayTeamData = pred.teams?.away || {};

    const hFormArr =
      parseFormArray(homeTeamData.league?.form) ||
      parseFormArray(homeTeamData.last_5?.form) ||
      null;
    const aFormArr =
      parseFormArray(awayTeamData.league?.form) ||
      parseFormArray(awayTeamData.last_5?.form) ||
      null;

    const hGF = parseAvg(
      homeTeamData.league?.goals?.for?.average?.total ?? homeTeamData.last_5?.goals?.for?.average,
      1.4
    );
    const hGA = parseAvg(
      homeTeamData.league?.goals?.against?.average?.total ?? homeTeamData.last_5?.goals?.against?.average,
      1.15
    );
    const aGF = parseAvg(
      awayTeamData.league?.goals?.for?.average?.total ?? awayTeamData.last_5?.goals?.for?.average,
      1.2
    );
    const aGA = parseAvg(
      awayTeamData.league?.goals?.against?.average?.total ?? awayTeamData.last_5?.goals?.against?.average,
      1.35
    );

    const compAttHome = parsePct(pred.comparison?.att?.home, 50) / 100;
    const compDefHome = parsePct(pred.comparison?.def?.home, 50) / 100;
    const compFormHome = parsePct(pred.comparison?.form?.home, 50) / 100;

    const h2hRows = Array.isArray(pred.h2h) ? pred.h2h.slice(0, 6) : [];
    let h2hH = 0, h2hD = 0, h2hA = 0, h2hBtts = 0, h2hO15 = 0;
    for (const m of h2hRows) {
      const hg = Number(m.goals?.home ?? 0);
      const ag = Number(m.goals?.away ?? 0);
      if (hg > 0 && ag > 0) h2hBtts += 1;
      if (hg + ag >= 2) h2hO15 += 1;
      const homeWasSame = m.teams?.home?.name === c.homeTeam;
      if (hg === ag) h2hD += 1;
      else if ((hg > ag && homeWasSame) || (ag > hg && !homeWasSame)) h2hH += 1;
      else h2hA += 1;
    }
    const h2hNote =
      h2hRows.length > 0
        ? `Last ${h2hRows.length} H2H: ${h2hH}W-${h2hD}D-${h2hA}L (O1.5: ${h2hO15}/${h2hRows.length}, BTTS: ${h2hBtts}/${h2hRows.length}).`
        : 'Limited recent H2H history.';

    const lambdaHome = clamp((hGF + aGA) / 2, 0.35, 3.6);
    const lambdaAway = clamp((aGF + hGA) / 2, 0.25, 3.2);
    const lambdaTotal = lambdaHome + lambdaAway;

    const hFormRatio = formPointsRatio(hFormArr);
    const aFormRatio = formPointsRatio(aFormArr);
    const formSwing = (hFormRatio - aFormRatio) * 0.06;

    let modelProb = c.fair_prob_pct / 100;
    let marketReason = '';

    if (c.pick === '1X') {
      const base = homePct + drawPct;
      const compAdj = (compDefHome + compFormHome - 1) * 0.05 + formSwing * 0.5;
      modelProb = clamp(base * 0.68 + (c.fair_prob_pct / 100) * 0.32 + compAdj, 0.45, 0.94);
      marketReason = `1X model ${(modelProb * 100).toFixed(0)}% (H ${Math.round(homePct * 100)}% / D ${Math.round(drawPct * 100)}%, avg ${hGF.toFixed(1)}–${hGA.toFixed(1)} goals).`;
    } else if (c.pick === 'Home') {
      const compAdj = (compAttHome + compDefHome - 1) * 0.06 + formSwing * 0.7;
      modelProb = clamp(homePct * 0.62 + (c.fair_prob_pct / 100) * 0.38 + compAdj, 0.35, 0.9);
      marketReason = `Home win model ${(modelProb * 100).toFixed(0)}% (${Math.round(compAttHome * 100)}% att rating, ${c.homeTeam} ${hGF.toFixed(1)} GF/g).`;
    } else if (c.pick === 'O1.5') {
      const poissonO15 = 1 - poissonCdf(lambdaTotal, 1);
      const h2hBoost = h2hRows.length >= 3 ? (h2hO15 / h2hRows.length - 0.7) * 0.06 : 0;
      modelProb = clamp(poissonO15 * 0.65 + (c.fair_prob_pct / 100) * 0.35 + h2hBoost, 0.45, 0.95);
      marketReason = `Expected ${lambdaTotal.toFixed(2)} goals (Poisson O1.5 ${(poissonO15 * 100).toFixed(0)}%, avg ${hGF.toFixed(1)}/${aGF.toFixed(1)} scored).`;
    } else if (c.pick === 'BTTS') {
      const poissonBtts = (1 - Math.exp(-lambdaHome)) * (1 - Math.exp(-lambdaAway));
      const h2hBoost = h2hRows.length >= 3 ? (h2hBtts / h2hRows.length - 0.5) * 0.08 : 0;
      modelProb = clamp(poissonBtts * 0.62 + (c.fair_prob_pct / 100) * 0.38 + h2hBoost, 0.28, 0.85);
      marketReason = `Both-score Poisson ${(poissonBtts * 100).toFixed(0)}% (xG proxy ${lambdaHome.toFixed(2)} vs ${lambdaAway.toFixed(2)}).`;
    }

    const edgePct = (modelProb - c.fair_prob_pct / 100) * 100;
    const consensusBonus = Math.min(4, Math.max(0, c.bookmakers_count - 1));
    const confidenceScore = clamp(
      modelProb * 86 + clamp(edgePct, -8, 12) * 1.4 + consensusBonus - cupPenalty - injuryPenalty,
      25,
      96
    );

    const risks = [];
    if (c.isCup) risks.push('Domestic cup rotation risk');
    if (injuryCount > 0) {
      risks.push(`${injuryCount} listed absence(s)${keyInjuryNames.length ? ` (${keyInjuryNames.join(', ')})` : ''}`);
    }
    if (edgePct < -1) risks.push(`Tight pricing (${edgePct.toFixed(1)}% vs fair)`);
    if (c.outlier_filtered) risks.push('Outlier bookmaker price capped to consensus');
    if (pred.predictions?.advice && String(pred.predictions.advice).length < 70) {
      risks.push(`Feed note: ${pred.predictions.advice}`);
    }

    return {
      ...c,
      has_prediction: true,
      model_prob_pct: round1(modelProb * 100),
      edge_pct: round1(edgePct),
      confidence_pct: Math.round(confidenceScore),
      score: Math.round(confidenceScore + edgePct * 1.8),
      goals_for_home: round2(hGF),
      goals_against_home: round2(hGA),
      goals_for_away: round2(aGF),
      goals_against_away: round2(aGA),
      home_form: hFormArr || ['W', 'D', 'W', 'D', 'L'],
      away_form: aFormArr || ['D', 'L', 'W', 'D', 'L'],
      h2h_note: h2hNote,
      reason: marketReason,
      key_risk: risks.length > 0 ? risks.join(' · ') : 'Confirm starting XI 60 minutes before kickoff.',
      lineup_status: injuryCount > 0 ? 'Unconfirmed' : 'Expected',
    };
  });
}

// ---------------------------------------------------------------------------
// 4. QUALIFIED & UNQUALIFIED FALLBACK SELECTION
// ---------------------------------------------------------------------------
function pickBestCombo(candidates, opts) {
  const {
    minOdds, maxOdds, allowedPicks, minLegConfidence, minAvgEdge,
    maxSingleHomeOdd, excludeFixtures = new Set(), requirePredictionsFallback = true,
  } = opts;

  const targetMid = (minOdds + maxOdds) / 2;
  const usable = candidates.filter((c) => {
    if (excludeFixtures.has(c.fixtureId)) return false;
    if (allowedPicks && !allowedPicks.has(c.pick)) return false;
    if (maxSingleHomeOdd && c.pick === 'Home' && c.odds > maxSingleHomeOdd) return false;
    if (c.confidence_pct < minLegConfidence) return false;
    if (requirePredictionsFallback && !c.has_prediction && c.bookmakers_count < 2) return false;
    return true;
  });

  let best = null;
  let bestRank = -Infinity;

  for (const leg of usable) {
    if (leg.odds >= minOdds && leg.odds <= maxOdds) {
      if (leg.edge_pct < minAvgEdge) continue;
      const distPenalty = Math.abs(leg.odds - targetMid) * 28;
      const rank = leg.score + (leg.has_prediction ? 10 : 0) - distPenalty;
      if (rank > bestRank) {
        best = [leg];
        bestRank = rank;
      }
    }
  }

  const capped = [...usable].sort((a, b) => b.score - a.score).slice(0, 40);
  for (let i = 0; i < capped.length; i++) {
    for (let j = i + 1; j < capped.length; j++) {
      if (capped[i].fixtureId === capped[j].fixtureId) continue;
      const combined = capped[i].odds * capped[j].odds;
      if (combined < minOdds || combined > maxOdds) continue;

      const avgEdge = (capped[i].edge_pct + capped[j].edge_pct) / 2;
      if (avgEdge < minAvgEdge) continue;

      const avgScore = (capped[i].score + capped[j].score) / 2;
      const distPenalty = Math.abs(combined - targetMid) * 28;
      const hasBothPred = capped[i].has_prediction && capped[j].has_prediction ? 8 : 0;
      const rank = avgScore + hasBothPred - distPenalty;
      if (rank > bestRank) {
        best = [capped[i], capped[j]];
        bestRank = rank;
      }
    }
  }

  return best;
}

function diagnoseFailedRules(legs, rule) {
  const reasons = [];
  if (!legs || legs.length === 0) return reasons;
  const combined = legs.reduce((acc, l) => acc * l.odds, 1);
  if (combined < rule.minOdds || combined > rule.maxOdds) {
    reasons.push(`Odds ${combined.toFixed(2)} outside ${rule.minOdds.toFixed(2)}–${rule.maxOdds.toFixed(2)} target`);
  }
  const minConf = Math.min(...legs.map((l) => l.confidence_pct));
  if (minConf < rule.minLegConfidence) {
    reasons.push(`Confidence ${minConf}% < ${rule.minLegConfidence}% minimum`);
  }
  const avgEdge = legs.reduce((s, l) => s + l.edge_pct, 0) / legs.length;
  if (avgEdge < rule.minAvgEdge) {
    reasons.push(`Edge ${avgEdge >= 0 ? '+' : ''}${avgEdge.toFixed(1)}% below ${rule.minAvgEdge}% floor`);
  }
  if (legs.some((l) => !rule.allowedPicks.has(l.pick))) {
    reasons.push('Higher-variance market outside Safe rules');
  }
  if (legs.some((l) => !l.has_prediction && l.bookmakers_count < 2)) {
    reasons.push('Single bookmaker / no prediction feed');
  }
  if (legs.some((l) => l.isCup)) {
    reasons.push('Domestic cup rotation risk');
  }
  if (reasons.length === 0) {
    reasons.push('Did not clear combined strict threshold');
  }
  return reasons;
}

function pickUnqualifiedFallback(candidates, rule, excludeFixtures = new Set()) {
  if (candidates.length === 0) return null;

  // 1. Try closest-quality combo strictly inside target range with relaxed conf/edge
  let legs = pickBestCombo(candidates, {
    minOdds: rule.minOdds,
    maxOdds: rule.maxOdds,
    allowedPicks: null,
    minLegConfidence: 0,
    minAvgEdge: -100,
    excludeFixtures,
    requirePredictionsFallback: false,
  });

  // 2. Widen odds slightly if nothing landed inside exact range
  if (!legs) {
    legs = pickBestCombo(candidates, {
      minOdds: Math.max(1.08, rule.minOdds - 0.25),
      maxOdds: rule.maxOdds + 0.35,
      allowedPicks: null,
      minLegConfidence: 0,
      minAvgEdge: -100,
      excludeFixtures,
      requirePredictionsFallback: false,
    });
  }

  // 3. Last resort on ultra-quiet days: single highest-scoring available leg
  if (!legs) {
    const remaining = candidates
      .filter((c) => !excludeFixtures.has(c.fixtureId))
      .sort((a, b) => b.score - a.score);
    if (remaining[0]) legs = [remaining[0]];
  }

  return legs;
}

function buildSlipObject(dateStr, lane, legs, opts = {}) {
  if (!legs || legs.length === 0) return null;
  const { isBonus = false, qualified = true, failedRules = [] } = opts;
  const cleanLeg = ({ fixtureId: _f, leagueId: _l, isCup: _c, score: _s, has_prediction: _hp, ...rest }) => ({
    ...rest,
    match_status: 'NS',
    elapsed: null,
    live_score: null,
    live_outcome: 'pending',
  });
  const combinedOdds = round2(legs.reduce((acc, l) => acc * l.odds, 1));
  const avgConfidence = Math.round(legs.reduce((acc, l) => acc + l.confidence_pct, 0) / legs.length);
  const avgEdge = round1(legs.reduce((acc, l) => acc + l.edge_pct, 0) / legs.length);

  const idSuffix = !qualified ? '-unq' : isBonus ? '-bonus' : '';
  return {
    id: `${dateStr}-${lane}${idSuffix}`,
    date: dateStr,
    lane,
    is_bonus: isBonus,
    qualified,
    failed_rules: failedRules,
    status: 'Pending',
    combined_odds: combinedOdds,
    avg_confidence_pct: avgConfidence,
    avg_edge_pct: avgEdge,
    legs: legs.map(cleanLeg),
  };
}

function rawToFixtureIds(candidates, slip) {
  const map = new Map(candidates.map((c) => [c.id, c.fixtureId]));
  return slip.legs.map((l) => map.get(l.id)).filter(Boolean);
}

// ---------------------------------------------------------------------------
// 5. MANDATORY GEMINI AI RISK REVIEW (Interactions API REST)
// ---------------------------------------------------------------------------
async function runGeminiReview(slipsToReview) {
  if (slipsToReview.length === 0) return new Map();
  if (!GEMINI_API_KEY) {
    throw new Error(
      'Missing GEMINI_API_KEY. Add GEMINI_API_KEY under GitHub → Settings → Secrets and variables → Actions (Gemini review is required).'
    );
  }

  const summaries = slipsToReview
    .map((s) => {
      const legsText = s.legs
        .map(
          (l) =>
            `${l.match} (${l.league}, ${formatEatTime(l.kickoff_utc)}) | ${l.market} @ ${l.odds.toFixed(2)} | Conf ${l.confidence_pct}% | Edge ${l.edge_pct >= 0 ? '+' : ''}${l.edge_pct.toFixed(1)}% | Books ${l.bookmakers_count} | ${l.reason} | Risk: ${l.key_risk}`
        )
        .join(' ; ');
      const tag = !s.qualified ? 'NOT QUALIFIED FALLBACK' : s.is_bonus ? 'BONUS CARRYOVER' : 'QUALIFIED';
      return `Slot "${s.id}" (${s.lane === 'safe' ? 'Safe Anchor' : 'Daily 2.00'} [${tag}], combined ${s.combined_odds.toFixed(2)}): ${legsText}`;
    })
    .join('\n');

  const payload = {
    model: 'gemini-helium',
    system_instruction:
      'You are a disciplined Men’s football risk reviewer. Audit shortlisted picks for hidden risks (cup rotation, tight/negative edge, outlier odds, conflicting stats). Return APPROVE for solid picks, CAUTION for acceptable picks with a clear caveat, or REJECT only if there is a clear serious flaw. Keep summaries under 18 words.',
    input: `Review these candidate slips and return JSON:\n\n${summaries}`,
    generation_config: { thinking_level: 'low' },
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          reviews: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                slot: { type: 'string' },
                verdict: { type: 'string', enum: ['APPROVE', 'CAUTION', 'REJECT'] },
                summary: { type: 'string' },
              },
              required: ['slot', 'verdict', 'summary'],
            },
          },
        },
        required: ['reviews'],
      },
    },
    store: false,
  };

  const res = await fetch(GEMINI_INTERACTIONS_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': GEMINI_API_KEY,
      'User-Agent': 'aistudio-build',
    },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const errText = await res.text();
    const hint =
      res.status === 403 || res.status === 400
        ? ' (Check GEMINI_API_KEY secret in GitHub Settings)'
        : res.status === 429
          ? ' (Gemini API quota/rate limit reached)'
          : '';
    throw new Error(`Gemini review failed HTTP ${res.status}${hint}: ${errText.slice(0, 200)}`);
  }

  const data = await res.json();
  let outputText = data.output_text;
  if (!outputText && Array.isArray(data.steps)) {
    const trailing = [...data.steps].reverse().find((st) => st.type === 'model_output');
    if (trailing && Array.isArray(trailing.content)) {
      outputText = trailing.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
    }
  }
  if (!outputText) {
    throw new Error('Gemini review returned empty output.');
  }
  const parsed = JSON.parse(outputText.trim());
  const map = new Map();
  for (const r of parsed.reviews || []) {
    if (r.slot && r.verdict) {
      map.set(r.slot, { verdict: r.verdict, summary: String(r.summary || '').slice(0, 140) });
    }
  }
  console.log(`[Gemini] Reviewed ${map.size} shortlisted slip(s) (REQUIRED check passed).`);
  return map;
}

// ---------------------------------------------------------------------------
// 6. EVALUATION, LIVE TRACKING & SETTLEMENT
// ---------------------------------------------------------------------------
function inferMarketCategory(market) {
  const m = String(market || '').toLowerCase();
  if (m.includes('btts') || m.includes('both teams')) return 'BTTS';
  if (m.includes('over') || m.includes('o1.5') || m.includes('goals')) return 'Over 1.5 Goals';
  if (m.includes('1x') || m.includes('x2') || m.includes('double')) return 'Double Chance';
  return 'Match Winner';
}

function evaluateLiveLegOutcome(leg, fixture) {
  const short = fixture?.fixture?.status?.short || 'NS';
  const elapsed = fixture?.fixture?.status?.elapsed ?? null;

  if (VOID_STATUSES.has(short)) {
    return { status: 'Void', liveOutcome: 'void', score: short, matchStatus: short, elapsed };
  }
  const hasScore = fixture?.goals?.home !== null && fixture?.goals?.home !== undefined;
  const hg = Number(fixture?.goals?.home ?? 0);
  const ag = Number(fixture?.goals?.away ?? 0);
  const score = hasScore && (IN_PLAY_STATUSES.has(short) || FINISHED_STATUSES.has(short)) ? `${hg}-${ag}` : null;

  if (!IN_PLAY_STATUSES.has(short) && !FINISHED_STATUSES.has(short)) {
    return { status: 'Pending', liveOutcome: 'pending', score, matchStatus: short, elapsed };
  }

  const market = String(leg.market || '').toLowerCase();
  const isFinal = FINISHED_STATUSES.has(short);

  let hit = false;
  let irreversible = false;
  if (market.includes('1x')) hit = hg >= ag;
  else if (market.includes('x2')) hit = ag >= hg;
  else if (market.includes('over 1.5')) { hit = hg + ag >= 2; irreversible = hit; }
  else if (market.includes('over 2.5')) { hit = hg + ag >= 3; irreversible = hit; }
  else if (market.includes('btts')) { hit = hg > 0 && ag > 0; irreversible = hit; }
  else if (market.includes('home win') || leg.pick === 'Home') hit = hg > ag;
  else return { status: isFinal ? 'Void' : 'Pending', liveOutcome: isFinal ? 'void' : 'pending', score, matchStatus: short, elapsed };

  if (isFinal) {
    return { status: hit ? 'Won' : 'Lost', liveOutcome: hit ? 'won' : 'lost', score, matchStatus: short, elapsed };
  }
  return {
    status: 'Pending',
    liveOutcome: irreversible ? 'won' : hit ? 'winning' : 'losing',
    score,
    matchStatus: short,
    elapsed,
  };
}

function calcRoiMetrics(items) {
  const wonItems = items.filter((h) => h.result === 'Won');
  const won = wonItems.length;
  const lost = items.filter((h) => h.result === 'Lost').length;
  const voided = items.filter((h) => h.result === 'Void').length;
  const units_staked = won + lost;
  const profit_units = round2(
    items.reduce((sum, h) => {
      if (h.result === 'Won') return sum + ((Number(h.odds) || 1) - 1);
      if (h.result === 'Lost') return sum - 1;
      return sum;
    }, 0)
  );
  const roi_pct = units_staked > 0 ? round1((profit_units / units_staked) * 100) : 0;
  const hit_rate_pct = units_staked > 0 ? round1((won / units_staked) * 100) : 0;
  const avg_odds_landed =
    wonItems.length > 0
      ? round2(wonItems.reduce((s, h) => s + (Number(h.odds) || 0), 0) / wonItems.length)
      : 0;
  return { won, lost, void: voided, units_staked, profit_units, roi_pct, hit_rate_pct, avg_odds_landed };
}

function recalcLaneStats(history, lane, standbyDaysCount = 0) {
  const items = history.filter((h) => h.lane === lane);
  const metrics = calcRoiMetrics(items);
  const chrono = [...items]
    .filter((h) => h.result === 'Won' || h.result === 'Lost')
    .sort((a, b) => a.date.localeCompare(b.date));

  let best_streak = 0;
  let running = 0;
  for (const h of chrono) {
    if (h.result === 'Won') {
      running += 1;
      if (running > best_streak) best_streak = running;
    } else running = 0;
  }

  let current_streak = 0;
  for (let i = chrono.length - 1; i >= 0; i--) {
    if (chrono[i].result === 'Won') current_streak += 1;
    else break;
  }

  return { ...metrics, current_streak, best_streak, standby_days: standbyDaysCount };
}

function recalcMarketStats(history) {
  const categories = ['Double Chance', 'Over 1.5 Goals', 'BTTS', 'Match Winner'];
  const out = {};
  for (const cat of categories) {
    const items = history.filter((h) => (h.market_category || inferMarketCategory(h.market)) === cat);
    out[cat] = calcRoiMetrics(items);
  }
  return out;
}

function gatherAllPendingSlips(state) {
  const qualified = [];
  const unqualified = [];

  for (const lane of ['safe', 'daily2']) {
    const s = state.active_slips?.[lane];
    if (s && s.status === 'Pending' && Array.isArray(s.legs) && s.legs.length > 0) {
      qualified.push({ slip: s, lane, histId: `slip-${s.date}-${lane}` });
    }
  }
  if (Array.isArray(state.extra_slips)) {
    state.extra_slips.forEach((s, idx) => {
      if (s && s.status === 'Pending' && Array.isArray(s.legs) && s.legs.length > 0) {
        const lane = s.lane === 'daily2' ? 'daily2' : 'safe';
        qualified.push({ slip: s, lane, histId: s.id || `slip-${s.date}-${lane}-b${idx}` });
      }
    });
  }
  for (const lane of ['safe', 'daily2']) {
    const s = state.unqualified_slips?.[lane];
    if (s && s.status === 'Pending' && Array.isArray(s.legs) && s.legs.length > 0) {
      unqualified.push({ slip: s, lane, histId: s.id || `slip-${s.date}-${lane}-unq` });
    }
  }
  return { qualified, unqualified };
}

async function runLiveAndSettle(state, options = { sendLiveAlerts: true }) {
  const meta = state.meta || {
    last_morning_sent_date: '',
    last_settled_ids: [],
    last_unqualified_settled_ids: [],
    standby_dates: { safe: [], daily2: [] },
    live_alerts_sent: {},
  };
  if (!meta.live_alerts_sent) meta.live_alerts_sent = {};
  if (!meta.last_unqualified_settled_ids) meta.last_unqualified_settled_ids = [];

  const { qualified, unqualified } = gatherAllPendingSlips(state);
  const allTargets = [...qualified, ...unqualified];

  if (allTargets.length === 0) {
    console.log('[Live/Settle] No pending slips to check (0 API calls).');
    return;
  }

  // Collect only unique dates for pending fixtures that have kicked off (or are within 5m of KO)
  const nowMs = Date.now();
  const startedLegs = allTargets.flatMap((t) =>
    t.slip.legs
      .map((l) => ({
        fxId: String(l.id || '').match(/^api-(\d+)-/)?.[1] || '',
        dateStr: String(l.kickoff_utc || t.slip.date || '').slice(0, 10),
        koMs: new Date(l.kickoff_utc).getTime(),
      }))
      .filter(
        (item) =>
          item.fxId &&
          /^\d{4}-\d{2}-\d{2}$/.test(item.dateStr) &&
          (!Number.isFinite(item.koMs) || nowMs >= item.koMs - 5 * 60 * 1000)
      )
  );

  if (startedLegs.length === 0) {
    console.log('[Live/Settle] No active or finished matches to check yet (0 API calls).');
    return;
  }

  const wantedIds = new Set(startedLegs.map((x) => x.fxId));
  const datesToCheck = [...new Set(startedLegs.map((x) => x.dateStr))].slice(0, 3);
  const byId = new Map();
  for (const d of datesToCheck) {
    const dayFixtures = await apiGet(`/fixtures?date=${d}`);
    for (const f of dayFixtures) {
      const id = String(f.fixture?.id || '');
      if (wantedIds.has(id)) byId.set(id, f);
    }
  }

  const liveNotifications = [];
  const seenFixturesForAlerts = new Set();
  const settledQualifiedMessages = [];
  const settledUnqualifiedMessages = [];
  const settledSet = new Set(meta.last_settled_ids || []);
  const settledUnqSet = new Set(meta.last_unqualified_settled_ids || []);

  const processGroup = (targets, isQualifiedGroup) => {
    for (const { slip, lane, histId } of targets) {
      const legResults = slip.legs.map((leg) => {
        const fxId = String(leg.id || '').match(/^api-(\d+)-/)?.[1];
        const fx = fxId ? byId.get(fxId) : null;
        if (!fx) {
          return {
            status: 'Pending',
            liveOutcome: leg.live_outcome || 'pending',
            score: leg.live_score || null,
            matchStatus: leg.match_status || 'NS',
            elapsed: leg.elapsed ?? null,
          };
        }
        const ev = evaluateLiveLegOutcome(leg, fx);

        // Update live fields directly on leg object inside state
        leg.match_status = ev.matchStatus;
        leg.elapsed = ev.elapsed;
        leg.live_score = ev.score;
        leg.live_outcome = ev.liveOutcome;

        // Deduplicated live HT & Goal Telegram alerts
        if (options.sendLiveAlerts && fxId && !seenFixturesForAlerts.has(fxId)) {
          seenFixturesForAlerts.add(fxId);
          const prev = meta.live_alerts_sent[fxId] || { score: null, status: null };
          const statusTag = ev.matchStatus === 'HT' ? 'HT' : `${ev.matchStatus}${ev.elapsed ? ` ${ev.elapsed}'` : ''}`;
          const laneDot = !isQualifiedGroup ? '🔴' : lane === 'safe' ? '🟢' : '🟣';
          const laneTag = isQualifiedGroup
            ? lane === 'safe' ? 'Safe Anchor' : 'Daily 2.00'
            : `NOT QUALIFIED (${lane === 'safe' ? 'Safe' : 'Daily 2.00'})`;
          const pickTag = escapeHtml(sportsbookMarketLabel(leg));
          const matchHtml = escapeHtml(leg.match);
          const scoreHtml = escapeHtml(ev.score || '0-0');

          if (ev.matchStatus === 'HT' && prev.status !== 'HT') {
            liveNotifications.push(
              `⏸ <b>HALF-TIME</b> · <b>${matchHtml}</b>  <code>${scoreHtml}</code>\n${laneDot} <i>${escapeHtml(laneTag)}</i> · <code>${pickTag}</code> · <b>${outcomeBadge(ev.liveOutcome)}</b>`
            );
          } else if (
            IN_PLAY_STATUSES.has(ev.matchStatus) &&
            ev.matchStatus !== 'HT' &&
            ev.score &&
            prev.score &&
            prev.score !== ev.score
          ) {
            liveNotifications.push(
              `⚽ <b>GOAL!</b> <code>${escapeHtml(statusTag)}</code> · <b>${matchHtml}</b>  <code>${scoreHtml}</code>\n${laneDot} <i>${escapeHtml(laneTag)}</i> · <code>${pickTag}</code> · <b>${outcomeBadge(ev.liveOutcome)}</b>`
            );
          }

          if (ev.score || ev.matchStatus) {
            meta.live_alerts_sent[fxId] = {
              score: ev.score || prev.score,
              status: ev.matchStatus,
            };
          }
        }

        return ev;
      });

      if (legResults.some((r) => r.status === 'Pending')) continue;

      const hasLoss = legResults.some((r) => r.status === 'Lost');
      const allVoid = legResults.every((r) => r.status === 'Void');
      const finalStatus = hasLoss ? 'Lost' : allVoid ? 'Void' : 'Won';
      const scoreStr = legResults.map((r) => r.score || '—').join(' · ');
      const oddsNum = Number(slip.combined_odds) || 1;
      const profitUnits =
        finalStatus === 'Won' ? round2(oddsNum - 1) : finalStatus === 'Lost' ? -1 : 0;

      slip.status = finalStatus;

      if (isQualifiedGroup) {
        if (!settledSet.has(histId)) {
          state.history = state.history.filter((h) => h.id !== histId);
          state.history.unshift({
            id: histId,
            date: slip.date,
            lane,
            is_bonus: Boolean(slip.is_bonus),
            match: slip.legs.map((l) => `${l.match} (${l.pick || l.market})`).join(' + '),
            league: slip.legs[0]?.league || 'Men’s Football',
            market: slip.legs[0]?.market || 'Combo',
            market_category:
              slip.legs[0]?.market_category || inferMarketCategory(slip.legs[0]?.market),
            odds: oddsNum,
            score: scoreStr,
            result: finalStatus,
            profit_units: profitUnits,
            reason: slip.legs[0]?.reason || 'Quantitative live scan selection.',
            notes: `Settled automatically (${scoreStr}, ${profitUnits >= 0 ? '+' : ''}${profitUnits.toFixed(2)}u).`,
          });
          settledSet.add(histId);

          const emoji = finalStatus === 'Won' ? '✅' : finalStatus === 'Lost' ? '❌' : '⚪';
          const laneDot = lane === 'safe' ? '🟢' : '🟣';
          const label = `${lane === 'safe' ? 'Safe Anchor' : 'Daily 2.00'}${slip.is_bonus ? ' · Carryover' : ''}`;
          const plText = `${profitUnits >= 0 ? '+' : ''}${profitUnits.toFixed(2)}u`;
          settledQualifiedMessages.push(
            `${emoji} <b>${finalStatus.toUpperCase()}</b> · ${laneDot} <b>${escapeHtml(label)}</b> <code>${escapeHtml(slip.date)}</code>\n<blockquote>💰 <b>Odds:</b> <code>@${oddsNum.toFixed(2)}</code>  ·  📈 <b>P/L:</b> <code>${plText}</code>\n🏁 <b>FT Score:</b> <code>${escapeHtml(scoreStr)}</code></blockquote>`
          );
        }
      } else {
        if (!settledUnqSet.has(histId)) {
          state.unqualified_history = state.unqualified_history.filter((h) => h.id !== histId);
          state.unqualified_history.unshift({
            id: histId,
            date: slip.date,
            lane,
            match: slip.legs.map((l) => `${l.match} (${l.pick || l.market})`).join(' + '),
            league: slip.legs[0]?.league || 'Men’s Football',
            market: slip.legs[0]?.market || 'Fallback',
            odds: oddsNum,
            score: scoreStr,
            result: finalStatus,
            profit_units: profitUnits,
            failed_rules: slip.failed_rules || [],
          });
          settledUnqSet.add(histId);

          const emoji = finalStatus === 'Won' ? '✅' : finalStatus === 'Lost' ? '❌' : '⚪';
          const label = `NOT QUALIFIED · ${lane === 'safe' ? 'Safe' : 'Daily 2.00'}`;
          const plText = `${profitUnits >= 0 ? '+' : ''}${profitUnits.toFixed(2)}u`;
          settledUnqualifiedMessages.push(
            `🔴 ${emoji} <b>PAPER-TRACK ${finalStatus.toUpperCase()}</b> · <i>${escapeHtml(label)}</i> <code>${escapeHtml(slip.date)}</code>\n<blockquote>💰 <b>Odds:</b> <code>@${oddsNum.toFixed(2)}</code>  ·  <b>P/L:</b> <code>${plText}</code>\n🏁 <b>FT Score:</b> <code>${escapeHtml(scoreStr)}</code></blockquote>`
          );
        }
      }
    }
  };

  processGroup(qualified, true);
  processGroup(unqualified, false);

  const standbySafeCount = (meta.standby_dates?.safe || []).length;
  const standbyDaily2Count = (meta.standby_dates?.daily2 || []).length;

  state.stats = {
    safe: recalcLaneStats(state.history, 'safe', standbySafeCount),
    daily2: recalcLaneStats(state.history, 'daily2', standbyDaily2Count),
  };
  state.unqualified_stats = {
    safe: recalcLaneStats(state.unqualified_history, 'safe', 0),
    daily2: recalcLaneStats(state.unqualified_history, 'daily2', 0),
  };
  state.market_stats = recalcMarketStats(state.history);

  // Trim live_alerts_sent map to last 80 fixtures
  const alertEntries = Object.entries(meta.live_alerts_sent);
  if (alertEntries.length > 80) {
    meta.live_alerts_sent = Object.fromEntries(alertEntries.slice(-80));
  }

  state.meta = {
    ...meta,
    last_settled_ids: [...settledSet].slice(-120),
    last_unqualified_settled_ids: [...settledUnqSet].slice(-120),
  };

  if (liveNotifications.length > 0) {
    await sendTelegram(liveNotifications.join('\n\n'));
  }

  if (settledQualifiedMessages.length > 0 || settledUnqualifiedMessages.length > 0) {
    const parts = [...settledQualifiedMessages, ...settledUnqualifiedMessages];
    const safeRoi = state.stats.safe;
    const d2Roi = state.stats.daily2;
    const safePl = `${safeRoi.profit_units >= 0 ? '+' : ''}${safeRoi.profit_units.toFixed(2)}u`;
    const d2Pl = `${d2Roi.profit_units >= 0 ? '+' : ''}${d2Roi.profit_units.toFixed(2)}u`;
    const footer = `\n\n<blockquote><b>📊 Official ROI (1u flat · qualified only)</b>\n🟢 Safe Anchor: <code>${safePl}</code> (<code>${safeRoi.roi_pct}%</code>)\n🟣 Daily 2.00: <code>${d2Pl}</code> (<code>${d2Roi.roi_pct}%</code>)</blockquote>`;
    await sendTelegram(parts.join('\n\n') + footer);
  } else if (liveNotifications.length === 0) {
    console.log('[Live/Settle] Updated match status; no new HT/Goal/FT alerts.');
  }
}

function sportsbookMarketLabel(leg) {
  const rawPick = String(leg?.pick || '').trim();
  const rawMarket = String(leg?.market || '').trim();
  const p = rawPick.toUpperCase();
  const m = rawMarket.toLowerCase();

  if (p === 'O1.5' || m.includes('over 1.5')) return 'Over 1.5 Goals';
  if (p === 'U1.5' || m.includes('under 1.5')) return 'Under 1.5 Goals';
  if (p === 'O2.5' || m.includes('over 2.5')) return 'Over 2.5 Goals';
  if (p === 'U2.5' || m.includes('under 2.5')) return 'Under 2.5 Goals';
  if (p === '1X' || m.includes('1x') || m.includes('home/draw')) return 'Double Chance 1X';
  if (p === 'X2' || m.includes('x2') || m.includes('draw/away')) return 'Double Chance X2';
  if (p === '12' || m.includes('home/away')) return 'Double Chance 12';
  if (p === 'BTTS' || p === 'BTTS YES' || (m.includes('btts') && m.includes('yes'))) return 'BTTS Yes';
  if (p === 'BTTS NO' || (m.includes('btts') && m.includes('no'))) return 'BTTS No';
  if (p === 'HOME' || p === '1' || m.includes('home win')) return 'Home Win (1X2)';
  if (p === 'AWAY' || p === '2' || m.includes('away win')) return 'Away Win (1X2)';
  if (p === 'DRAW' || p === 'X' || m === 'draw') return 'Draw (1X2)';
  return rawMarket || rawPick;
}

function formatQuickEntryTelegram(entries) {
  const valid = entries.filter((e) => e?.slip?.legs?.length);
  if (valid.length === 0) return '';

  const sections = valid.map(({ label, slip }) => {
    const lines = slip.legs.map(
      (l) =>
        `• <code>${escapeHtml(formatEatTime(l.kickoff_utc))}</code> ${escapeHtml(l.match)} → <code>${escapeHtml(sportsbookMarketLabel(l))}</code> <code>@${Number(l.odds).toFixed(2)}</code>`
    );
    return `<b>${escapeHtml(label)}</b>\n${lines.join('\n')}\n<i>Combined:</i> <code>@${Number(slip.combined_odds).toFixed(2)}</code>`;
  });

  return `<blockquote><b>📋 QUICK ENTRY</b>\n${sections.join('\n\n')}\n<i>Confirm exact odds before placing.</i></blockquote>`;
}

function formatSlipTelegram(dateStr, laneTitle, slip, isUnqualified = false) {
  const isDaily2 = slip?.lane === 'daily2' || /daily\s*2/i.test(laneTitle);
  const isBonus = Boolean(slip?.is_bonus || /carryover/i.test(laneTitle));
  const laneDot = isUnqualified ? '🔴' : isBonus ? '💎' : isDaily2 ? '🟣' : '🟢';

  if (!slip || !slip.legs || slip.legs.length === 0) {
    return `${laneDot} <b>PITCHSLIP · ${escapeHtml(laneTitle.toUpperCase())}</b>  <code>${escapeHtml(dateStr)}</code>\n<i>No qualified picks cleared today’s discipline rules.</i>`;
  }

  const header = isUnqualified
    ? `🔴 <b>NOT QUALIFIED · HIGH RISK</b> — <i>${escapeHtml(laneTitle)}</i>\n⚠️ <i>Paper-track only (excluded from official ROI &amp; stats)</i>`
    : `${laneDot} <b>PITCHSLIP · ${escapeHtml(laneTitle.toUpperCase())}</b>\n📅 <code>${escapeHtml(dateStr)}</code>  ·  ⏰ <i>East Africa Time (EAT)</i>`;

  const legCards = slip.legs.map((l, i) => {
    const edgeVal = Number(l.edge_pct || 0);
    const edgeEmoji = edgeVal >= 0 ? '📈' : '📉';
    const edgeStr = `${edgeVal >= 0 ? '+' : ''}${edgeVal.toFixed(1)}%`;
    const confStr = l.confidence_pct ? `${l.confidence_pct}%` : '—';
    const choiceLabel = escapeHtml(sportsbookMarketLabel(l));
    return [
      `<blockquote><b>${i + 1}. ${escapeHtml(l.match)}</b>`,
      `🏆 <i>${escapeHtml(l.league)}</i>  ·  🕒 <code>${escapeHtml(formatEatTime(l.kickoff_utc))}</code>`,
      `🎯 <b>Choice:</b> <code>${choiceLabel}</code>   💰 <b><code>@${Number(l.odds).toFixed(2)}</code></b>`,
      `📊 Conf <code>${confStr}</code> · ${edgeEmoji} Edge <code>${edgeStr}</code> · <i>${l.bookmakers_count || 1} books</i>`,
      `💡 <i>${escapeHtml(l.reason)}</i></blockquote>`,
    ].join('\n');
  });

  const combinedLine = `${laneDot} <b>Combined Odds:</b> <code>@${Number(slip.combined_odds).toFixed(2)}</code>`;
  const failedLine =
    isUnqualified && Array.isArray(slip.failed_rules) && slip.failed_rules.length > 0
      ? `\n🚫 <b>Failed rule(s):</b> <i>${escapeHtml(slip.failed_rules.join('; '))}</i>`
      : '';
  const aiLine = slip.ai_verdict
    ? `\n${verdictIcon(slip.ai_verdict)} <b>Gemini AI:</b> <code>${escapeHtml(slip.ai_verdict)}</code>${slip.ai_note ? ` — <i>${escapeHtml(slip.ai_note)}</i>` : ''}`
    : '';

  return [header, ...legCards, `${combinedLine}${failedLine}${aiLine}`].join('\n');
}

// ---------------------------------------------------------------------------
// 7. MORNING SCAN PIPELINE
// ---------------------------------------------------------------------------
async function runMorningScan(state) {
  const dateStr = todayUtcIso();
  const wk = isoWeekKey(dateStr);
  const dayOfWeek = isoWeekdayMon1(dateStr);

  const meta = state.meta || {
    last_morning_sent_date: '',
    last_settled_ids: [],
    last_unqualified_settled_ids: [],
    standby_dates: { safe: [], daily2: [] },
    live_alerts_sent: {},
  };
  if (!meta.standby_dates) meta.standby_dates = { safe: [], daily2: [] };

  const weekPlacedBeforeToday = { safe: 0, daily2: 0 };
  for (const h of state.history) {
    if (h.date && isoWeekKey(h.date) === wk && h.date !== dateStr) {
      if (h.lane === 'daily2') weekPlacedBeforeToday.daily2 += 1;
      else weekPlacedBeforeToday.safe += 1;
    }
  }

  const expectedBeforeToday = Math.max(0, dayOfWeek - 1);
  const safeDeficit = Math.max(0, expectedBeforeToday - weekPlacedBeforeToday.safe);
  const daily2Deficit = Math.max(0, expectedBeforeToday - weekPlacedBeforeToday.daily2);

  const fixtures = await apiGet(`/fixtures?date=${dateStr}&status=NS`);
  const filteredFixtures = fixtures.filter(
    (fx) =>
      MENS_LEAGUE_IDS.has(Number(fx.league?.id)) &&
      isMensClubMatch(
        fx.league?.name || '',
        fx.teams?.home?.name || '',
        fx.teams?.away?.name || ''
      )
  );
  const fixtureMap = new Map(filteredFixtures.map((fx) => [fx.fixture?.id, fx]));
  console.log(`[Scan] Found ${filteredFixtures.length} target Men's fixtures for ${dateStr}.`);

  const { oddsRows: allOddsRows, checkedFixtureIds, oddsErrors } = await fetchTargetOdds(
    dateStr,
    filteredFixtures
  );
  const rawCandidates = extractCandidates(allOddsRows, fixtureMap);
  console.log(`[Scan] Extracted ${rawCandidates.length} multi-bookmaker market option(s).`);

  const candidates = await enrichWithPredictions(rawCandidates);

  const usedFixtures = new Set();

  let safeSlip = buildSlipObject(
    dateStr,
    'safe',
    pickBestCombo(candidates, { ...SAFE_RULE, excludeFixtures: usedFixtures }),
    { isBonus: false, qualified: true }
  );
  if (safeSlip) {
    rawToFixtureIds(candidates, safeSlip).forEach((id) => usedFixtures.add(id));
  }

  let daily2Slip = buildSlipObject(
    dateStr,
    'daily2',
    pickBestCombo(candidates, { ...DAILY2_RULE, excludeFixtures: usedFixtures }),
    { isBonus: false, qualified: true }
  );
  if (daily2Slip) {
    rawToFixtureIds(candidates, daily2Slip).forEach((id) => usedFixtures.add(id));
  }

  // Carryover bonus slips (qualified only)
  const extraSlips = [];
  if (safeDeficit >= 1 && weekPlacedBeforeToday.safe + (safeSlip ? 1 : 0) < WEEKLY_TARGETS.safe) {
    for (let i = 0; i < MAX_BONUS_SLIPS_PER_LANE_PER_DAY; i++) {
      const bonusSafe = buildSlipObject(
        dateStr,
        'safe',
        pickBestCombo(candidates, { ...SAFE_RULE, excludeFixtures: usedFixtures }),
        { isBonus: true, qualified: true }
      );
      if (!bonusSafe) break;
      rawToFixtureIds(candidates, bonusSafe).forEach((id) => usedFixtures.add(id));
      extraSlips.push(bonusSafe);
    }
  }
  if (daily2Deficit >= 1 && weekPlacedBeforeToday.daily2 + (daily2Slip ? 1 : 0) < WEEKLY_TARGETS.daily2) {
    for (let i = 0; i < MAX_BONUS_SLIPS_PER_LANE_PER_DAY; i++) {
      const bonusDaily2 = buildSlipObject(
        dateStr,
        'daily2',
        pickBestCombo(candidates, { ...DAILY2_RULE, excludeFixtures: usedFixtures }),
        { isBonus: true, qualified: true }
      );
      if (!bonusDaily2) break;
      rawToFixtureIds(candidates, bonusDaily2).forEach((id) => usedFixtures.add(id));
      extraSlips.push(bonusDaily2);
    }
  }

  // Mandatory Gemini review on qualified slips
  const allQualified = [safeSlip, daily2Slip, ...extraSlips].filter(Boolean);
  const aiReviews = await runGeminiReview(allQualified);
  const geminiRejectReasons = new Map();

  const applyQualifiedReview = (slip) => {
    if (!slip) return null;
    const rev = aiReviews.get(slip.id);
    if (!rev) return slip;
    if (rev.verdict === 'REJECT') {
      console.log(`[Gemini] Rejected ${slip.id}: ${rev.summary}`);
      geminiRejectReasons.set(slip.lane, rev.summary);
      return null;
    }
    return { ...slip, ai_verdict: rev.verdict, ai_note: rev.summary };
  };

  safeSlip = applyQualifiedReview(safeSlip);
  daily2Slip = applyQualifiedReview(daily2Slip);
  const approvedExtras = extraSlips.map(applyQualifiedReview).filter(Boolean);

  const hasAnyQualified = Boolean(safeSlip || daily2Slip || approvedExtras.length > 0);

  // Build NOT QUALIFIED fallback slips ONLY if ZERO qualified slips exist for today
  let unqSafe = null;
  let unqDaily2 = null;

  if (!hasAnyQualified && candidates.length > 0) {
    const unqUsed = new Set();
    const safeLegs = pickUnqualifiedFallback(candidates, SAFE_RULE, unqUsed);
    if (safeLegs) {
      const failed = diagnoseFailedRules(safeLegs, SAFE_RULE);
      if (geminiRejectReasons.has('safe')) {
        failed.push(`Gemini rejected: ${geminiRejectReasons.get('safe')}`);
      }
      unqSafe = buildSlipObject(dateStr, 'safe', safeLegs, {
        isBonus: false,
        qualified: false,
        failedRules: failed,
      });
      rawToFixtureIds(candidates, unqSafe).forEach((id) => unqUsed.add(id));
    }

    const daily2Legs = pickUnqualifiedFallback(candidates, DAILY2_RULE, unqUsed);
    if (daily2Legs) {
      const failed = diagnoseFailedRules(daily2Legs, DAILY2_RULE);
      if (geminiRejectReasons.has('daily2')) {
        failed.push(`Gemini rejected: ${geminiRejectReasons.get('daily2')}`);
      }
      unqDaily2 = buildSlipObject(dateStr, 'daily2', daily2Legs, {
        isBonus: false,
        qualified: false,
        failedRules: failed,
      });
    }

    const unqList = [unqSafe, unqDaily2].filter(Boolean);
    const unqReviews = await runGeminiReview(unqList);
    if (unqSafe && unqReviews.has(unqSafe.id)) {
      const r = unqReviews.get(unqSafe.id);
      unqSafe.ai_verdict = r.verdict;
      unqSafe.ai_note = r.summary;
    }
    if (unqDaily2 && unqReviews.has(unqDaily2.id)) {
      const r = unqReviews.get(unqDaily2.id);
      unqDaily2.ai_verdict = r.verdict;
      unqDaily2.ai_note = r.summary;
    }
  }

  // Record every scanned Men's fixture with EAT kickoff time & exact disposition
  const qualSafeIds = new Set(safeSlip ? rawToFixtureIds(candidates, safeSlip) : []);
  const qualDaily2Ids = new Set(daily2Slip ? rawToFixtureIds(candidates, daily2Slip) : []);
  const unqSafeIds = new Set(unqSafe ? rawToFixtureIds(candidates, unqSafe) : []);
  const unqDaily2Ids = new Set(unqDaily2 ? rawToFixtureIds(candidates, unqDaily2) : []);
  const candCountByFixture = new Map();
  for (const c of candidates) {
    candCountByFixture.set(c.fixtureId, (candCountByFixture.get(c.fixtureId) || 0) + 1);
  }
  const nowCheckMs = Date.now();
  const minKoMs = nowCheckMs + KICKOFF_BUFFER_MIN * 60 * 1000;

  const selectedByFixtureId = new Map();
  const registerSlipChoices = (slip) => {
    if (!slip?.legs) return;
    const idMap = new Map(candidates.map((c) => [c.id, c.fixtureId]));
    for (const l of slip.legs) {
      const fxId = idMap.get(l.id);
      if (fxId && !selectedByFixtureId.has(fxId)) {
        selectedByFixtureId.set(fxId, {
          choice: sportsbookMarketLabel(l),
          odds: Number(l.odds),
        });
      }
    }
  };
  registerSlipChoices(safeSlip);
  registerSlipChoices(daily2Slip);
  registerSlipChoices(unqSafe);
  registerSlipChoices(unqDaily2);

  const statusRank = (s) => {
    if (s === 'qualified_safe' || s === 'qualified_daily2') return 1;
    if (s === 'fallback_safe' || s === 'fallback_daily2') return 2;
    if (s === 'filtered_out') return 3;
    if (s === 'no_odds') return 4;
    return 5;
  };

  const scannedMatches = filteredFixtures
    .map((fx) => {
      const fid = fx.fixture?.id;
      const league = fx.league?.name || 'Men’s Football';
      const match = `${fx.teams?.home?.name || 'Home'} vs ${fx.teams?.away?.name || 'Away'}`;
      const kickoffUtc = fx.fixture?.date || new Date().toISOString();
      const kickoffEat = formatEatTime(kickoffUtc);
      const koMs = new Date(kickoffUtc).getTime();
      const optionCount = candCountByFixture.get(fid) || 0;
      const picked = selectedByFixtureId.get(fid) || null;

      let status = 'no_odds';
      let note = checkedFixtureIds.has(fid)
        ? 'No pre-match odds yet in feed'
        : `Not checked (free-tier cap: top ${MAX_ODDS_DIRECT_FIXTURES})`;
      if (qualSafeIds.has(fid)) {
        status = 'qualified_safe';
        note = picked ? `Safe Anchor: ${picked.choice} @ ${picked.odds.toFixed(2)}` : 'Selected for Safe Anchor';
      } else if (qualDaily2Ids.has(fid)) {
        status = 'qualified_daily2';
        note = picked ? `Daily 2.00: ${picked.choice} @ ${picked.odds.toFixed(2)}` : 'Selected for Daily 2.00';
      } else if (unqSafeIds.has(fid)) {
        status = 'fallback_safe';
        note = picked ? `NOT QUALIFIED Safe: ${picked.choice} @ ${picked.odds.toFixed(2)}` : 'Used in NOT QUALIFIED Safe fallback';
      } else if (unqDaily2Ids.has(fid)) {
        status = 'fallback_daily2';
        note = picked ? `NOT QUALIFIED Daily 2.00: ${picked.choice} @ ${picked.odds.toFixed(2)}` : 'Used in NOT QUALIFIED Daily 2.00 fallback';
      } else if (Number.isFinite(koMs) && koMs < minKoMs) {
        status = 'too_close';
        note = `Skipped (kickoff < ${KICKOFF_BUFFER_MIN}m or started)`;
      } else if (optionCount > 0) {
        status = 'filtered_out';
        note = `${optionCount} option(s) missed strict rules`;
      } else if (oddsErrors.has(fid)) {
        status = 'no_odds';
        note = `Odds error: ${oddsErrors.get(fid)}`;
      }
      return {
        fixture_id: fid,
        league,
        match,
        kickoff_utc: kickoffUtc,
        kickoff_eat: kickoffEat,
        status,
        ...(picked ? { choice: picked.choice, odds: picked.odds } : {}),
        note,
      };
    })
    .sort((a, b) => {
      const rDiff = statusRank(a.status) - statusRank(b.status);
      if (rDiff !== 0) return rDiff;
      return new Date(a.kickoff_utc) - new Date(b.kickoff_utc);
    })
    .slice(0, 30);

  console.log(`[Scanned Matches] ${scannedMatches.length} Men's fixture(s) for ${dateStr}:`);
  for (const sm of scannedMatches) {
    console.log(`  - [${sm.league} · ${sm.kickoff_eat}] ${sm.match} => ${sm.status} (${sm.note})`);
  }
  state.scanned_matches = scannedMatches;

  // Track official Standby days (unqualified slips do NOT count as qualified!)
  if (!safeSlip && !meta.standby_dates.safe.includes(dateStr)) {
    meta.standby_dates.safe = [...meta.standby_dates.safe, dateStr].slice(-90);
  }
  if (!daily2Slip && !meta.standby_dates.daily2.includes(dateStr)) {
    meta.standby_dates.daily2 = [...meta.standby_dates.daily2, dateStr].slice(-90);
  }

  state.active_slips = { safe: safeSlip, daily2: daily2Slip };
  state.extra_slips = approvedExtras;
  state.unqualified_slips = hasAnyQualified
    ? { safe: null, daily2: null }
    : { safe: unqSafe, daily2: unqDaily2 };

  const safeTodayCount = (safeSlip ? 1 : 0) + approvedExtras.filter((s) => s.lane === 'safe').length;
  const daily2TodayCount = (daily2Slip ? 1 : 0) + approvedExtras.filter((s) => s.lane === 'daily2').length;

  state.weekly_rollout = {
    week_key: wk,
    safe_placed: weekPlacedBeforeToday.safe + safeTodayCount,
    safe_target: WEEKLY_TARGETS.safe,
    safe_carryover_open: Math.max(0, dayOfWeek - (weekPlacedBeforeToday.safe + safeTodayCount)),
    daily2_placed: weekPlacedBeforeToday.daily2 + daily2TodayCount,
    daily2_target: WEEKLY_TARGETS.daily2,
    daily2_carryover_open: Math.max(0, dayOfWeek - (weekPlacedBeforeToday.daily2 + daily2TodayCount)),
    bonus_slips_today: approvedExtras.length,
  };

  state.stats = {
    safe: recalcLaneStats(state.history, 'safe', meta.standby_dates.safe.length),
    daily2: recalcLaneStats(state.history, 'daily2', meta.standby_dates.daily2.length),
  };
  state.unqualified_stats = {
    safe: recalcLaneStats(state.unqualified_history, 'safe', 0),
    daily2: recalcLaneStats(state.unqualified_history, 'daily2', 0),
  };
  state.market_stats = recalcMarketStats(state.history);

  if (FORCE_SEND || meta.last_morning_sent_date !== dateStr) {
    const rolloutLine = `<b>📅 WEEKLY ROLLOUT</b> <code>${escapeHtml(wk)}</code>\n🟢 Safe: <code>${state.weekly_rollout.safe_placed}/${WEEKLY_TARGETS.safe}</code>  ·  🟣 Daily 2.00: <code>${state.weekly_rollout.daily2_placed}/${WEEKLY_TARGETS.daily2}</code>${approvedExtras.length > 0 ? `  ·  💎 <code>+${approvedExtras.length}</code>` : ''}`;

    const statusDot = (s) => {
      if (s === 'qualified_safe') return '🟢';
      if (s === 'qualified_daily2') return '🟣';
      if (s === 'fallback_safe' || s === 'fallback_daily2') return '🔴';
      if (s === 'too_close') return '🟠';
      return '⚪';
    };

    const scannedPreview =
      scannedMatches.length > 0
        ? `\n\n<blockquote expandable><b>🔎 Scanned Matches (${scannedMatches.length})</b>\n` +
          scannedMatches
            .slice(0, 10)
            .map(
              (sm) =>
                `${statusDot(sm.status)} <code>${escapeHtml(sm.kickoff_eat)}</code> <b>${escapeHtml(sm.match)}</b> — <i>${escapeHtml(sm.note)}</i>`
            )
            .join('\n') +
          `</blockquote>`
        : '';

    const divider = '\n\n━━━━━━━━━━━━━━━━\n\n';
    let msg;
    if (hasAnyQualified) {
      const quickEntry = formatQuickEntryTelegram([
        { label: 'Safe Anchor', slip: safeSlip },
        { label: 'Daily 2.00', slip: daily2Slip },
        ...approvedExtras.map((es) => ({
          label: `${es.lane === 'safe' ? 'Safe Anchor' : 'Daily 2.00'} · Carryover`,
          slip: es,
        })),
      ]);
      msg = [
        formatSlipTelegram(dateStr, 'Safe Anchor · 1.30–1.40', safeSlip, false),
        formatSlipTelegram(dateStr, 'Daily 2.00 · 1.90–2.15', daily2Slip, false),
        ...approvedExtras.map((es) =>
          formatSlipTelegram(
            dateStr,
            `${es.lane === 'safe' ? 'Safe Anchor' : 'Daily 2.00'} · Carryover`,
            es,
            false
          )
        ),
        quickEntry ? `${quickEntry}\n\n${rolloutLine}` : rolloutLine,
      ].join(divider);
    } else if (unqSafe || unqDaily2) {
      const quickEntry = formatQuickEntryTelegram([
        { label: 'Safe Range (Not Qualified)', slip: unqSafe },
        { label: 'Daily 2.00 Range (Not Qualified)', slip: unqDaily2 },
      ]);
      const blocks = [
        `🔴 <b>PITCHSLIP DAILY ALERT</b>  <code>${escapeHtml(dateStr)}</code>\n⚠️ <i>No qualified slips cleared today’s confidence &amp; edge rules. Best-available <b>NOT QUALIFIED</b> fallbacks below (paper-track only):</i>`,
      ];
      if (unqSafe) blocks.push(formatSlipTelegram(dateStr, 'Safe Anchor Range', unqSafe, true));
      if (unqDaily2) blocks.push(formatSlipTelegram(dateStr, 'Daily 2.00 Range', unqDaily2, true));
      blocks.push(
        `${quickEntry ? `${quickEntry}\n\n` : ''}${rolloutLine}${scannedPreview}`
      );
      msg = blocks.join(divider);
    } else {
      msg = [
        `⚽ <b>PITCHSLIP · DAILY UPDATE</b>  <code>${escapeHtml(dateStr)}</code>`,
        '',
        '⚪ <b>Standby</b> — <i>No target Men’s fixtures with usable pre-match odds were available right now.</i>',
        `🔎 <b>Fixtures:</b> <code>${filteredFixtures.length}</code>  ·  <b>Odds queried:</b> <code>${checkedFixtureIds.size}</code>  ·  <b>Returned:</b> <code>${allOddsRows.length}</code>${oddsErrors.size > 0 ? `  ·  <b>Errors:</b> <code>${oddsErrors.size}</code>` : ''}`,
        rolloutLine + scannedPreview,
      ].join('\n');
    }
    const sent = await sendTelegram(msg);
    if (sent) meta.last_morning_sent_date = dateStr;
  } else {
    console.log('[Scan] Morning update already sent to Telegram today. Use force_send=true to resend.');
  }

  state.meta = meta;
}

// ---------------------------------------------------------------------------
// 8. ENTRY POINT
// ---------------------------------------------------------------------------
function resolveAutoMode() {
  const now = new Date();
  const h = now.getUTCHours();
  const m = now.getUTCMinutes();
  if (h >= 2 && h < 6) return 'morning';
  if ((h === 22 && m >= 20) || h >= 23 || h < 2) return 'settle';
  return 'live';
}

async function main() {
  if (!FOOTBALL_API_KEY) {
    console.error('Missing FOOTBALL_API_KEY environment variable.');
    process.exit(1);
  }
  if (!GEMINI_API_KEY) {
    console.error(
      'Missing GEMINI_API_KEY environment variable. Gemini review is required — add it in GitHub → Settings → Secrets and variables → Actions.'
    );
    process.exit(1);
  }

  const state = loadState();
  const mode = SCAN_MODE === 'auto' ? resolveAutoMode() : SCAN_MODE;

  console.log(
    `[PitchSlip] Running mode="${mode}" (dryRun=${DRY_RUN}, forceSend=${FORCE_SEND}, tz=EAT/UTC+3, gemini=REQUIRED)...`
  );

  if (mode === 'live') {
    await runLiveAndSettle(state, { sendLiveAlerts: true });
  } else if (mode === 'settle') {
    await runLiveAndSettle(state, { sendLiveAlerts: false });
  } else {
    await runLiveAndSettle(state, { sendLiveAlerts: false });
    await runMorningScan(state);
  }

  state.last_scan_utc = new Date().toISOString();
  state.api_calls_today = apiCallsUsed;

  if (!DRY_RUN) {
    saveState(state);
    console.log(`[PitchSlip] Saved ${STATE_PATH} (${apiCallsUsed} API calls used).`);
  } else {
    console.log(`[PitchSlip DRY_RUN] Finished (${apiCallsUsed} API calls used).`);
  }
}

main().catch((err) => {
  console.error('[PitchSlip Fatal]', err);
  process.exit(1);
});
