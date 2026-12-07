import type { ChampionInfo } from '../types';

function normKey(s: string): string {
  return String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/^(da_|tft\d+_|tft_)/i, '')
    .replace(/[^a-z0-9]/g, '');
}

const SPECIAL_SET19_CODES: Record<string, string> = {
  akalikda: '3ec',
  akalitruedamage: '3ea',
  akali: '3ec',
  chogath: '3f9',
  thebeastwhodevoursallsong: '3f9',
  quaithunuotchungmoibaihat: '3f9',
  wukong: '43b',
  ngokhong: '43b',
  nunu: '41e',
  nunuwillump: '41e',
  drmundo: '3fb',
  mundo: '3fb',
  baronnashor: '3f5',
};

export function extractSetKey(setName?: string): string {
  const m = String(setName || '').match(/TFTSet\d+(?:_Act\d+)?/i);
  return m ? m[0].replace(/^tftset/i, 'TFTSet') : 'TFTSet19';
}

export function buildPlannerCodeMap(champions?: ChampionInfo[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const [k, v] of Object.entries(SPECIAL_SET19_CODES)) {
    map.set(k, v);
  }
  for (const ch of champions || []) {
    const hex = String(ch.plannerCode || '').trim().toLowerCase();
    if (!/^[0-9a-f]{3}$/.test(hex)) continue;
    if (ch.id) map.set(normKey(ch.id), hex);
    if (ch.key) map.set(normKey(ch.key), hex);
    if (ch.name) map.set(normKey(ch.name), hex);
    const kId = normKey(ch.id).replace(/(?:19|18|17)$/, '');
    if (kId) map.set(kId, hex);
  }
  return map;
}

export function encodeTeamPlannerCode(
  units: Array<{ id?: string; championId?: string; name?: string } | string>,
  champions?: ChampionInfo[],
  setName?: string,
  hintText = ''
): string {
  const codeMap = buildPlannerCodeMap(champions);
  const hintLower = hintText.toLowerCase();
  const resolveCode = (rawId: string, rawName: string): string => {
    const kId = normKey(rawId);
    const kName = normKey(rawName);
    if (kId === 'akali' || kName === 'akali') {
      return /true\s*damage|truedamage/.test(hintLower) ? '3ea' : '3ec';
    }
    return (
      codeMap.get(kId) ||
      codeMap.get(kId.replace(/(?:19|18|17)$/, '')) ||
      codeMap.get(kName) ||
      codeMap.get(kName.replace(/(?:19|18|17)$/, '')) ||
      ''
    );
  };

  const hexList: string[] = [];
  const seen = new Set<string>();
  for (const u of units || []) {
    const rawId = typeof u === 'string' ? '' : u.championId || u.id || '';
    const rawName = typeof u === 'string' ? u : u.name || '';
    const hex = resolveCode(rawId, rawName);
    if (!hex || seen.has(hex)) continue;
    seen.add(hex);
    hexList.push(hex);
    if (hexList.length >= 10) break;
  }
  if (hexList.length === 0) return '';

  const setKey = extractSetKey(setName);
  const prefix = setKey === 'TFTSet13' || setKey === 'TFTSet4_Act2' ? '01' : '02';
  const pad = prefix === '02' ? '000' : '00';
  let out = prefix;
  for (let i = 0; i < 10; i++) {
    out += hexList[i] || pad;
  }
  return out + setKey;
}
