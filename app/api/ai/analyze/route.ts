import { GoogleGenAI } from '@google/genai';
import { NextRequest, NextResponse } from 'next/server';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

interface MatchContext {
  league: string;
  homeTeam: string;
  awayTeam: string;
  kickoff: string;
  market: string;
  odds: number;
  confidencePct: number;
  goalsForHome: number;
  goalsAgainstHome: number;
  goalsForAway: number;
  goalsAgainstAway: number;
  homeForm: string;
  awayForm: string;
  h2hNote: string;
  motivationNote: string;
  lineupStatus: string;
  reasoning: string;
  keyRisk: string;
}

export async function POST(req: NextRequest) {
  try {
    if (!process.env.GEMINI_API_KEY) {
      return NextResponse.json(
        { error: 'SERVER_KEY_MISSING' },
        { status: 503 }
      );
    }

    const body = await req.json();
    const question = typeof body?.question === 'string' ? body.question.trim() : '';
    const mode = body?.mode === 'slip' ? 'slip' : 'match';
    const match = body?.match as MatchContext | undefined;
    const slipMatches = Array.isArray(body?.slipMatches)
      ? (body.slipMatches as MatchContext[]).slice(0, 6)
      : [];

    if (!question) {
      return NextResponse.json(
        { error: 'Please enter a question to analyze.' },
        { status: 400 }
      );
    }

    const systemInstruction =
      'You are PitchSlip AI Match Analyst — a calm, editorial, data-backed analyst covering Men’s football. Focus strictly on predictions, odds, team form, goals scored/conceded, head-to-head trends, lineup status, and tactical risks. NEVER discuss money, stakes, bankrolls, currency, payouts, or betting units. Keep replies clear, structured, warm, and under 140 words.';

    let prompt = '';

    if (mode === 'slip' && slipMatches.length > 0) {
      const combinedOdds = slipMatches
        .reduce((acc, m) => acc * (Number(m.odds) || 1), 1)
        .toFixed(2);
      const summary = slipMatches
        .map(
          (m, idx) =>
            `${idx + 1}. [${m.league}] ${m.homeTeam} vs ${m.awayTeam} (${m.kickoff}): ${m.market} @ ${Number(m.odds).toFixed(2)} | Est. Chance ${m.confidencePct}% | Goals Avg: ${m.goalsForHome}/${m.goalsAgainstHome} vs ${m.goalsForAway}/${m.goalsAgainstAway} | Form: ${m.homeForm} vs ${m.awayForm} | Lineup: ${m.lineupStatus} | H2H: ${m.h2hNote} | Schedule: ${m.motivationNote} | Reason: ${m.reasoning} | Risk: ${m.keyRisk}`
        )
        .join('\n');

      prompt = `Analyze this multi-leg PitchSlip selection (Combined Odds: ${combinedOdds}) and answer the user's question concisely across all legs:\n\n${summary}\n\nUser question: ${question}`;
    } else if (match) {
      prompt = `Fixture Profile:
- League: ${match.league}
- Match: ${match.homeTeam} vs ${match.awayTeam} (${match.kickoff})
- Pick: ${match.market} @ ${Number(match.odds).toFixed(2)} (Estimated chance: ${match.confidencePct}%)
- Goals Avg: ${match.homeTeam} scores ${match.goalsForHome} / concedes ${match.goalsAgainstHome} | ${match.awayTeam} scores ${match.goalsForAway} / concedes ${match.goalsAgainstAway}
- Last 5 Form: ${match.homeTeam} ${match.homeForm} | ${match.awayTeam} ${match.awayForm}
- H2H Trend: ${match.h2hNote}
- Schedule / Motivation: ${match.motivationNote}
- Lineup Status: ${match.lineupStatus}
- Why It Fits: ${match.reasoning}
- Key Risk: ${match.keyRisk}

User Question: ${question}`;
    } else {
      prompt = question;
    }

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: prompt,
      system_instruction: systemInstruction,
      generation_config: { thinking_level: 'low' },
      store: false,
    });

    const answer = interaction.output_text?.trim();
    if (!answer) {
      return NextResponse.json(
        { error: 'AI returned an empty answer. Please try again.' },
        { status: 502 }
      );
    }

    return NextResponse.json({ answer });
  } catch (err: unknown) {
    const rawMsg =
      err instanceof Error ? err.message : 'Unable to reach AI analyst right now.';
    const status =
      rawMsg.includes('API_KEY_INVALID') || rawMsg.includes('PERMISSION_DENIED')
        ? 403
        : rawMsg.includes('RESOURCE_EXHAUSTED') || rawMsg.includes('429')
          ? 429
          : 500;
    const error =
      status === 403
        ? 'API_KEY_ERROR'
        : status === 429
          ? 'RATE_LIMITED'
          : rawMsg;
    return NextResponse.json({ error }, { status });
  }
}
