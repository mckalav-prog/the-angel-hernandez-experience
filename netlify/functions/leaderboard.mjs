import { getStore } from '@netlify/blobs';

const STORE_NAME = 'angel-hernandez-leaderboard';
const KEY_NAME = 'entries-20p-v1';
const GAME_PITCH_COUNT = 20;
const MAX_ENTRIES = 200;

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store'
};

function sanitizeName(raw) {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 24);
}

function sortEntries(entries) {
  return [...entries].sort((a, b) => {
    if (b.accuracyPct !== a.accuracyPct) return b.accuracyPct - a.accuracyPct;
    if (b.correctCalls !== a.correctCalls) return b.correctCalls - a.correctCalls;
    const bBorder = b.borderlinePct ?? -1;
    const aBorder = a.borderlinePct ?? -1;
    if (bBorder !== aBorder) return bBorder - aBorder;
    if (b.bestStreak !== a.bestStreak) return b.bestStreak - a.bestStreak;
    return String(a.createdAt).localeCompare(String(b.createdAt));
  });
}

async function readEntries(store) {
  const data = await store.get(KEY_NAME, { type: 'json' });
  if (Array.isArray(data)) return data;
  return [];
}

export default async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  try {
    const store = getStore({ name: STORE_NAME, consistency: 'strong' });

    if (req.method === 'GET') {
      const entries = sortEntries(await readEntries(store));
      return new Response(JSON.stringify({ entries }), {
        status: 200,
        headers: CORS_HEADERS
      });
    }

    if (req.method === 'POST') {
      const body = await req.json();
      const name = sanitizeName(body?.name);
      if (!name) {
        return new Response(JSON.stringify({ error: 'Name is required (1-24 characters).' }), {
          status: 400,
          headers: CORS_HEADERS
        });
      }

      const totalCalls = Math.round(Number(body?.totalCalls));
      const correctCalls = Math.round(Number(body?.correctCalls));
      if (
        !Number.isFinite(totalCalls) ||
        totalCalls !== GAME_PITCH_COUNT ||
        !Number.isFinite(correctCalls) ||
        correctCalls < 0 ||
        correctCalls > totalCalls
      ) {
        return new Response(JSON.stringify({ error: `Valid ${GAME_PITCH_COUNT}-pitch score is required.` }), {
          status: 400,
          headers: CORS_HEADERS
        });
      }

      const accuracyPct = Number(((correctCalls / totalCalls) * 100).toFixed(1));
      const borderlinePct =
        body?.borderlinePct === null || body?.borderlinePct === undefined
          ? null
          : Math.max(0, Math.min(100, Math.round(Number(body.borderlinePct))));
      const bestStreak = Math.max(0, Math.min(GAME_PITCH_COUNT, Math.round(Number(body?.bestStreak) || 0)));
      const ejections = Math.max(0, Math.min(GAME_PITCH_COUNT, Math.round(Number(body?.ejections) || 0)));

      const entry = {
        id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
        name,
        correctCalls,
        totalCalls,
        accuracyPct,
        borderlinePct,
        bestStreak,
        ejections,
        createdAt: new Date().toISOString()
      };

      const existing = await readEntries(store);
      const updated = sortEntries([...existing, entry]).slice(0, MAX_ENTRIES);
      await store.setJSON(KEY_NAME, updated);

      const rank = updated.findIndex((e) => e.id === entry.id) + 1;

      return new Response(JSON.stringify({ entry, rank, entries: updated }), {
        status: 201,
        headers: CORS_HEADERS
      });
    }

    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: CORS_HEADERS
    });
  } catch (err) {
    return new Response(
      JSON.stringify({ error: 'Leaderboard storage error', detail: String(err?.message || err) }),
      { status: 500, headers: CORS_HEADERS }
    );
  }
};
