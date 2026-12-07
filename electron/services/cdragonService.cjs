// electron/services/cdragonService.cjs
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { getCacheDir, ensureCacheDir } = require('./dataDir.cjs');

const { cleanTftDescription, stripViDiacritics } = require('./viTranslator.cjs');

const CACHE_DIR = getCacheDir();
const CACHE_FILE = path.join(CACHE_DIR, 'cdragon-index.json');
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const SCHEMA_VERSION = 3;
const CDRAGON_URL_VI = 'https://raw.communitydragon.org/latest/cdragon/tft/vi_vn.json';
const CDRAGON_URL_EN = 'https://raw.communitydragon.org/latest/cdragon/tft/en_us.json';

function toCdragonIconUrl(rawPath) {
  if (!rawPath || typeof rawPath !== 'string') return '';
  if (rawPath.startsWith('http://') || rawPath.startsWith('https://')) return rawPath;
  const clean = rawPath
    .replace(/^\/+/, '')
    .toLowerCase()
    .replace(/\.(tex|dds)$/i, '.png');
  return `https://raw.communitydragon.org/latest/game/${clean}`;
}

function normalizeKey(str) {
  return stripViDiacritics(str)
    .toLowerCase()
    .replace(/^(da_|tft\d+_|tft_item_|tft_augment_|tft_trait_|tft_)/i, '')
    .replace(/[^a-z0-9]/g, '');
}

function fnv1aHex(str) {
  let h = 0x811c9dc5;
  const s = String(str || '').toLowerCase();
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `{${h.toString(16).padStart(8, '0')}}`;
}

function resolveCdragonDesc(rawDesc, effects) {
  if (!rawDesc) return '';
  const effMap = {};
  if (effects && typeof effects === 'object') {
    for (const [k, v] of Object.entries(effects)) {
      if (typeof v === 'number' && Number.isFinite(v)) {
        effMap[k.toLowerCase()] = v;
      }
    }
  }
  const substituted = String(rawDesc).replace(/@([A-Za-z0-9_.]+?)(?:\*([0-9.]+))?@/g, (_, key, mult) => {
    const kLower = key.toLowerCase();
    let val = effMap[kLower];
    if (val == null) val = effMap[fnv1aHex(kLower)];
    if (val == null) return '';
    const scaled = mult ? val * Number(mult) : val;
    const rounded = Math.abs(scaled - Math.round(scaled)) < 0.01 ? Math.round(scaled) : Number(scaled.toFixed(1));
    return String(rounded);
  });
  return cleanTftDescription(substituted).replace(/@[^@\s]+@/g, '').replace(/[ \t]{2,}/g, ' ').trim();
}

function putAugmentKey(map, key, entry) {
  if (!key) return;
  const prev = map[key];
  const prevMissing = !prev || !prev.icon || /missing-t\d/i.test(prev.icon);
  const nextMissing = !entry.icon || /missing-t\d/i.test(entry.icon);
  if (!prev || (prevMissing && !nextMissing)) {
    map[key] = entry;
  }
}

function readDiskCache() {
  try {
    if (!fs.existsSync(CACHE_FILE)) return null;
    const data = JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8'));
    if (!data || !data.fetchedAt || data.schemaVersion !== SCHEMA_VERSION) return null;
    return data;
  } catch {
    return null;
  }
}

function buildCompactIndex(rawVi, rawEn) {
  const champions = {};
  const items = {};
  const traits = {};
  const augments = {};

  const sets = rawVi?.sets || {};
  const setKeys = Object.keys(sets)
    .filter((k) => /^\d+$/.test(k))
    .sort((a, b) => Number(a) - Number(b));
  const latestKey = setKeys[setKeys.length - 1] || '';
  const latestSet = sets[latestKey] || {};

  // Index champions across ALL sets (ascending so newer sets take priority)
  for (const sk of setKeys) {
    const viSet = sets[sk] || {};
    const enSet = rawEn?.sets?.[sk] || {};
    const enChampByApi = {};
    for (const c of enSet.champions || []) {
      if (c.apiName) enChampByApi[c.apiName] = c;
    }

    for (const c of viSet.champions || []) {
      if (!c.apiName || !c.name) continue;
      const icon = toCdragonIconUrl(c.tileIcon || c.squareIcon || c.icon);
      const enC = enChampByApi[c.apiName];
      const entry = {
        apiName: c.apiName,
        name: c.name,
        enName: enC?.name || c.name,
        cost: Number(c.cost || 1),
        traits: Array.isArray(c.traits) ? c.traits : [],
        icon,
      };
      champions[c.apiName] = entry;
      champions[normalizeKey(c.apiName)] = entry;
      if (enC?.name) champions[normalizeKey(enC.name)] = entry;
      champions[normalizeKey(c.name)] = entry;
    }

    const enTraitByApi = {};
    for (const t of enSet.traits || []) {
      if (t.apiName) enTraitByApi[t.apiName] = t;
    }
    for (const t of viSet.traits || []) {
      if (!t.apiName || !t.name) continue;
      const enT = enTraitByApi[t.apiName];
      const entry = {
        apiName: t.apiName,
        name: t.name,
        enName: enT?.name || t.name,
        icon: toCdragonIconUrl(t.icon),
      };
      traits[t.apiName] = entry;
      traits[normalizeKey(t.apiName)] = entry;
      if (enT?.name) traits[normalizeKey(enT.name)] = entry;
      traits[normalizeKey(t.name)] = entry;
    }
  }

  // Cross-link EN items -> VI items by apiName
  const enItemByApi = {};
  for (const it of rawEn?.items || []) {
    if (it.apiName) enItemByApi[it.apiName] = it;
  }

  const allItems = Array.isArray(rawVi?.items) ? rawVi.items : [];
  for (const it of allItems) {
    if (!it.apiName || !it.name) continue;
    const composition = Array.isArray(it.composition) ? it.composition : [];
    const isAugment =
      /augment/i.test(it.apiName) ||
      /augment/i.test(it.icon || '') ||
      (/^da_/i.test(it.apiName) && composition.length === 0 && !/emblem|item/i.test(it.apiName));
    const icon = toCdragonIconUrl(it.icon);
    const enIt = enItemByApi[it.apiName];
    const entry = {
      apiName: it.apiName,
      name: it.name,
      enName: enIt?.name || it.name,
      icon,
      composition,
      desc: resolveCdragonDesc(it.desc || '', it.effects || {}),
    };
    if (isAugment) {
      putAugmentKey(augments, it.apiName, entry);
      putAugmentKey(augments, normalizeKey(it.apiName), entry);
      if (enIt?.name) putAugmentKey(augments, normalizeKey(enIt.name), entry);
      putAugmentKey(augments, normalizeKey(it.name), entry);
    } else {
      items[it.apiName] = entry;
      items[normalizeKey(it.apiName)] = entry;
      if (enIt?.name) items[normalizeKey(enIt.name)] = entry;
      items[normalizeKey(it.name)] = entry;
    }
  }

  return {
    schemaVersion: SCHEMA_VERSION,
    fetchedAt: new Date().toISOString(),
    latestSetKey: latestKey,
    latestSetName: latestSet.name || `Set ${latestKey}`,
    counts: {
      champions: (latestSet.champions || []).length,
      traits: (latestSet.traits || []).length,
      items: Object.keys(items).length,
      augments: Object.keys(augments).length,
    },
    champions,
    items,
    traits,
    augments,
  };
}

let memoryIndex = null;

async function getCdragonIndex(force = false) {
  if (!force && memoryIndex && memoryIndex.schemaVersion === SCHEMA_VERSION) {
    const age = Date.now() - Date.parse(memoryIndex.fetchedAt);
    if (age < CACHE_TTL_MS) return memoryIndex;
  }

  const disk = readDiskCache();
  if (!force && disk) {
    const age = Date.now() - Date.parse(disk.fetchedAt);
    if (age < CACHE_TTL_MS) {
      memoryIndex = disk;
      return memoryIndex;
    }
  }

  try {
    const [viRes, enRes] = await Promise.all([
      fetch(CDRAGON_URL_VI, { signal: AbortSignal.timeout(25000) }),
      fetch(CDRAGON_URL_EN, { signal: AbortSignal.timeout(25000) }),
    ]);
    if (!viRes.ok) throw new Error(`CDragon VI HTTP ${viRes.status}`);
    const rawVi = await viRes.json();
    const rawEn = enRes.ok ? await enRes.json() : null;
    const index = buildCompactIndex(rawVi, rawEn);
    ensureCacheDir();
    fs.writeFileSync(CACHE_FILE, JSON.stringify(index), 'utf8');
    memoryIndex = index;
    return index;
  } catch (err) {
    if (disk) {
      memoryIndex = disk;
      return disk;
    }
    return {
      schemaVersion: SCHEMA_VERSION,
      fetchedAt: new Date().toISOString(),
      latestSetKey: '',
      latestSetName: 'Offline Fallback',
      error: err.message,
      counts: { champions: 0, traits: 0, items: 0, augments: 0 },
      champions: {},
      items: {},
      traits: {},
      augments: {},
    };
  }
}

module.exports = {
  getCdragonIndex,
  toCdragonIconUrl,
  normalizeKey,
};
