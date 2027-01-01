import type { FormResult, SlipLeg } from './pitch-types';

export type VenueSplit = 'All' | 'Home' | 'Away';

export interface StatComparisonRow {
  label: string;
  homeValue: string;
  awayValue: string;
  homePct: number; // 0..100 share of horizontal split bar
  awayPct: number;
  highlight?: 'home' | 'away' | 'even';
}

export interface RecentMatchRow {
  id: string;
  dateLabel: string;
  competition: string;
  venue: 'H' | 'A';
  opponent: string;
  homeTeam: string;
  awayTeam: string;
  homeGoals: number;
  awayGoals: number;
  result: FormResult;
  over15: boolean;
  over25: boolean;
  btts: boolean;
  corners: number;
  yellowCards: number;
}

export interface H2HMeetingRow {
  id: string;
  dateLabel: string;
  competition: string;
  homeTeam: string;
  awayTeam: string;
  homeGoals: number;
  awayGoals: number;
  winner: 'home' | 'draw' | 'away';
  over15: boolean;
  over25: boolean;
  btts: boolean;
}

export interface StandingsRow {
  pos: number;
  team: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  gf: number;
  ga: number;
  gd: number;
  pts: number;
  form: FormResult[];
  role?: 'home' | 'away';
}

export interface MarketTrendRow {
  label: string;
  homePct: number;
  awayPct: number;
  homeRecord: string;
  awayRecord: string;
}

export interface GoalTimingBucket {
  period: string;
  homePct: number;
  awayPct: number;
}

export interface MatchStatsPack {
  winProb: { home: number; draw: number; away: number };
  overviewBars: StatComparisonRow[];
  quickBadges: {
    homePos: number;
    awayPos: number;
    homeO15Pct: number;
    awayO15Pct: number;
    homeBttsPct: number;
    awayBttsPct: number;
    homeCleanSheetPct: number;
    awayCleanSheetPct: number;
  };
  h2h: {
    total: number;
    homeWins: number;
    draws: number;
    awayWins: number;
    avgGoals: number;
    bttsPct: number;
    over15Pct: number;
    over25Pct: number;
    meetings: H2HMeetingRow[];
  };
  standings: Record<VenueSplit, StandingsRow[]>;
  recentMatches: {
    home: Record<VenueSplit, RecentMatchRow[]>;
    away: Record<VenueSplit, RecentMatchRow[]>;
  };
  marketTrends: MarketTrendRow[];
  goalTiming: GoalTimingBucket[];
  streakNotes: {
    home: string[];
    away: string[];
  };
}

const LEAGUE_CLUBS: Record<string, string[]> = {
  'Premier League': [
    'Liverpool',
    'Arsenal',
    'Man City',
    'Chelsea',
    'Newcastle',
    'Nottingham Forest',
    'Aston Villa',
    'Brighton',
    'Bournemouth',
    'Fulham',
    'Tottenham',
    'Brentford',
    'Man Utd',
    'West Ham',
    'Everton',
    'Crystal Palace',
    'Wolves',
    'Ipswich Town',
  ],
  'Scottish Premiership': [
    'Celtic',
    'Rangers',
    'Aberdeen',
    'Dundee Utd',
    'Hearts',
    'Motherwell',
    'Hibernian',
    'St Mirren',
    'Kilmarnock',
    'Ross County',
    'Dundee',
    'St Johnstone',
  ],
  'UAE Pro League': [
    'Shabab Al Ahli',
    'Al Ain',
    'Sharjah FC',
    'Al Jazira',
    'Al Wahda',
    'Al Wasl',
    'Al Nasr',
    'Baniyas',
    'Ajman',
    'Al Bataeh',
    'Khor Fakkan',
    'Al Orooba',
  ],
  'La Liga': [
    'Barcelona',
    'Real Madrid',
    'Atletico Madrid',
    'Athletic Club',
    'Villarreal',
    'Real Betis',
    'Real Sociedad',
    'Osasuna',
    'Girona',
    'Mallorca',
    'Sevilla',
    'Celta Vigo',
  ],
  'Serie A': [
    'Inter Milan',
    'Napoli',
    'Atalanta',
    'Lazio',
    'Juventus',
    'Fiorentina',
    'AC Milan',
    'Bologna',
    'Roma',
    'Udinese',
    'Torino',
    'Genoa',
  ],
  Bundesliga: [
    'Bayern Munich',
    'Bayer Leverkusen',
    'Eintracht Frankfurt',
    'Borussia Dortmund',
    'RB Leipzig',
    'SC Freiburg',
    'Mainz 05',
    'VfB Stuttgart',
    'Werder Bremen',
    'Wolfsburg',
    'Augsburg',
    'Monchengladbach',
  ],
};

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function makeRng(seedStr: string): () => number {
  let state = hashSeed(seedStr) || 12345;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function parseRank(rank: string | undefined, fallback: number): number {
  if (!rank) return fallback;
  const num = Number.parseInt(rank.replace(/[^\d]/g, ''), 10);
  return Number.isFinite(num) && num >= 1 && num <= 24 ? num : fallback;
}

function pickOpponents(league: string, excludeA: string, excludeB: string): string[] {
  const pool = LEAGUE_CLUBS[league] ?? [
    'Athletic FC',
    'United XI',
    'City Rovers',
    'Sporting Club',
    'Real Union',
    'Dynamo FC',
    'Metro FC',
    'Wanderers',
  ];
  const filtered = pool.filter(
    (name) =>
      name.toLowerCase() !== excludeA.toLowerCase() &&
      name.toLowerCase() !== excludeB.toLowerCase()
  );
  return filtered.length > 0 ? filtered : pool;
}

function clampPct(n: number): number {
  return Math.max(5, Math.min(95, Math.round(n)));
}

function splitBar(a: number, b: number): { homePct: number; awayPct: number } {
  const total = a + b;
  if (total <= 0) return { homePct: 50, awayPct: 50 };
  const homePct = Math.round((a / total) * 100);
  return { homePct, awayPct: 100 - homePct };
}

function buildScoreForResult(
  res: FormResult,
  gfAvg: number,
  gaAvg: number,
  isHome: boolean,
  rng: () => number
): { teamGoals: number; oppGoals: number } {
  const baseTeam = Math.max(0, Math.round(gfAvg + (rng() - 0.45) * 1.6));
  const baseOpp = Math.max(0, Math.round(gaAvg + (rng() - 0.45) * 1.4));

  if (res === 'W') {
    const oppGoals = Math.min(2, baseOpp);
    const teamGoals = Math.max(oppGoals + 1, baseTeam, isHome ? 1 : 1);
    return { teamGoals: Math.min(4, teamGoals), oppGoals };
  }
  if (res === 'L') {
    const teamGoals = Math.min(2, baseTeam);
    const oppGoals = Math.max(teamGoals + 1, baseOpp, 1);
    return { teamGoals, oppGoals: Math.min(4, oppGoals) };
  }
  const drawGoals = Math.min(2, Math.round((baseTeam + baseOpp) / 2));
  return { teamGoals: drawGoals, oppGoals: drawGoals };
}

const MATCH_DATES = ['28 Dec', '21 Dec', '14 Dec', '07 Dec', '30 Nov'];
const H2H_DATES = ['14 Sep 25', '22 Feb 25', '04 Oct 24', '18 Mar 24', '02 Nov 23'];

function buildRecentList(
  team: string,
  otherTeam: string,
  league: string,
  form: FormResult[],
  gfAvg: number,
  gaAvg: number,
  seedPrefix: string,
  venueMode: VenueSplit
): RecentMatchRow[] {
  const rng = makeRng(`${seedPrefix}-${venueMode}`);
  const opps = pickOpponents(league, team, otherTeam);

  return form.map((res, idx) => {
    const opp = opps[(idx + Math.floor(rng() * opps.length)) % opps.length];
    const venue: 'H' | 'A' =
      venueMode === 'Home'
        ? 'H'
        : venueMode === 'Away'
          ? 'A'
          : idx % 2 === 0
            ? 'H'
            : 'A';

    const adjGf = venue === 'H' ? gfAvg + 0.2 : Math.max(0.5, gfAvg - 0.2);
    const adjGa = venue === 'H' ? Math.max(0.4, gaAvg - 0.15) : gaAvg + 0.15;
    const { teamGoals, oppGoals } = buildScoreForResult(
      res,
      adjGf,
      adjGa,
      venue === 'H',
      rng
    );
    const homeTeam = venue === 'H' ? team : opp;
    const awayTeam = venue === 'H' ? opp : team;
    const homeGoals = venue === 'H' ? teamGoals : oppGoals;
    const awayGoals = venue === 'H' ? oppGoals : teamGoals;
    const total = homeGoals + awayGoals;

    return {
      id: `${seedPrefix}-${venueMode}-${idx}`,
      dateLabel: MATCH_DATES[idx] ?? `${idx + 1}w ago`,
      competition: league,
      venue,
      opponent: opp,
      homeTeam,
      awayTeam,
      homeGoals,
      awayGoals,
      result: res,
      over15: total >= 2,
      over25: total >= 3,
      btts: homeGoals > 0 && awayGoals > 0,
      corners: 7 + Math.floor(rng() * 6),
      yellowCards: 2 + Math.floor(rng() * 4),
    };
  });
}

function buildMiniStandings(
  leg: SlipLeg,
  homePos: number,
  awayPos: number,
  split: VenueSplit
): StandingsRow[] {
  const rng = makeRng(`table-${leg.id}-${split}`);
  const leagueList = pickOpponents(leg.league, leg.homeTeam, leg.awayTeam);
  const totalTeams = Math.max(
    12,
    Math.min(18, Math.max(homePos, awayPos) + 2, (LEAGUE_CLUBS[leg.league]?.length ?? 12))
  );
  const played = split === 'All' ? 18 : 9;

  const full: StandingsRow[] = [];
  let oppCursor = 0;

  for (let pos = 1; pos <= totalTeams; pos++) {
    let team = '';
    let role: 'home' | 'away' | undefined;
    if (pos === homePos) {
      team = leg.homeTeam;
      role = 'home';
    } else if (pos === awayPos) {
      team = leg.awayTeam;
      role = 'away';
    } else {
      team = leagueList[oppCursor % leagueList.length] ?? `Club ${pos}`;
      oppCursor += 1;
    }

    const strength = 1 - (pos - 1) / Math.max(1, totalTeams - 1);
    const won = Math.max(
      1,
      Math.min(
        played - 1,
        Math.round(played * (0.18 + strength * 0.62) + (rng() - 0.5))
      )
    );
    const drawn = Math.max(
      0,
      Math.min(played - won, Math.round(played * (0.28 - strength * 0.12)))
    );
    const lost = Math.max(0, played - won - drawn);

    const gfRate =
      role === 'home'
        ? leg.goalsForHome
        : role === 'away'
          ? leg.goalsForAway
          : 0.95 + strength * 1.45;
    const gaRate =
      role === 'home'
        ? leg.goalsAgainstHome
        : role === 'away'
          ? leg.goalsAgainstAway
          : 1.85 - strength * 1.1;

    const gf = Math.max(won, Math.round(played * gfRate));
    const ga = Math.max(lost, Math.round(played * gaRate));
    const gd = gf - ga;
    const pts = won * 3 + drawn;

    const formPool: FormResult[] =
      role === 'home'
        ? leg.homeForm
        : role === 'away'
          ? leg.awayForm
          : Array.from({ length: 5 }, (_, i) => {
              const r = rng() + (strength - 0.5) * 0.5;
              if (r > 0.56) return 'W';
              if (r > 0.3 + i * 0.01) return 'D';
              return 'L';
            });

    full.push({
      pos,
      team,
      played,
      won,
      drawn,
      lost,
      gf,
      ga,
      gd,
      pts,
      form: formPool,
      role,
    });
  }

  // Keep rows ordered smoothly by points descending, then GD, while preserving team roles
  const sorted = [...full].sort((a, b) => b.pts - a.pts || b.gd - a.gd || b.gf - a.gf);
  return sorted.map((row, idx) => ({ ...row, pos: idx + 1 }));
}

function deriveWinProb(leg: SlipLeg): { home: number; draw: number; away: number } {
  const homeAttack = leg.goalsForHome - leg.goalsAgainstHome * 0.65;
  const awayAttack = leg.goalsForAway - leg.goalsAgainstAway * 0.65;
  const homeFormScore = leg.homeForm.reduce(
    (s, f) => s + (f === 'W' ? 3 : f === 'D' ? 1 : 0),
    0
  );
  const awayFormScore = leg.awayForm.reduce(
    (s, f) => s + (f === 'W' ? 3 : f === 'D' ? 1 : 0),
    0
  );

  const edge = (homeAttack - awayAttack) * 9 + (homeFormScore - awayFormScore) * 1.4 + 10;
  const draw = Math.max(14, Math.min(31, Math.round(27 - Math.abs(edge) * 0.25)));
  const remaining = 100 - draw;
  const homeShare = Math.max(0.22, Math.min(0.84, 0.5 + edge / 100));
  const home = Math.round(remaining * homeShare);
  const away = remaining - home;
  return { home, draw, away };
}

function buildH2H(leg: SlipLeg): MatchStatsPack['h2h'] {
  const rng = makeRng(`h2h-${leg.id}`);
  const homeAdvantage =
    (leg.goalsForHome - leg.goalsAgainstHome) - (leg.goalsForAway - leg.goalsAgainstAway);
  const total = 5;
  let homeWins = 0;
  let draws = 0;
  let awayWins = 0;
  let totalGoals = 0;
  let bttsCount = 0;
  let over15Count = 0;
  let over25Count = 0;

  const meetings: H2HMeetingRow[] = H2H_DATES.map((dateLabel, idx) => {
    const r = rng();
    let winner: 'home' | 'draw' | 'away';
    if (r < 0.44 + Math.max(-0.2, Math.min(0.28, homeAdvantage * 0.1))) {
      winner = 'home';
      homeWins += 1;
    } else if (r < 0.72) {
      winner = 'draw';
      draws += 1;
    } else {
      winner = 'away';
      awayWins += 1;
    }

    const avgSum = (leg.goalsForHome + leg.goalsForAway) / 2;
    const isHomeHost = idx % 2 === 0;
    let homeGoals = Math.max(0, Math.round(avgSum * 0.65 + (rng() - 0.35)));
    let awayGoals = Math.max(0, Math.round(avgSum * 0.45 + (rng() - 0.4)));

    if (winner === 'home') {
      homeGoals = Math.max(homeGoals, awayGoals + 1, 1);
    } else if (winner === 'away') {
      awayGoals = Math.max(awayGoals, homeGoals + 1, 1);
    } else {
      const d = Math.min(2, Math.max(0, Math.round((homeGoals + awayGoals) / 2)));
      homeGoals = d;
      awayGoals = d;
    }

    homeGoals = Math.min(4, homeGoals);
    awayGoals = Math.min(4, awayGoals);

    const sum = homeGoals + awayGoals;
    totalGoals += sum;
    const over15 = sum >= 2;
    const over25 = sum >= 3;
    const btts = homeGoals > 0 && awayGoals > 0;
    if (over15) over15Count += 1;
    if (over25) over25Count += 1;
    if (btts) bttsCount += 1;

    return {
      id: `h2h-${leg.id}-${idx}`,
      dateLabel,
      competition: leg.league,
      homeTeam: isHomeHost ? leg.homeTeam : leg.awayTeam,
      awayTeam: isHomeHost ? leg.awayTeam : leg.homeTeam,
      homeGoals: isHomeHost ? homeGoals : awayGoals,
      awayGoals: isHomeHost ? awayGoals : homeGoals,
      winner,
      over15,
      over25,
      btts,
    };
  });

  return {
    total,
    homeWins,
    draws,
    awayWins,
    avgGoals: Number((totalGoals / total).toFixed(1)),
    bttsPct: Math.round((bttsCount / total) * 100),
    over15Pct: Math.round((over15Count / total) * 100),
    over25Pct: Math.round((over25Count / total) * 100),
    meetings,
  };
}

function makeStreakNotes(
  team: string,
  form: FormResult[],
  gf: number,
  ga: number,
  isHome: boolean
): string[] {
  const wins = form.filter((f) => f === 'W').length;
  const unbeaten = form.filter((f) => f !== 'L').length;
  const notes: string[] = [];
  if (wins >= 4) notes.push(`${team} won ${wins} of their last 5 matches.`);
  else if (unbeaten >= 4) notes.push(`${team} unbeaten in ${unbeaten} of last 5.`);
  if (gf >= 2.1) notes.push(`Averaging ${gf.toFixed(1)} goals scored per match.`);
  if (ga <= 0.9) notes.push(`Tight back line allowing just ${ga.toFixed(1)} goals/game.`);
  if (ga >= 1.5) notes.push(`Conceding ${ga.toFixed(1)} goals/game recently.`);
  if (isHome && notes.length < 3) notes.push(`Consistent chance volume on home turf.`);
  if (!isHome && notes.length < 3) notes.push(`Relies on quick transitions away from home.`);
  return notes.slice(0, 3);
}

export function buildMatchStatsPack(leg: SlipLeg): MatchStatsPack {
  const homePos = parseRank(leg.homeRank, 3);
  const awayPos = parseRank(leg.awayRank, 8);
  const winProb = deriveWinProb(leg);
  const h2h = buildH2H(leg);

  const homeMatchesAll = buildRecentList(
    leg.homeTeam,
    leg.awayTeam,
    leg.league,
    leg.homeForm,
    leg.goalsForHome,
    leg.goalsAgainstHome,
    `${leg.id}-h`,
    'All'
  );
  const homeMatchesHome = buildRecentList(
    leg.homeTeam,
    leg.awayTeam,
    leg.league,
    leg.homeForm,
    leg.goalsForHome + 0.15,
    Math.max(0.4, leg.goalsAgainstHome - 0.1),
    `${leg.id}-hh`,
    'Home'
  );
  const homeMatchesAway = buildRecentList(
    leg.homeTeam,
    leg.awayTeam,
    leg.league,
    leg.homeForm,
    Math.max(0.6, leg.goalsForHome - 0.25),
    leg.goalsAgainstHome + 0.15,
    `${leg.id}-ha`,
    'Away'
  );

  const awayMatchesAll = buildRecentList(
    leg.awayTeam,
    leg.homeTeam,
    leg.league,
    leg.awayForm,
    leg.goalsForAway,
    leg.goalsAgainstAway,
    `${leg.id}-a`,
    'All'
  );
  const awayMatchesHome = buildRecentList(
    leg.awayTeam,
    leg.homeTeam,
    leg.league,
    leg.awayForm,
    leg.goalsForAway + 0.15,
    Math.max(0.4, leg.goalsAgainstAway - 0.1),
    `${leg.id}-ah`,
    'Home'
  );
  const awayMatchesAway = buildRecentList(
    leg.awayTeam,
    leg.homeTeam,
    leg.league,
    leg.awayForm,
    Math.max(0.6, leg.goalsForAway - 0.2),
    leg.goalsAgainstAway + 0.2,
    `${leg.id}-aa`,
    'Away'
  );

  const homeO15Count = homeMatchesAll.filter((m) => m.over15).length;
  const awayO15Count = awayMatchesAll.filter((m) => m.over15).length;
  const homeO25Count = homeMatchesAll.filter((m) => m.over25).length;
  const awayO25Count = awayMatchesAll.filter((m) => m.over25).length;
  const homeBttsCount = homeMatchesAll.filter((m) => m.btts).length;
  const awayBttsCount = awayMatchesAll.filter((m) => m.btts).length;

  const homeCsCount = homeMatchesAll.filter((m) =>
    m.venue === 'H' ? m.awayGoals === 0 : m.homeGoals === 0
  ).length;
  const awayCsCount = awayMatchesAll.filter((m) =>
    m.venue === 'H' ? m.awayGoals === 0 : m.homeGoals === 0
  ).length;

  const homeO15Pct = Math.round((homeO15Count / 5) * 100);
  const awayO15Pct = Math.round((awayO15Count / 5) * 100);
  const homeBttsPct = Math.round((homeBttsCount / 5) * 100);
  const awayBttsPct = Math.round((awayBttsCount / 5) * 100);
  const homeCleanSheetPct = Math.round((homeCsCount / 5) * 100);
  const awayCleanSheetPct = Math.round((awayCsCount / 5) * 100);

  const homeCorners = Number(
    (homeMatchesAll.reduce((s, m) => s + m.corners, 0) / 5 - 3.6).toFixed(1)
  );
  const awayCorners = Number(
    (awayMatchesAll.reduce((s, m) => s + m.corners, 0) / 5 - 4.1).toFixed(1)
  );
  const homePoss = clampPct(50 + (leg.goalsForHome - leg.goalsForAway) * 8 + (awayPos - homePos) * 0.6);
  const awayPoss = 100 - homePoss;
  const homeCards = Number(
    (homeMatchesAll.reduce((s, m) => s + m.yellowCards, 0) / 5 * 0.52).toFixed(1)
  );
  const awayCards = Number(
    (awayMatchesAll.reduce((s, m) => s + m.yellowCards, 0) / 5 * 0.56).toFixed(1)
  );

  const homeUnbeatenCount = leg.homeForm.filter((f) => f !== 'L').length;
  const awayUnbeatenCount = leg.awayForm.filter((f) => f !== 'L').length;
  const homeScoredCount = homeMatchesAll.filter((m) =>
    m.venue === 'H' ? m.homeGoals > 0 : m.awayGoals > 0
  ).length;
  const awayScoredCount = awayMatchesAll.filter((m) =>
    m.venue === 'H' ? m.homeGoals > 0 : m.awayGoals > 0
  ).length;

  const overviewBars: StatComparisonRow[] = [
    {
      label: 'Goals Scored / Match',
      homeValue: leg.goalsForHome.toFixed(1),
      awayValue: leg.goalsForAway.toFixed(1),
      ...splitBar(leg.goalsForHome, leg.goalsForAway),
      highlight:
        leg.goalsForHome > leg.goalsForAway
          ? 'home'
          : leg.goalsForAway > leg.goalsForHome
            ? 'away'
            : 'even',
    },
    {
      label: 'Goals Conceded / Match',
      homeValue: leg.goalsAgainstHome.toFixed(1),
      awayValue: leg.goalsAgainstAway.toFixed(1),
      ...splitBar(leg.goalsAgainstHome, leg.goalsAgainstAway),
      highlight:
        leg.goalsAgainstHome < leg.goalsAgainstAway
          ? 'home'
          : leg.goalsAgainstAway < leg.goalsAgainstHome
            ? 'away'
            : 'even',
    },
    {
      label: 'Avg Possession',
      homeValue: `${homePoss}%`,
      awayValue: `${awayPoss}%`,
      homePct: homePoss,
      awayPct: awayPoss,
      highlight: homePoss > awayPoss ? 'home' : awayPoss > homePoss ? 'away' : 'even',
    },
    {
      label: 'Corners Won / Match',
      homeValue: homeCorners.toFixed(1),
      awayValue: awayCorners.toFixed(1),
      ...splitBar(homeCorners, awayCorners),
      highlight: homeCorners > awayCorners ? 'home' : awayCorners > homeCorners ? 'away' : 'even',
    },
    {
      label: 'Yellow Cards / Match',
      homeValue: homeCards.toFixed(1),
      awayValue: awayCards.toFixed(1),
      ...splitBar(homeCards, awayCards),
      highlight: homeCards < awayCards ? 'home' : awayCards < homeCards ? 'away' : 'even',
    },
  ];

  const marketTrends: MarketTrendRow[] = [
    {
      label: 'Over 1.5 Goals',
      homePct: homeO15Pct,
      awayPct: awayO15Pct,
      homeRecord: `${homeO15Count}/5`,
      awayRecord: `${awayO15Count}/5`,
    },
    {
      label: 'Over 2.5 Goals',
      homePct: Math.round((homeO25Count / 5) * 100),
      awayPct: Math.round((awayO25Count / 5) * 100),
      homeRecord: `${homeO25Count}/5`,
      awayRecord: `${awayO25Count}/5`,
    },
    {
      label: 'BTTS (Both Score)',
      homePct: homeBttsPct,
      awayPct: awayBttsPct,
      homeRecord: `${homeBttsCount}/5`,
      awayRecord: `${awayBttsCount}/5`,
    },
    {
      label: 'Unbeaten (Double Chance)',
      homePct: Math.round((homeUnbeatenCount / 5) * 100),
      awayPct: Math.round((awayUnbeatenCount / 5) * 100),
      homeRecord: `${homeUnbeatenCount}/5`,
      awayRecord: `${awayUnbeatenCount}/5`,
    },
    {
      label: 'Team Scores 1+',
      homePct: Math.round((homeScoredCount / 5) * 100),
      awayPct: Math.round((awayScoredCount / 5) * 100),
      homeRecord: `${homeScoredCount}/5`,
      awayRecord: `${awayScoredCount}/5`,
    },
    {
      label: 'Clean Sheet',
      homePct: homeCleanSheetPct,
      awayPct: awayCleanSheetPct,
      homeRecord: `${homeCsCount}/5`,
      awayRecord: `${awayCsCount}/5`,
    },
  ];

  const rngTiming = makeRng(`timing-${leg.id}`);
  const periods = ['0–15′', '16–30′', '31–45′', '46–60′', '61–75′', '76–90′'];
  const rawHome = periods.map((_, i) => 10 + i * 2 + Math.floor(rngTiming() * 10));
  const rawAway = periods.map((_, i) => 9 + i * 2.2 + Math.floor(rngTiming() * 10));
  const sumH = rawHome.reduce((a, b) => a + b, 0);
  const sumA = rawAway.reduce((a, b) => a + b, 0);
  const goalTiming: GoalTimingBucket[] = periods.map((period, i) => ({
    period,
    homePct: Math.round((rawHome[i] / sumH) * 100),
    awayPct: Math.round((rawAway[i] / sumA) * 100),
  }));

  return {
    winProb,
    overviewBars,
    quickBadges: {
      homePos,
      awayPos,
      homeO15Pct,
      awayO15Pct,
      homeBttsPct,
      awayBttsPct,
      homeCleanSheetPct,
      awayCleanSheetPct,
    },
    h2h,
    standings: {
      All: buildMiniStandings(leg, homePos, awayPos, 'All'),
      Home: buildMiniStandings(leg, homePos, awayPos, 'Home'),
      Away: buildMiniStandings(leg, homePos, awayPos, 'Away'),
    },
    recentMatches: {
      home: {
        All: homeMatchesAll,
        Home: homeMatchesHome,
        Away: homeMatchesAway,
      },
      away: {
        All: awayMatchesAll,
        Home: awayMatchesHome,
        Away: awayMatchesAway,
      },
    },
    marketTrends,
    goalTiming,
    streakNotes: {
      home: makeStreakNotes(
        leg.homeTeam,
        leg.homeForm,
        leg.goalsForHome,
        leg.goalsAgainstHome,
        true
      ),
      away: makeStreakNotes(
        leg.awayTeam,
        leg.awayForm,
        leg.goalsForAway,
        leg.goalsAgainstAway,
        false
      ),
    },
  };
}
