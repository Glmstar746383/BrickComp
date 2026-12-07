import type { SavedRiotAccount } from '../types';

const RIOT_ACCOUNT_KEY = 'brickcomp_riot_account';

export function getSavedRiotAccount(): SavedRiotAccount | null {
  try {
    const raw = window.localStorage.getItem(RIOT_ACCOUNT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedRiotAccount>;
    if (!parsed.gameName || !parsed.tagLine) return null;
    return {
      region: (parsed.region || 'VN2').toUpperCase(),
      gameName: String(parsed.gameName).trim(),
      tagLine: String(parsed.tagLine).trim(),
    };
  } catch {
    return null;
  }
}

export function saveRiotAccount(acc: SavedRiotAccount | null): void {
  try {
    if (!acc) {
      window.localStorage.removeItem(RIOT_ACCOUNT_KEY);
      return;
    }
    window.localStorage.setItem(
      RIOT_ACCOUNT_KEY,
      JSON.stringify({
        region: (acc.region || 'VN2').toUpperCase(),
        gameName: acc.gameName.trim(),
        tagLine: acc.tagLine.trim(),
      })
    );
  } catch {
    // Ignore storage failures
  }
}

export function parseRiotIdInput(raw: string): { gameName: string; tagLine: string } | null {
  const s = String(raw || '').trim();
  const hashIdx = s.lastIndexOf('#');
  if (hashIdx <= 0 || hashIdx >= s.length - 1) return null;
  const gameName = s.slice(0, hashIdx).trim();
  const tagLine = s.slice(hashIdx + 1).trim().replace(/^#/, '');
  if (!gameName || !tagLine) return null;
  return { gameName, tagLine };
}
