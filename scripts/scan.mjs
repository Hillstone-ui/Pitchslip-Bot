/**
 * PitchSlip Live Scanner & Telegram Notifier (Men's Football Only)
 * Zero external dependencies — runs on Node.js 20+ (GitHub Actions free tier).
 *
 * Required environment variables (GitHub Actions Secrets):
 *   FOOTBALL_API_KEY    - API-Football (api-sports.io) key (free tier: 100 req/day)
 *   TELEGRAM_BOT_TOKEN  - BotFather token
 *   TELEGRAM_CHAT_ID    - Target chat/channel ID
 *
 * Optional environment variables:
 *   SCAN_MODE           - "morning" | "settle" | "auto" (default: "auto")
 *   DRY_RUN             - "true" to skip writing/sending Telegram
 */

import fs from 'node:fs';
import path from 'node:path';

const STATE_PATH = path.resolve('data/state.json');
const API_BASE = 'https://v3.football.api-sports.io';

const FOOTBALL_API_KEY = process.env.FOOTBALL_API_KEY || '';
const TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN || '';
const TELEGRAM_CHAT_ID = process.env.TELEGRAM_CHAT_ID || '';
const SCAN_MODE = (process.env.SCAN_MODE || 'auto').toLowerCase();
const DRY_RUN = process.env.DRY_RUN === 'true';

// Major Men's leagues & cups (API-Football league IDs)
const MENS_LEAGUE_IDS = new Set([
  // UEFA club competitions
  2, // UEFA Champions League
  3, // UEFA Europa League
  848, // UEFA Conference League
  // Top 5 European leagues
  39, // Premier League (England)
  140, // La Liga (Spain)
  135, // Serie A (Italy)
  78, // Bundesliga (Germany)
  61, // Ligue 1 (France)
  // Major European domestic leagues
  88, // Eredivisie (Netherlands)
  94, // Primeira Liga (Portugal)
  179, // Scottish Premiership (Scotland)
  144, // Jupiler Pro League (Belgium)
  203, // Süper Lig (Turkey)
  218, // Bundesliga (Austria)
  207, // Super League (Switzerland)
  119, // Superliga (Denmark)
  103, // Eliteserien (Norway)
  113, // Allsvenskan (Sweden)
  // Strong second-tier leagues
  40, // Championship (England)
  141, // La Liga 2 (Spain)
  136, // Serie B (Italy)
  79, // 2. Bundesliga (Germany)
  // Major domestic cups
  45, // FA Cup (England)
  48, // EFL Cup (England)
  143, // Copa del Rey (Spain)
  137, // Coppa Italia (Italy)
  81, // DFB-Pokal (Germany)
  66, // Coupe de France (France)
  // Global & regional Men's leagues/cups
  301, // UAE Pro League (UAE)
  307, // Saudi Pro League (Saudi Arabia)
  253, // Major League Soccer (USA)
  71, // Serie A (Brazil)
  128, // Liga Profesional (Argentina)
  12, // CAF Champions League
  20, // CAF Confederation Cup
]);

const EXCLUDED_KEYWORDS = [
  'women',
  'woman',
  'femin',
  'fem.',
  'wsl',
  'nwsl',
  'u19',
  'u20',
  'u21',
  'u23',
  'youth',
  'reserve',
  'friendly',
];

let apiCallsUsed = 0;

function todayUtcIso() {
  return new Date().toISOString().slice(0, 10);
}

function isMensClubMatch(leagueName, homeName, awayName) {
  const combined = `${leagueName} ${homeName} ${awayName}`.toLowerCase();
  return !EXCLUDED_KEYWORDS.some((kw) => combined.includes(kw));
}

function loadState() {
  try {
    if (fs.existsSync(STATE_PATH)) {
      return JSON.parse(fs.readFileSync(STATE_PATH, 'utf8'));
    }
  } catch {
    // Start fresh if unreadable
  }
  return {
    active_slips: { safe: null, daily2: null },
    history: [],
    stats: {
      safe: {
        hit_rate_pct: 0,
        won: 0,
        lost: 0,
        void: 0,
        avg_odds_landed: 0,
        current_streak: 0,
        best_streak: 0,
        standby_days: 0,
      },
      daily2: {
        hit_rate_pct: 0,
        won: 0,
        lost: 0,
        void: 0,
        avg_odds_landed: 0,
        current_streak: 0,
        best_streak: 0,
        standby_days: 0,
      },
    },
    last_scan_utc: new Date().toISOString(),
    api_calls_today: 0,
    meta: { last_morning_sent_date: '', last_settled_ids: [] },
  };
}

function saveState(state) {
  const dir = path.dirname(STATE_PATH);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  fs.writeFileSync(STATE_PATH, JSON.stringify(state, null, 2) + '\n', 'utf8');
}

async function apiGetWithPaging(endpoint) {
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

async function sendTelegram(text) {
  if (!TELEGRAM_BOT_TOKEN || !TELEGRAM_CHAT_ID) {
    console.log('[Telegram] Missing token/chat_id — skipping send.');
    return false;
  }
  if (DRY_RUN) {
    console.log('[Telegram DRY_RUN]\n' + text);
    return true;
  }
  const url = `https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: TELEGRAM_CHAT_ID,
      text,
      disable_web_page_preview: true,
    }),
  });
  if (!res.ok) {
    const body = await res.text();
    console.error(`[Telegram] Failed HTTP ${res.status}: ${body}`);
    return false;
  }
  console.log('[Telegram] Notification sent.');
  return true;
}

function extractCandidates(oddsRows, fixtureMap) {
  const candidates = [];

  for (const row of oddsRows) {
    const fixtureId = row?.fixture?.id;
    const fx = fixtureMap.get(fixtureId);
    if (!fx) continue;

    const status = fx?.fixture?.status?.short;
    if (status && status !== 'NS' && status !== 'TBD') continue;

    const bookmaker = (row.bookmakers || [])[0];
    if (!bookmaker || !Array.isArray(bookmaker.bets)) continue;

    const leagueName = fx.league?.name || 'Men’s Football';
    const homeTeam = fx.teams?.home?.name || 'Home';
    const awayTeam = fx.teams?.away?.name || 'Away';
    if (!isMensClubMatch(leagueName, homeTeam, awayTeam)) continue;

    const kickoffUtc = fx.fixture?.date || new Date().toISOString();

    for (const bet of bookmaker.bets) {
      const name = String(bet.name || '');
      const values = Array.isArray(bet.values) ? bet.values : [];

      if (name === 'Double Chance') {
        const homeDraw = values.find((v) => v.value === 'Home/Draw');
        const odd = Number(homeDraw?.odd);
        if (odd >= 1.08 && odd <= 1.45) {
          candidates.push({
            id: `api-${fixtureId}-1x`,
            fixtureId,
            league: leagueName,
            match: `${homeTeam} vs ${awayTeam}`,
            kickoff_utc: kickoffUtc,
            market: 'Double Chance: 1X',
            pick: '1X',
            odds: Number(odd.toFixed(2)),
            reason: `Home double-chance protection (1X) priced at ${odd.toFixed(2)}.`,
            lineup_status: 'Expected',
          });
        }
      }

      if (name === 'Goals Over/Under') {
        const o15 = values.find((v) => v.value === 'Over 1.5');
        const odd = Number(o15?.odd);
        if (odd >= 1.12 && odd <= 1.42) {
          candidates.push({
            id: `api-${fixtureId}-o15`,
            fixtureId,
            league: leagueName,
            match: `${homeTeam} vs ${awayTeam}`,
            kickoff_utc: kickoffUtc,
            market: 'Over/Under: Over 1.5',
            pick: 'O1.5',
            odds: Number(odd.toFixed(2)),
            reason: `Goals market (Over 1.5) priced at ${odd.toFixed(2)}.`,
            lineup_status: 'Expected',
          });
        }
      }

      if (name === 'Both Teams Score') {
        const yes = values.find((v) => v.value === 'Yes');
        const odd = Number(yes?.odd);
        if (odd >= 1.45 && odd <= 1.85) {
          candidates.push({
            id: `api-${fixtureId}-btts`,
            fixtureId,
            league: leagueName,
            match: `${homeTeam} vs ${awayTeam}`,
            kickoff_utc: kickoffUtc,
            market: 'BTTS: Yes',
            pick: 'BTTS',
            odds: Number(odd.toFixed(2)),
            reason: `Attacking profile supports Both Teams to Score @ ${odd.toFixed(2)}.`,
            lineup_status: 'Expected',
          });
        }
      }

      if (name === 'Match Winner') {
        const home = values.find((v) => v.value === 'Home');
        const odd = Number(home?.odd);
        if (odd >= 1.28 && odd <= 1.65) {
          candidates.push({
            id: `api-${fixtureId}-home`,
            fixtureId,
            league: leagueName,
            match: `${homeTeam} vs ${awayTeam}`,
            kickoff_utc: kickoffUtc,
            market: '1X2: Home Win',
            pick: 'Home',
            odds: Number(odd.toFixed(2)),
            reason: `Strong home favorite priced at ${odd.toFixed(2)}.`,
            lineup_status: 'Expected',
          });
        }
      }
    }
  }

  return candidates;
}

function pickCombo(candidates, minOdds, maxOdds, excludeFixtures = new Set()) {
  const target = (minOdds + maxOdds) / 2;
  const usable = candidates.filter((c) => !excludeFixtures.has(c.fixtureId));

  // Prefer single leg inside target range
  let best = null;
  let bestDiff = Infinity;

  for (const leg of usable) {
    if (leg.odds >= minOdds && leg.odds <= maxOdds) {
      const diff = Math.abs(leg.odds - target);
      if (diff < bestDiff) {
        best = [leg];
        bestDiff = diff;
      }
    }
  }

  // Try 2-leg combinations across distinct fixtures
  const capped = usable.slice(0, 60);
  for (let i = 0; i < capped.length; i++) {
    for (let j = i + 1; j < capped.length; j++) {
      if (capped[i].fixtureId === capped[j].fixtureId) continue;
      const combined = capped[i].odds * capped[j].odds;
      if (combined >= minOdds && combined <= maxOdds) {
        const diff = Math.abs(combined - target);
        if (diff < bestDiff) {
          best = [capped[i], capped[j]];
          bestDiff = diff;
        }
      }
    }
  }

  return best;
}

function evaluateLegResult(leg, fixture) {
  const short = fixture?.fixture?.status?.short;
  if (short === 'PST' || short === 'CANC' || short === 'ABD' || short === 'AWD') {
    return { status: 'Void', score: short };
  }
  if (short !== 'FT' && short !== 'AET' && short !== 'PEN') {
    return { status: 'Pending', score: '' };
  }

  const hg = Number(fixture?.goals?.home ?? 0);
  const ag = Number(fixture?.goals?.away ?? 0);
  const score = `${hg}-${ag}`;
  const market = String(leg.market || '').toLowerCase();

  let won = false;
  if (market.includes('1x')) won = hg >= ag;
  else if (market.includes('x2')) won = ag >= hg;
  else if (market.includes('over 1.5')) won = hg + ag >= 2;
  else if (market.includes('over 2.5')) won = hg + ag >= 3;
  else if (market.includes('btts')) won = hg > 0 && ag > 0;
  else if (market.includes('home win') || leg.pick === 'Home') won = hg > ag;
  else return { status: 'Void', score };

  return { status: won ? 'Won' : 'Lost', score };
}

function recalcLaneStats(history, lane) {
  const items = history.filter((h) => h.lane === lane);
  const wonItems = items.filter((h) => h.result === 'Won');
  const won = wonItems.length;
  const lost = items.filter((h) => h.result === 'Lost').length;
  const voided = items.filter((h) => h.result === 'Void').length;
  const decided = won + lost;
  const hit_rate_pct = decided > 0 ? Number(((won / decided) * 100).toFixed(1)) : 0;
  const avg_odds_landed =
    wonItems.length > 0
      ? Number(
          (wonItems.reduce((s, h) => s + (Number(h.odds) || 0), 0) / wonItems.length).toFixed(2)
        )
      : 0;

  const chrono = [...items]
    .filter((h) => h.result === 'Won' || h.result === 'Lost')
    .sort((a, b) => a.date.localeCompare(b.date));

  let best_streak = 0;
  let running = 0;
  for (const h of chrono) {
    if (h.result === 'Won') {
      running += 1;
      if (running > best_streak) best_streak = running;
    } else {
      running = 0;
    }
  }

  let current_streak = 0;
  for (let i = chrono.length - 1; i >= 0; i--) {
    if (chrono[i].result === 'Won') current_streak += 1;
    else break;
  }

  return {
    hit_rate_pct,
    won,
    lost,
    void: voided,
    avg_odds_landed,
    current_streak,
    best_streak,
    standby_days: 0,
  };
}

function formatSlipTelegram(dateStr, laneTitle, slip) {
  if (!slip || !slip.legs || slip.legs.length === 0) {
    return `⚽ PitchSlip · ${laneTitle} (${dateStr})\nStandby — no qualified picks today.`;
  }
  const lines = slip.legs.map(
    (l, i) =>
      `${i + 1}. [${l.league}] ${l.match}\n   Pick: ${l.market} @ ${Number(l.odds).toFixed(2)}`
  );
  return [
    `⚽ PitchSlip · ${laneTitle} (${dateStr})`,
    '',
    ...lines,
    '',
    `Combined Odds: ${Number(slip.combined_odds).toFixed(2)}`,
  ].join('\n');
}

async function runSettle(state) {
  const settledMessages = [];
  const meta = state.meta || { last_morning_sent_date: '', last_settled_ids: [] };
  const settledSet = new Set(meta.last_settled_ids || []);

  for (const lane of ['safe', 'daily2']) {
    const slip = state.active_slips?.[lane];
    if (!slip || slip.status !== 'Pending' || !Array.isArray(slip.legs)) continue;

    const fixtureIds = slip.legs
      .map((l) => String(l.id || '').match(/^api-(\d+)-/)?.[1])
      .filter(Boolean);
    if (fixtureIds.length === 0) continue;

    const uniqueIds = [...new Set(fixtureIds)];
    const fixtures = await apiGet(`/fixtures?ids=${uniqueIds.join('-')}`);
    const byId = new Map(fixtures.map((f) => [String(f.fixture?.id), f]));

    const legResults = slip.legs.map((leg) => {
      const fxId = String(leg.id || '').match(/^api-(\d+)-/)?.[1];
      const fx = fxId ? byId.get(fxId) : null;
      return evaluateLegResult(leg, fx);
    });

    if (legResults.some((r) => r.status === 'Pending')) continue;

    const hasLoss = legResults.some((r) => r.status === 'Lost');
    const allVoid = legResults.every((r) => r.status === 'Void');
    const finalStatus = hasLoss ? 'Lost' : allVoid ? 'Void' : 'Won';
    const scoreStr = legResults.map((r) => r.score || '—').join(' · ');

    slip.status = finalStatus;
    const histId = `slip-${slip.date}-${lane}`;

    if (!settledSet.has(histId)) {
      state.history = state.history.filter((h) => h.id !== histId);
      state.history.unshift({
        id: histId,
        date: slip.date,
        lane,
        match: slip.legs.map((l) => `${l.match} (${l.pick || l.market})`).join(' + '),
        league: slip.legs[0]?.league || 'Men’s Football',
        market: slip.legs[0]?.market || 'Combo',
        odds: Number(slip.combined_odds),
        score: scoreStr,
        result: finalStatus,
        reason: slip.legs[0]?.reason || 'Live scan selection.',
        notes: `Settled automatically (${scoreStr}).`,
      });
      settledSet.add(histId);

      const emoji = finalStatus === 'Won' ? '✅' : finalStatus === 'Lost' ? '❌' : '⚪';
      const label = lane === 'safe' ? 'Safe Anchor' : 'Daily 2.00';
      settledMessages.push(
        `${emoji} PitchSlip Result · ${label} (${slip.date})\nStatus: ${finalStatus} @ ${Number(
          slip.combined_odds
        ).toFixed(2)}\nScores: ${scoreStr}`
      );
    }
  }

  state.stats = {
    safe: recalcLaneStats(state.history, 'safe'),
    daily2: recalcLaneStats(state.history, 'daily2'),
  };
  state.meta = {
    ...meta,
    last_settled_ids: [...settledSet].slice(-60),
  };

  if (settledMessages.length > 0) {
    await sendTelegram(settledMessages.join('\n\n'));
  } else {
    console.log('[Settle] No newly completed slips to settle.');
  }
}

const MAX_FREE_ODDS_PAGE = 3;
const LEAGUE_PRIORITY = new Map([
  [2, 1], // UCL
  [39, 2], // Premier League
  [140, 3], // La Liga
  [135, 4], // Serie A
  [78, 5], // Bundesliga
  [61, 6], // Ligue 1
  [3, 7], // UEL
  [848, 8], // UECL
  [88, 9], // Eredivisie
  [94, 10], // Primeira Liga
  [40, 11], // Championship
  [179, 12], // Scottish Premiership
  [144, 13], // Jupiler Pro League
  [203, 14], // Süper Lig
  [45, 15], // FA Cup
  [48, 16], // EFL Cup
  [143, 17], // Copa del Rey
  [137, 18], // Coppa Italia
  [81, 19], // DFB-Pokal
  [66, 20], // Coupe de France
  [307, 21], // Saudi Pro League
  [301, 22], // UAE Pro League
  [141, 23], // La Liga 2
  [136, 24], // Serie B
  [79, 25], // 2. Bundesliga
  [253, 26], // MLS
  [71, 27], // Brazil Serie A
  [128, 28], // Argentina Liga Profesional
  [218, 29], // Austria Bundesliga
  [207, 30], // Switzerland Super League
  [119, 31], // Denmark Superliga
  [103, 32], // Norway Eliteserien
  [113, 33], // Sweden Allsvenskan
  [12, 34], // CAF Champions League
  [20, 35], // CAF Confederation Cup
]);

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchTargetOdds(dateStr, filteredFixtures) {
  if (filteredFixtures.length === 0) return [];

  const prioritized = [...filteredFixtures].sort((a, b) => {
    const pa = LEAGUE_PRIORITY.get(Number(a.league?.id)) ?? 99;
    const pb = LEAGUE_PRIORITY.get(Number(b.league?.id)) ?? 99;
    return pa - pb;
  });

  const allOddsRows = [];
  let calls = 0;

  if (prioritized.length <= 6) {
    for (const fx of prioritized) {
      if (calls > 0) await sleep(700);
      calls += 1;
      try {
        const rows = await apiGet(`/odds?fixture=${fx.fixture.id}`);
        allOddsRows.push(...rows);
      } catch (err) {
        console.warn(`[Scan] Skipping fixture ${fx.fixture.id} odds: ${err.message}`);
      }
    }
    console.log(
      `[Scan] Checked odds for ${calls} fixture(s) directly → ${allOddsRows.length} odds entries.`
    );
    return allOddsRows;
  }

  // Larger slates: query by league + season to stay within free-plan page <= 3
  const leagueGroups = new Map();
  for (const fx of prioritized) {
    const leagueId = fx.league?.id;
    const season = fx.league?.season;
    if (!leagueId || !season) continue;
    const key = `${leagueId}:${season}`;
    if (!leagueGroups.has(key)) {
      leagueGroups.set(key, { leagueId, season });
    }
  }

  for (const { leagueId, season } of [...leagueGroups.values()].slice(0, 10)) {
    if (calls > 0) await sleep(700);
    calls += 1;
    try {
      const first = await apiGetWithPaging(
        `/odds?date=${dateStr}&league=${leagueId}&season=${season}&page=1`
      );
      allOddsRows.push(...first.response);
      const maxPages = Math.min(first.total, MAX_FREE_ODDS_PAGE);
      for (let p = 2; p <= maxPages; p++) {
        await sleep(700);
        calls += 1;
        const nextPage = await apiGetWithPaging(
          `/odds?date=${dateStr}&league=${leagueId}&season=${season}&page=${p}`
        );
        allOddsRows.push(...nextPage.response);
      }
    } catch (err) {
      console.warn(
        `[Scan] Skipping league ${leagueId} (season ${season}) odds: ${err.message}`
      );
    }
  }

  console.log(
    `[Scan] Checked ${calls} league odds request(s) (max page ${MAX_FREE_ODDS_PAGE}) → ${allOddsRows.length} odds entries.`
  );
  return allOddsRows;
}

async function runMorningScan(state) {
  const dateStr = todayUtcIso();
  const meta = state.meta || { last_morning_sent_date: '', last_settled_ids: [] };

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

  const allOddsRows = await fetchTargetOdds(dateStr, filteredFixtures);
  const candidates = extractCandidates(allOddsRows, fixtureMap);
  console.log(`[Scan] Qualified market options: ${candidates.length}.`);

  const safeLegs = pickCombo(candidates, 1.3, 1.4);
  const usedFixtures = new Set((safeLegs || []).map((l) => l.fixtureId));
  const daily2Legs = pickCombo(candidates, 1.9, 2.15, usedFixtures);

  const cleanLeg = ({ fixtureId: _unused, ...rest }) => rest;

  const safeSlip = safeLegs
    ? {
        date: dateStr,
        status: 'Pending',
        combined_odds: Number(
          safeLegs.reduce((acc, l) => acc * l.odds, 1).toFixed(2)
        ),
        legs: safeLegs.map(cleanLeg),
      }
    : null;

  const daily2Slip = daily2Legs
    ? {
        date: dateStr,
        status: 'Pending',
        combined_odds: Number(
          daily2Legs.reduce((acc, l) => acc * l.odds, 1).toFixed(2)
        ),
        legs: daily2Legs.map(cleanLeg),
      }
    : null;

  state.active_slips = {
    safe: safeSlip,
    daily2: daily2Slip,
  };

  if (meta.last_morning_sent_date !== dateStr) {
    let msg;
    if (safeSlip || daily2Slip) {
      msg = [
        formatSlipTelegram(dateStr, 'Safe Anchor (1.30–1.40)', safeSlip),
        '————————————',
        formatSlipTelegram(dateStr, 'Daily 2.00 (1.90–2.15)', daily2Slip),
      ].join('\n\n');
    } else {
      console.log('[Scan] Standby — no qualified slips found for today.');
      msg = [
        `⚽ PitchSlip · Daily Update (${dateStr})`,
        '',
        'Standby — no qualified Men’s picks met the odds criteria today.',
        `Scanned ${filteredFixtures.length} target fixture(s) (${candidates.length} market option(s)).`,
        'Next scan runs tomorrow at 07:00 UTC.',
      ].join('\n');
    }
    const sent = await sendTelegram(msg);
    if (sent) {
      meta.last_morning_sent_date = dateStr;
    }
  } else {
    console.log('[Scan] Morning update already sent to Telegram today.');
  }

  state.meta = meta;
}

async function main() {
  if (!FOOTBALL_API_KEY) {
    console.error('Missing FOOTBALL_API_KEY environment variable.');
    process.exit(1);
  }

  const state = loadState();
  const utcHour = new Date().getUTCHours();
  const mode =
    SCAN_MODE === 'auto' ? (utcHour >= 19 || utcHour < 5 ? 'settle' : 'morning') : SCAN_MODE;

  console.log(`[PitchSlip] Running mode="${mode}" (dryRun=${DRY_RUN})...`);

  if (mode === 'settle') {
    await runSettle(state);
  } else {
    await runSettle(state);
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
