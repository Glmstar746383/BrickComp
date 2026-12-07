// electron/services/sources/lolchess.cjs
'use strict';

const { cleanTftDescription, normalizeLookupKey } = require('../viTranslator.cjs');

const URL_VI = 'https://lolchess.gg/meta?hl=vi';
const URL_EN = 'https://lolchess.gg/meta?hl=en';
const DAKGG_AUGS_VI = 'https://tft.dakgg.io/api/v1/data/augments?hl=vi&season=set19';
const DAKGG_AUGS_EN = 'https://tft.dakgg.io/api/v1/data/augments?hl=en&season=set19';

function extractNextData(html) {
  const m = html.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/);
  if (!m) throw new Error('LoLChess __NEXT_DATA__ not found');
  return JSON.parse(m[1]);
}

function indexToRowCol(slotIndex) {
  const zero = Math.max(0, Number(slotIndex || 1) - 1);
  return {
    row: Math.min(3, Math.floor(zero / 7)),
    col: zero % 7,
  };
}

function extractQueriesData(nextData) {
  const queries = nextData?.props?.pageProps?.dehydratedState?.queries || [];
  const champions = [];
  const items = [];
  const traits = [];
  let guideDecks = [];
  let patchName = '';

  for (const q of queries) {
    const data = q?.state?.data;
    if (!data || typeof data !== 'object') continue;
    if (Array.isArray(data.champions)) champions.push(...data.champions);
    if (Array.isArray(data.items)) items.push(...data.items);
    if (Array.isArray(data.traits)) traits.push(...data.traits);
    if (Array.isArray(data.guideDecks)) guideDecks = data.guideDecks;
    if (Array.isArray(data.guides) && data.guides[0]?.name) patchName = data.guides[0].name;
  }
  return { champions, items, traits, guideDecks, patchName };
}

async function fetchHtml(url) {
  const res = await fetch(url, {
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      Accept: 'text/html,application/xhtml+xml',
    },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`LoLChess HTTP ${res.status}`);
  return res.text();
}

async function fetchLolchess() {
  const [viHtml, enHtml, augViJson, augEnJson] = await Promise.all([
    fetchHtml(URL_VI),
    fetchHtml(URL_EN).catch(() => null),
    fetch(DAKGG_AUGS_VI, {
      headers: { 'User-Agent': 'BrickComp/1.0' },
      signal: AbortSignal.timeout(15000),
    })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null),
    fetch(DAKGG_AUGS_EN, {
      headers: { 'User-Agent': 'BrickComp/1.0' },
      signal: AbortSignal.timeout(15000),
    })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null),
  ]);

  const viData = extractQueriesData(extractNextData(viHtml));
  const enData = enHtml ? extractQueriesData(extractNextData(enHtml)) : null;

  const champMap = {};
  const itemMap = {};
  const itemRefs = {};
  const champRefs = {};
  const traitRefs = {};
  const augmentRefs = {};

  const dakViAugs = Array.isArray(augViJson?.augments) ? augViJson.augments : [];
  const dakEnAugs = Array.isArray(augEnJson?.augments) ? augEnJson.augments : [];
  const enAugByKey = {};
  for (const ea of dakEnAugs) {
    if (ea?.key) enAugByKey[ea.key] = ea;
    if (ea?.ingameKey) enAugByKey[ea.ingameKey] = ea;
  }
  for (const va of dakViAugs) {
    if (!va?.name) continue;
    const ea = enAugByKey[va.key] || enAugByKey[va.ingameKey] || {};
    const tNum = Number(va.tier || 0);
    const tierStr = tNum === 1 ? 'silver' : tNum === 2 ? 'gold' : tNum === 3 ? 'prismatic' : '';
    const ref = {
      apiName: va.ingameKey || va.key || va.name,
      name: va.name,
      enName: ea.name || va.name,
      imageUrl: va.imageUrl || '',
      desc: cleanTftDescription(va.desc || ''),
      tier: tierStr,
    };
    if (va.ingameKey) {
      augmentRefs[va.ingameKey] = ref;
      augmentRefs[normalizeLookupKey(va.ingameKey)] = ref;
    }
    if (va.key) {
      augmentRefs[va.key] = ref;
      augmentRefs[normalizeLookupKey(va.key)] = ref;
    }
    augmentRefs[normalizeLookupKey(va.name)] = ref;
    if (ea.name) augmentRefs[normalizeLookupKey(ea.name)] = ref;
  }

  for (const c of viData.champions) {
    if (!c.key) continue;
    champMap[c.key] = c;
    const ref = {
      name: c.name || c.key,
      imageUrl: c.imageUrl || c.originalImageUrl || '',
      cost: Array.isArray(c.cost) ? Number(c.cost[0] || 0) : Number(c.cost || 0),
    };
    champRefs[c.key] = ref;
    if (c.ingameKey) champRefs[c.ingameKey] = ref;
    champRefs[normalizeLookupKey(c.key)] = ref;
    if (c.name) champRefs[normalizeLookupKey(c.name)] = ref;
  }

  for (const it of viData.items) {
    if (!it.key) continue;
    itemMap[it.key] = it;
    const ref = { name: it.name || it.key, imageUrl: it.imageUrl || '' };
    itemRefs[it.key] = ref;
    if (it.ingameKey) itemRefs[it.ingameKey] = ref;
    itemRefs[normalizeLookupKey(it.key)] = ref;
    if (it.ingameKey) itemRefs[normalizeLookupKey(it.ingameKey)] = ref;
  }

  if (enData) {
    for (const it of enData.items) {
      const viRef = itemRefs[it.key] || itemRefs[normalizeLookupKey(it.key)];
      if (viRef && it.name) {
        itemRefs[normalizeLookupKey(it.name)] = viRef;
      }
    }
    for (const c of enData.champions) {
      const viRef = champRefs[c.key];
      if (viRef && c.name) {
        champRefs[normalizeLookupKey(c.name)] = viRef;
      }
    }
    for (const t of enData.traits) {
      const viT = viData.traits.find((x) => x.key === t.key);
      if (viT?.name) {
        traitRefs[normalizeLookupKey(t.key)] = viT.name;
        if (t.name) traitRefs[normalizeLookupKey(t.name)] = viT.name;
      }
    }
  }

  for (const t of viData.traits) {
    if (t.key && t.name) traitRefs[normalizeLookupKey(t.key)] = t.name;
  }

  const comps = viData.guideDecks.map((deck, idx) => {
    const slots = deck?.data?.slots || [];
    const champions = [];
    const allItems = new Set();
    const traitCounts = {};

    const board = slots.map((s) => {
      const cRef = champMap[s.champion] || {};
      const cName = cRef.name || s.champion || 'Unknown';
      champions.push(cName);
      for (const tr of cRef.traits || []) {
        const viTr = traitRefs[normalizeLookupKey(tr)] || tr;
        traitCounts[viTr] = (traitCounts[viTr] || 0) + 1;
      }

      const unitItems = (s.items || []).map((ik) => {
        const iRef = itemMap[ik] || {};
        const iName = iRef.name || ik;
        allItems.add(iName);
        return {
          id: ik,
          name: iName,
          imageUrl: iRef.imageUrl || '',
        };
      });

      const { row, col } = indexToRowCol(s.index);
      return {
        championId: cRef.ingameKey || s.champion,
        name: cName,
        starLevel: Number(s.star || 2),
        cost: Array.isArray(cRef.cost) ? Number(cRef.cost[0] || 0) : Number(cRef.cost || 0),
        row,
        col,
        imageUrl: cRef.imageUrl || cRef.originalImageUrl || '',
        items: unitItems,
      };
    });

    const threeStarCount = board.filter((u) => u.starLevel >= 3).length;
    const playstyle = threeStarCount >= 2 ? 'Reroll (Slow Roll)' : Number(deck.cost || 0) >= 95 ? 'Fast 8/9' : 'Chuẩn';
    const traits = Object.entries(traitCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([t, n]) => `${t} ${n}`);

    return {
      id: `lc-${deck.teamBuilderKey || idx}`,
      source: 'LoLChess',
      name: deck.name || `LoLChess #${idx + 1}`,
      patch: viData.patchName || deck.season || 'Live',
      tier: String(deck.tier || 'A').toUpperCase(),
      playstyle,
      levelPlan: deck.cost ? `Tổng giá ${deck.cost} vàng` : playstyle,
      difficulty: '',
      damageType: '',
      avgPlace: null,
      top4Rate: null,
      winRate: null,
      pickRate: null,
      style: `${playstyle} • ${champions.length} tướng • Tổng giá đội hình ${deck.cost || '?'} vàng`,
      guide: `Đội hình chuẩn từ LoLChess (${viData.patchName || 'live'}). Chủ lực: ${board.filter((u) => u.items.length > 0).map((u) => u.name).join(', ')}.`,
      conditions: '',
      champions,
      carries: board.filter((u) => u.items.length > 0).map((u) => u.name).slice(0, 3),
      traits,
      items: [...allItems],
      itemPriorities: [...allItems].slice(0, 5),
      carryBuilds: board
        .filter((u) => u.items.length > 0)
        .slice(0, 4)
        .map((u) => ({
          champion: u.name,
          role: 'Chủ lực',
          items: u.items.map((it) => it.name),
        })),
      board,
      augments: [],
    };
  });

  return {
    source: 'LoLChess',
    ok: comps.length > 0,
    fetchedAt: new Date().toISOString(),
    patch: viData.patchName,
    comps,
    augments: [],
    items: [],
    refs: {
      champions: champRefs,
      items: itemRefs,
      traits: traitRefs,
      augments: augmentRefs,
    },
    catalog: {
      champions: viData.champions,
      traits: viData.traits,
    },
  };
}

module.exports = { fetchLolchess };
