import { promises as fs } from 'node:fs';
import path from 'node:path';
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const filePath = path.resolve(process.cwd(), 'data', 'state.json');
    const raw = await fs.readFile(filePath, 'utf8');
    const json = JSON.parse(raw);
    return NextResponse.json(json, {
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate',
      },
    });
  } catch {
    return NextResponse.json(
      { error: 'state.json not found' },
      { status: 404, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
