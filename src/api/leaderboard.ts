import type { LeaderboardEntry } from '../types';

/**
 * Shared global leaderboard endpoint hosted permanently on Netlify Functions + Netlify Blobs.
 * Both the Netlify deployment AND GitHub Pages deployment read/write the exact same cloud store.
 */
export const CLOUD_LEADERBOARD_URL =
  'https://angel-hernandez-experience.netlify.app/.netlify/functions/leaderboard';

const LOCAL_CACHE_KEY = 'angel-hernandez-leaderboard-cache-v1';
const SAVED_NAME_KEY = 'angel-hernandez-player-name-v1';

function resolveEndpoint(): string {
  if (typeof window !== 'undefined' && window.location.hostname.endsWith('.netlify.app')) {
    return '/.netlify/functions/leaderboard';
  }
  return CLOUD_LEADERBOARD_URL;
}

export function getSavedPlayerName(): string {
  try {
    return localStorage.getItem(SAVED_NAME_KEY) || '';
  } catch {
    return '';
  }
}

export function setSavedPlayerName(name: string): void {
  try {
    localStorage.setItem(SAVED_NAME_KEY, name);
  } catch {
    // Ignore storage quota errors
  }
}

function readLocalCache(): LeaderboardEntry[] {
  try {
    const raw = localStorage.getItem(LOCAL_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalCache(entries: LeaderboardEntry[]): void {
  try {
    localStorage.setItem(LOCAL_CACHE_KEY, JSON.stringify(entries.slice(0, 100)));
  } catch {
    // Ignore storage quota errors
  }
}

export interface LeaderboardFetchResult {
  entries: LeaderboardEntry[];
  source: 'cloud' | 'local';
}

export async function fetchGlobalLeaderboard(): Promise<LeaderboardFetchResult> {
  try {
    const res = await fetch(resolveEndpoint(), {
      method: 'GET',
      headers: { Accept: 'application/json' }
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as { entries?: LeaderboardEntry[] };
    const entries = Array.isArray(data.entries) ? data.entries : [];
    writeLocalCache(entries);
    return { entries, source: 'cloud' };
  } catch {
    return { entries: readLocalCache(), source: 'local' };
  }
}

export interface SubmitScorePayload {
  name: string;
  correctCalls: number;
  totalCalls: number;
  borderlinePct: number | null;
  bestStreak: number;
  ejections: number;
}

export interface SubmitScoreResult {
  entry: LeaderboardEntry;
  rank: number;
  entries: LeaderboardEntry[];
  source: 'cloud' | 'local';
}

export async function submitGlobalScore(payload: SubmitScorePayload): Promise<SubmitScoreResult> {
  const cleanName = payload.name.trim().slice(0, 24);
  setSavedPlayerName(cleanName);

  try {
    const res = await fetch(resolveEndpoint(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ ...payload, name: cleanName })
    });
    if (!res.ok) {
      const errBody = await res.json().catch(() => ({}));
      throw new Error((errBody as { error?: string }).error || `HTTP ${res.status}`);
    }
    const data = (await res.json()) as {
      entry: LeaderboardEntry;
      rank: number;
      entries: LeaderboardEntry[];
    };
    writeLocalCache(data.entries);
    return { ...data, source: 'cloud' };
  } catch {
    // Offline fallback so the player never loses their score if offline
    const accuracyPct = Number(((payload.correctCalls / payload.totalCalls) * 100).toFixed(1));
    const localEntry: LeaderboardEntry = {
      id: `local-${Date.now().toString(36)}`,
      name: cleanName,
      correctCalls: payload.correctCalls,
      totalCalls: payload.totalCalls,
      accuracyPct,
      borderlinePct: payload.borderlinePct,
      bestStreak: payload.bestStreak,
      ejections: payload.ejections,
      createdAt: new Date().toISOString()
    };
    const merged = [...readLocalCache(), localEntry].sort((a, b) => {
      if (b.accuracyPct !== a.accuracyPct) return b.accuracyPct - a.accuracyPct;
      return b.correctCalls - a.correctCalls;
    });
    writeLocalCache(merged);
    const rank = merged.findIndex((e) => e.id === localEntry.id) + 1;
    return { entry: localEntry, rank, entries: merged, source: 'local' };
  }
}
