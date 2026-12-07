// electron/services/sources/metaTft.cjs
'use strict';

const { cleanTftDescription, normalizeLookupKey, translateDifficulty, translateRole } = require('../viTranslator.cjs');

const HC_BASE = 'https://api-hc.metatft.com';
const API_BASE = 'https://api.metatft.com';
const METATFT_LOOKUP_VI = 'https://data.metatft.com/lookups/TFTSet19_latest_vi_vn.json';
const METATFT_LOOKUP_EN = 'https://data.metatft.com/lookups/TFTSet19_latest_en_us.json';

function cleanMetaName(raw) {
  return String(raw || '')
    .replace(/^DA_(\d+_)?/i, '')
    .replace(/^TFT\d*_/i, '')
    .replace(/(19|18|17)(?=\s|$|_)/g, '')
    .replace(/\bIndie\b/gi, '')
    .replace(/_/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim();
}

function tierFromAvgPlace(avg) {
  if (!avg || avg <= 0) return 'B';
  if (avg < 4.25) return 'S';
  if (avg < 4.5) return 'A';
  if (avg < 4.75) return 'B';
  if (avg < 5.0) return 'C';
  return 'D';
}

function normalizeLevelling(lev) {
  const s = String(lev || '').toLowerCase();
  if (s.includes('5')) return 'Reroll (Cấp 5)';
  if (s.includes('6')) return 'Reroll (Cấp 6)';
  if (s.includes('7')) return 'Reroll (Cấp 7)';
  if (s.includes('8')) return 'Fast 8';
  if (s.includes('9')) return 'Fast 9';
  return lev || 'Chuẩn';
}

async function fetchJson(url) {
  const res = await fetch(url, {
    headers: { 'User-Agent': 'BrickComp/1.0' },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`MetaTFT ${url} HTTP ${res.status}`);
  return res.json();
}

const compDetailsCache = new Map();

function parseRawMetaTrait(raw) {
  const s = String(raw || '').trim();
  const m = s.match(/^(?:DA_)?(.+?)_(\d+)$/);
  if (m) {
    const base = m[1].replace(/(19|18|17)(?=_|$)/g, '').replace(/_+$/, '');
    return `${cleanMetaName(base)} ${m[2]}`;
  }
  return cleanMetaName(s);
}

async function fetchMetaTft() {
  const [setConfig, compsData, compsStatsData, compBuildsData, itemsData, augsData, lookupVi, lookupEn] = await Promise.all([
    fetchJson(`${HC_BASE}/tft-stat-api/tft_set_config`).catch(() => ({})),
    fetchJson(`${HC_BASE}/tft-comps-api/comps_data`),
    fetchJson(`${HC_BASE}/tft-comps-api/comps_stats`).catch(() => ({ results: [] })),
    fetchJson(`${HC_BASE}/tft-comps-api/comp_builds`).catch(() => ({ results: {} })),
    fetchJson(`${HC_BASE}/tft-stat-api/items`).catch(() => ({ results: [] })),
    fetchJson(`${HC_BASE}/tft-stat-api/augments_tiers`).catch(() => null),
    fetchJson(METATFT_LOOKUP_VI).catch(() => null),
    fetchJson(METATFT_LOOKUP_EN).catch(() => null),
  ]);

  const liveSet = setConfig?.live?.name || compsData?.results?.data?.tft_set || '';
  const metaClusterGroup = String(compsData?.results?.data?.cluster_id || compsStatsData?.cluster_id || '');
  const clusterDetails = compsData?.results?.data?.cluster_details || {};

  let compAugTiers = {};
  if (metaClusterGroup) {
    const caData = await fetchJson(
      `${HC_BASE}/tft-comps-api/comp_augment_tiers?cluster_id=${encodeURIComponent(metaClusterGroup)}`
    ).catch(() => null);
    compAugTiers = caData?.results || {};
  }

  const statsRows = Array.isArray(compsStatsData?.results) ? compsStatsData.results : [];
  let globalGames = Number(statsRows.find((r) => r && r.cluster === '')?.places?.[0] || 0);
  const statsByCluster = {};
  let fallbackSum = 0;
  for (const r of statsRows) {
    const cid = String(r?.cluster || '');
    if (!cid || cid === '-1' || !Array.isArray(r.places)) continue;
    const p = r.places;
    let cnt = 0;
    let placeSum = 0;
    for (let i = 0; i < 8; i++) {
      const n = Number(p[i] || 0);
      cnt += n;
      placeSum += n * (i + 1);
    }
    if (cnt <= 0) continue;
    fallbackSum += cnt;
    const avg = placeSum / cnt;
    const win = (Number(p[0] || 0) / cnt) * 100;
    const top4 = ((Number(p[0] || 0) + Number(p[1] || 0) + Number(p[2] || 0) + Number(p[3] || 0)) / cnt) * 100;
    const placementDist = Array.from({ length: 8 }, (_, i) => Number(((Number(p[i] || 0) / cnt) * 100).toFixed(1)));
    statsByCluster[cid] = { count: cnt, avgPlace: avg, winRate: win, top4Rate: top4, placementDist };
  }
  if (!globalGames) globalGames = fallbackSum || Object.values(clusterDetails).reduce((acc, c) => acc + Number(c?.overall?.count || 0), 0);

  const comps = Object.values(clusterDetails).map((c) => {
    const rawUnits = String(c.units_string || '')
      .split(',')
      .map((u) => u.trim())
      .filter(Boolean);
    const units = rawUnits.map(cleanMetaName);

    const threeStarSet = new Set(
      Array.isArray(c.stars) ? c.stars.map((s) => cleanMetaName(s).toLowerCase()) : []
    );

    const rawTraits = String(c.traits_string || '')
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean)
      .map(parseRawMetaTrait);

    const builds = Array.isArray(c.builds) ? c.builds : [];
    const buildByUnit = {};
    const carries = [];
    for (const b of builds) {
      if (!b || !b.unit) continue;
      const uName = cleanMetaName(b.unit);
      if (!carries.includes(uName)) carries.push(uName);
      if (!buildByUnit[uName]) {
        buildByUnit[uName] = Array.isArray(b.buildName)
          ? b.buildName.map(cleanMetaName)
          : [];
      }
    }

    const topItems = Array.isArray(c.top_itemNames)
      ? c.top_itemNames.slice(0, 8).map((it) => cleanMetaName(it.itemNames))
      : [];

    const board = units.slice(0, 10).map((uName, idx) => {
      const unitItems = (buildByUnit[uName] || []).map((it) => ({
        id: it,
        name: it,
        imageUrl: '',
      }));
      const isTank =
        unitItems.length === 0 ||
        /Gargoyle|Warmog|Sunfire|Bramble|Dragon|Ionic|Redemption|Protector|Spirit|Steadfast|Evenshroud/i.test(
          unitItems.map((i) => i.name).join(',')
        );
      const row = isTank ? (idx % 2 === 0 ? 0 : 1) : 3;
      const col = Math.min(6, idx % 7);
      return {
        championId: rawUnits[idx] || uName,
        name: uName,
        starLevel: threeStarSet.has(uName.toLowerCase()) ? 3 : 2,
        cost: 0,
        row,
        col,
        imageUrl: '',
        items: unitItems,
      };
    });

    const clusterId = String(c.Cluster || '');
    const stRow = statsByCluster[clusterId];
    const avgPlace = Number(stRow?.avgPlace || c?.overall?.avg || 0);
    const count = Number(stRow?.count || c?.overall?.count || 0);
    const winRate = stRow ? Number(stRow.winRate.toFixed(1)) : null;
    const top4Rate = stRow ? Number(stRow.top4Rate.toFixed(1)) : null;
    const pickRate = globalGames > 0 ? Number(((count / globalGames) * 8).toFixed(2)) : null;

    const clusterAugs = Array.isArray(compAugTiers[clusterId]?.augments)
      ? compAugTiers[clusterId].augments.slice(0, 6).map((a) => ({
          id: String(a.id || ''),
          name: cleanMetaName(a.id),
          tier: 'gold',
          rank: String(a.tier || 'A').toUpperCase(),
        }))
      : [];

    const carryBuilds = board
      .filter((u) => u.items.length > 0)
      .slice(0, 4)
      .map((u) => {
        const itemNames = u.items.map((it) => it.name);
        return {
          champion: u.name,
          role: translateRole('', itemNames),
          items: itemNames,
        };
      });

    const compName =
      String(c.name_string || '')
        .split(',')
        .map(cleanMetaName)
        .filter(Boolean)
        .join(' ') || units.slice(0, 2).join(' + ');

    const diffLabel =
      typeof c.difficulty === 'number'
        ? c.difficulty > 0.07 || String(c.levelling || '') === 'Fast 9'
          ? 'Khó'
          : c.difficulty < -0.05
            ? 'Dễ'
            : 'Trung bình'
        : translateDifficulty(String(c.difficulty || ''));

    return {
      id: `meta-${clusterId}`,
      source: 'MetaTFT',
      clusterId,
      metaClusterGroup,
      name: compName,
      patch: liveSet,
      tier: tierFromAvgPlace(avgPlace),
      playstyle: normalizeLevelling(c.levelling),
      levelPlan: c.levelling ? String(c.levelling).replace(/^lvl\s*/i, 'Cấp ') : '',
      difficulty: diffLabel,
      damageType: '',
      avgPlace: avgPlace ? Number(avgPlace.toFixed(2)) : null,
      top4Rate,
      winRate,
      pickRate,
      placementDist: stRow?.placementDist || undefined,
      style: `${units.length} tướng • ${normalizeLevelling(c.levelling)} • ${count.toLocaleString()} trận thống kê`,
      guide: `Tướng chính: ${units.join(', ')}. Trang bị ưu tiên: ${topItems.slice(0, 4).join(', ')}.`,
      conditions: '',
      champions: units,
      carries: carries.slice(0, 3),
      traits: rawTraits,
      items: topItems,
      itemPriorities: topItems.slice(0, 5),
      carryBuilds,
      board,
      augments: clusterAugs,
    };
  });

  comps.sort((a, b) => (a.avgPlace || 9) - (b.avgPlace || 9));

  const items = [];
  for (const r of itemsData?.results || []) {
    const places = Array.isArray(r.places) ? r.places : [];
    const total = places.reduce((s, n) => s + n, 0);
    if (total < 100) continue;
    const weighted = places.reduce((s, n, i) => s + n * (i + 1), 0);
    const avg = weighted / total;
    items.push({
      id: r.itemName,
      name: cleanMetaName(r.itemName),
      source: 'MetaTFT',
      rank: tierFromAvgPlace(avg),
      avgPlace: Number(avg.toFixed(2)),
      games: total,
    });
  }
  items.sort((a, b) => (a.avgPlace || 9) - (b.avgPlace || 9));

  const augments = [];
  const tierLists = augsData?.content?.content?.tierList || [];
  const rankLabels = ['S', 'A', 'B', 'C', 'D'];
  tierLists.forEach((group, idx) => {
    const rank = rankLabels[idx] || 'C';
    for (const entry of group?.content || []) {
      if (!entry?.id) continue;
      augments.push({
        id: entry.id,
        name: cleanMetaName(entry.id),
        source: 'MetaTFT',
        rank,
        augmentTier: 'all',
      });
    }
  });

  // Aggregate top 3-item builds per champion across all clusters
  const unitBuildMap = new Map();
  const cbResults = compBuildsData?.results || {};
  for (const clusterObj of Object.values(cbResults)) {
    const list = Array.isArray(clusterObj?.builds) ? clusterObj.builds : [];
    for (const b of list) {
      if (!b || !b.unit || !Array.isArray(b.buildName) || b.buildName.length !== 3) continue;
      const unitName = cleanMetaName(b.unit);
      const count = Number(b.count || 0);
      const avg = Number(b.avg || 0);
      if (!unitName || count <= 0 || avg <= 0) continue;

      const cleanItems = b.buildName.map(cleanMetaName);
      const comboKey = [...cleanItems].sort().join('|');
      if (!unitBuildMap.has(unitName)) unitBuildMap.set(unitName, new Map());
      const combos = unitBuildMap.get(unitName);
      const prev = combos.get(comboKey);
      if (prev) {
        const total = prev.count + count;
        prev.avg = (prev.avg * prev.count + avg * count) / total;
        prev.count = total;
      } else {
        combos.set(comboKey, { items: cleanItems, avg, count });
      }
    }
  }

  const unitTopBuilds = {};
  for (const [unitName, combos] of unitBuildMap.entries()) {
    const arr = Array.from(combos.values())
      .sort((a, b) => {
        const aOk = a.count >= 25 ? 0 : 1;
        const bOk = b.count >= 25 ? 0 : 1;
        if (aOk !== bOk) return aOk - bOk;
        return a.avg - b.avg;
      })
      .slice(0, 3)
      .map((x) => ({
        champion: unitName,
        items: x.items,
        avg: Number(x.avg.toFixed(2)),
        count: x.count,
      }));
    if (arr.length > 0) unitTopBuilds[unitName] = arr;
  }

  const augmentRefs = {};
  const mtEnByApi = {};
  for (const ea of Array.isArray(lookupEn?.augments) ? lookupEn.augments : []) {
    if (ea?.apiName) mtEnByApi[ea.apiName] = ea;
  }
  for (const va of Array.isArray(lookupVi?.augments) ? lookupVi.augments : []) {
    if (!va?.apiName || !va?.name) continue;
    const ea = mtEnByApi[va.apiName] || {};
    const iconName = String(va.icon || '').trim();
    const imageUrl = iconName
      ? `https://cdn.metatft.com/file/metatft/augments/${iconName.toLowerCase()}.png`
      : '';
    const rawDesc = String(va.desc || '');
    const cleanDesc = /<TFTCurveTable/i.test(rawDesc) ? '' : cleanTftDescription(rawDesc);
    const ref = {
      apiName: va.apiName,
      name: va.name,
      enName: ea.name || va.name,
      imageUrl,
      desc: cleanDesc,
      tier: '',
    };
    augmentRefs[va.apiName] = ref;
    augmentRefs[normalizeLookupKey(va.apiName)] = ref;
    augmentRefs[normalizeLookupKey(va.name)] = ref;
    if (ea.name) augmentRefs[normalizeLookupKey(ea.name)] = ref;
  }

  const plannerCodes = {};
  const unitsForCode = Array.isArray(lookupVi?.units) && lookupVi.units.length > 0
    ? lookupVi.units
    : Array.isArray(lookupEn?.units) ? lookupEn.units : [];
  for (const u of unitsForCode) {
    const api = String(u?.apiName || '').trim();
    const hex = String(u?.code || '').trim().toLowerCase();
    if (!api || !/^[0-9a-f]{3}$/.test(hex)) continue;
    if (/(_Accordian|_Banjo|_Drum|_RiftHerald|_Trumpet|_Bongos|_Maracas|_Panflute|_Rainstick|_Steeldrum|_Ukelele|_Ghoul|_Maiden|_Fan|_Idol|TrainingDummy|DA_Golem)/i.test(api)) {
      continue;
    }
    const cleanKey = normalizeLookupKey(cleanMetaName(api));
    const isAkaliTd = /akali.*truedamage/i.test(api);
    plannerCodes[api] = hex;
    plannerCodes[normalizeLookupKey(api)] = hex;
    if (cleanKey) plannerCodes[cleanKey] = hex;
    if (u.name) {
      const nk = normalizeLookupKey(u.name);
      if (nk && (!isAkaliTd || !plannerCodes[nk])) plannerCodes[nk] = hex;
    }
    if (u.en_name) {
      const ek = normalizeLookupKey(u.en_name);
      if (ek && (!isAkaliTd || !plannerCodes[ek])) plannerCodes[ek] = hex;
    }
  }
  if (plannerCodes.akalikda) plannerCodes.akali = plannerCodes.akalikda;

  return {
    source: 'MetaTFT',
    ok: true,
    fetchedAt: new Date().toISOString(),
    patch: liveSet,
    comps,
    augments,
    items: items.slice(0, 120),
    unitTopBuilds,
    refs: {
      augments: augmentRefs,
      plannerCodes,
    },
  };
}

async function lookupProfileByRiotId(region, gameName, tagLine) {
  const safeRegion = encodeURIComponent(String(region || 'VN2').toUpperCase());
  const safeName = encodeURIComponent(String(gameName || '').trim());
  const safeTag = encodeURIComponent(String(tagLine || '').trim());
  if (!safeName || !safeTag) {
    throw new Error('Missing gameName or tagLine');
  }
  const url = `${API_BASE}/public/profile/lookup_by_riotid/${safeRegion}/${safeName}/${safeTag}`;
  const res = await fetch(url, {
    headers: { 'User-Agent': 'BrickComp/1.0' },
    signal: AbortSignal.timeout(12000),
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`MetaTFT profile HTTP ${res.status}: ${text.slice(0, 140)}`);
  }
  const profile = JSON.parse(text);
  const puuid = String(profile?.summoner?.puuid || '');
  const matches = Array.isArray(profile?.matches) ? profile.matches : [];
  const targets = matches.slice(0, 15).filter((m) => m && m.match_data_url);
  const pool = 5;
  let cursor = 0;
  await Promise.all(
    Array.from({ length: Math.min(pool, targets.length) }, async () => {
      while (cursor < targets.length) {
        const m = targets[cursor++];
        try {
          const mr = await fetch(m.match_data_url, {
            headers: { 'User-Agent': 'BrickComp/1.0' },
            signal: AbortSignal.timeout(4000),
          });
          if (!mr.ok) continue;
          const md = await mr.json();
          const parts = Array.isArray(md?.info?.participants)
            ? md.info.participants
            : Array.isArray(md?.participants)
              ? md.participants
              : [];
          const me =
            (puuid && parts.find((p) => p && p.puuid === puuid)) ||
            parts.find(
              (p) =>
                p &&
                Number(p.placement) === Number(m.placement) &&
                Number(p.level) === Number(m.summary?.level)
            );
          if (me && m.summary && typeof m.summary === 'object') {
            if (me.gold_left != null) m.summary.gold_left = Number(me.gold_left);
            if (me.players_eliminated != null) {
              m.summary.players_eliminated = Number(me.players_eliminated);
            }
            if (me.total_damage_to_players != null) {
              m.summary.total_damage_to_players = Number(me.total_damage_to_players);
            }
            if (Array.isArray(me.augments) && me.augments.length > 0 && (!Array.isArray(m.summary.augments) || m.summary.augments.length === 0)) {
              m.summary.augments = me.augments;
            }
          }
        } catch {
          // Ignore individual match detail fetch failure
        }
      }
    })
  );
  return profile;
}

async function fetchMetaTftCompDetails(cluster, clusterGroup = '') {
  const safeCluster = String(cluster || '').trim();
  if (!safeCluster) throw new Error('Missing cluster id');
  const cacheKey = `${safeCluster}:${clusterGroup || ''}`;
  if (compDetailsCache.has(cacheKey)) {
    return compDetailsCache.get(cacheKey);
  }

  let url = `${HC_BASE}/tft-comps-api/comp_details?comp=${encodeURIComponent(safeCluster)}`;
  if (clusterGroup) {
    url += `&cluster_id=${encodeURIComponent(String(clusterGroup))}`;
  }
  const data = await fetchJson(url);
  const r = data?.results || {};

  const parseUnitRef = (rawId) => ({
    id: String(rawId || ''),
    name: cleanMetaName(rawId),
  });

  const earlyOptions = [];
  const rawEarly = r.early_options && typeof r.early_options === 'object' ? r.early_options : {};
  for (const lvlKey of ['4', '5', '6', '7']) {
    const arr = Array.isArray(rawEarly[lvlKey]) ? rawEarly[lvlKey] : [];
    const sorted = [...arr].sort((a, b) => Number(b.win || 0) - Number(a.win || 0) || Number(b.count || 0) - Number(a.count || 0));
    if (sorted[0]) {
      const row = sorted[0];
      earlyOptions.push({
        level: Number(row.level || lvlKey),
        units: String(row.unit_list || '')
          .split('&')
          .map((s) => s.trim())
          .filter(Boolean)
          .map(parseUnitRef),
        count: Number(row.count || 0),
        avg: Number(Number(row.avg || 0).toFixed(2)),
        winRate: Number((Number(row.win || 0) * 100).toFixed(1)),
      });
    }
  }

  const overallCount = Number(r.overall?.count || r.placements?.count || 0);
  const overallAvg = Number(Number(r.overall?.avg || r.placements?.avg || 0).toFixed(2));

  const levelOptions = {};
  const levelShares = {};
  const rawOpts = r.options && typeof r.options === 'object' ? r.options : {};
  const finalLevels = Array.isArray(r.final_levels) ? r.final_levels : [];
  let totalFinal = finalLevels.reduce((acc, lv) => acc + Number(lv?.count || 0), 0);
  const finalShareByLvl = {};
  if (totalFinal > 0) {
    for (const lv of finalLevels) {
      finalShareByLvl[String(lv.level)] = Number(((Number(lv.count || 0) / totalFinal) * 100).toFixed(1));
    }
  }
  let totalOptGames = 0;
  const countByLvl = {};
  for (const lvlKey of ['7', '8', '9', '10']) {
    const arr = Array.isArray(rawOpts[lvlKey]) ? rawOpts[lvlKey] : [];
    const sum = arr.reduce((acc, o) => acc + Number(o.count || 0), 0);
    countByLvl[lvlKey] = sum;
    totalOptGames += sum;
  }
  for (const lvlKey of ['7', '8', '9', '10']) {
    levelShares[lvlKey] =
      finalShareByLvl[lvlKey] != null
        ? finalShareByLvl[lvlKey]
        : totalOptGames > 0
          ? Number(((countByLvl[lvlKey] / totalOptGames) * 100).toFixed(1))
          : 0;
    const arr = Array.isArray(rawOpts[lvlKey]) ? rawOpts[lvlKey] : [];
    levelOptions[lvlKey] = arr.slice(0, 20).map((o) => ({
      units: String(o.units_list || '')
        .split('&')
        .map((s) => s.trim())
        .filter(Boolean)
        .map(parseUnitRef),
      traits: String(o.traits_list || '')
        .split('&')
        .map((s) => s.trim())
        .filter(Boolean)
        .map(parseRawMetaTrait),
      count: Number(o.count || 0),
      avg: Number(Number(o.avg || 0).toFixed(2)),
      playRate: countByLvl[lvlKey] > 0 ? Number(((Number(o.count || 0) / countByLvl[lvlKey]) * 100).toFixed(1)) : 0,
    }));
  }

  const levels = Array.isArray(r.levels)
    ? r.levels
        .map((lv) => ({
          level: Number(lv.level || 0),
          stage: String(lv.stage || ''),
          round: String(lv.round || ''),
          count: Number(lv.count || 0),
        }))
        .filter((lv) => lv.level >= 4 && lv.level <= 10)
    : [];

  const rerolls = {};
  if (r.rerolls && typeof r.rerolls === 'object') {
    for (const [k, v] of Object.entries(r.rerolls)) {
      const m = Number(v?.matches || 0);
      const rr = Number(v?.rerolls || 0);
      if (m > 0 && rr >= 0) {
        rerolls[k] = Number((rr / m).toFixed(1));
      }
    }
  }

  const positioning = [];
  const posUnits = r.positioning?.units || {};
  const occupied = new Set();
  const unitEntries = Object.entries(posUnits).sort((a, b) => {
    const ca = Number(a[1]?.positions?.[0]?.count || 0);
    const cb = Number(b[1]?.positions?.[0]?.count || 0);
    return cb - ca;
  });
  for (const [unitId, info] of unitEntries) {
    const positions = Array.isArray(info?.positions) ? info.positions : [];
    let chosen = null;
    for (const p of positions) {
      const num = parseInt(String(p.cell || '').replace('cell_', ''), 10);
      if (!Number.isFinite(num) || num < 1 || num > 28) continue;
      const row = 3 - Math.floor((num - 1) / 7);
      const col = (num - 1) % 7;
      if (!occupied.has(`${row}-${col}`)) {
        chosen = { unit: cleanMetaName(unitId), row, col, count: Number(p.count || 0) };
        occupied.add(`${row}-${col}`);
        break;
      }
    }
    if (chosen) positioning.push(chosen);
  }

  const firstCarousel = Array.isArray(r.first_carousel)
    ? r.first_carousel.slice(0, 8).map((c) => ({
        name: cleanMetaName(c.item || c.name || c),
        imageUrl: '',
      }))
    : [];

  const unitStats = (Array.isArray(r.unit_stats) ? r.unit_stats : [])
    .slice()
    .sort((a, b) => Number(b.pcnt || 0) - Number(a.pcnt || 0))
    .slice(0, 18)
    .map((u) => ({
      id: String(u.unit || ''),
      name: cleanMetaName(u.unit),
      count: Number(u.count || 0),
      avg: Number(Number(u.avg || 0).toFixed(2)),
      pcnt: Number((Number(u.pcnt || 0) * 100).toFixed(1)),
      tiers: (Array.isArray(u.tiers) ? u.tiers : [])
        .map((t) => ({
          tier: Number(t.tier || 1),
          avg: Number(Number(t.avg || 0).toFixed(2)),
          count: Number(t.count || 0),
          pcnt: Number((Number(t.pcnt || 0) * 100).toFixed(1)),
        }))
        .sort((a, b) => b.tier - a.tier),
      numItems: (Array.isArray(u.num_items) ? u.num_items : [])
        .map((ni) => ({
          numItems: Number(ni.num_items || 0),
          avg: Number(Number(ni.avg || 0).toFixed(2)),
          count: Number(ni.count || 0),
          pcnt: Number((Number(ni.pcnt || 0) * 100).toFixed(1)),
        }))
        .sort((a, b) => b.numItems - a.numItems),
    }));

  const itemStats = (Array.isArray(r.itemNames) ? r.itemNames : [])
    .slice()
    .sort((a, b) => Number(b.pcnt || 0) - Number(a.pcnt || 0))
    .slice(0, 30)
    .map((it) => ({
      id: String(it.itemNames || ''),
      name: cleanMetaName(it.itemNames),
      count: Number(it.count || 0),
      avg: Number(Number(it.avg || 0).toFixed(2)),
      pcnt: Number((Number(it.pcnt || 0) * 100).toFixed(1)),
      units: (Array.isArray(it.units) ? it.units : []).slice(0, 8).map((u) => ({
        id: String(u.units || ''),
        name: cleanMetaName(u.units),
        count: Number(u.count || 0),
        avg: Number(Number(u.avg || 0).toFixed(2)),
        placeChange: Number(Number(u.place_change || 0).toFixed(2)),
        unitPick: Number((Number(u.unit_pick || 0) * 100).toFixed(1)),
        itemPick: Number((Number(u.item_pick || 0) * 100).toFixed(1)),
      })),
    }));

  const builds = (Array.isArray(r.builds) ? r.builds : [])
    .slice()
    .sort((a, b) => Number(b.count || 0) - Number(a.count || 0))
    .slice(0, 25)
    .map((b) => ({
      unitId: String(b.unit || ''),
      unitName: cleanMetaName(b.unit),
      items: (Array.isArray(b.buildName) ? b.buildName : []).map((itId) => ({
        id: String(itId || ''),
        name: cleanMetaName(itId),
        imageUrl: '',
      })),
      count: Number(b.count || 0),
      avg: Number(Number(b.avg || 0).toFixed(2)),
      placeChange: Number(Number(b.place_change || 0).toFixed(2)),
      playRate: overallCount > 0 ? Number(((Number(b.count || 0) / overallCount) * 100).toFixed(1)) : 0,
    }));

  const traitStats = (Array.isArray(r.traits) ? r.traits : [])
    .slice()
    .sort((a, b) => Number(b.count || 0) - Number(a.count || 0))
    .slice(0, 18)
    .map((t) => {
      const cnt = Number(t.count || 0);
      const psum = Number(t.place_sum || 0);
      return {
        id: String(t.trait || ''),
        name: cleanMetaName(t.trait),
        count: cnt,
        avg: cnt > 0 ? Number((psum / cnt).toFixed(2)) : 0,
        pcnt: overallCount > 0 ? Number(((cnt / overallCount) * 100).toFixed(1)) : 0,
        levels: (Array.isArray(t.levels) ? t.levels : [])
          .map((lv) => {
            const lcnt = Number(lv.count || 0);
            return {
              level: Number(lv.level || 1),
              count: lcnt,
              avg: Number(Number(lv.avg || 0).toFixed(2)),
              pcnt: overallCount > 0 ? Number(((lcnt / overallCount) * 100).toFixed(1)) : 0,
            };
          })
          .sort((a, b) => a.level - b.level),
      };
    });

  const playerEntries = r.players && typeof r.players === 'object' ? Object.entries(r.players) : [];
  const totalPlayerObs = playerEntries.reduce((s, [, c]) => s + Number(c || 0), 0);
  const playerCounts = playerEntries
    .map(([k, c]) => ({
      players: Math.round(Number(k) || 0),
      count: Number(c || 0),
      pcnt: totalPlayerObs > 0 ? Number(((Number(c || 0) / totalPlayerObs) * 100).toFixed(1)) : 0,
    }))
    .filter((x) => x.players >= 0 && x.players <= 4)
    .sort((a, b) => a.players - b.players);

  const trends = (Array.isArray(r.trends) ? r.trends : []).map((tr) => ({
    day: String(tr.day || '').slice(0, 10),
    count: Number(tr.count || 0),
    avg: Number(Number(tr.avg || 0).toFixed(2)),
    pick: Number((Number(tr.pick || 0) * 8).toFixed(2)),
  }));

  const ranks = (Array.isArray(r.ranks) ? r.ranks : [])
    .filter((rk) => rk && String(rk.rank || '') !== 'RANKUNKNOWN' && Number(rk.rank_sort ?? -1) >= 0)
    .sort((a, b) => Number(a.rank_sort || 0) - Number(b.rank_sort || 0))
    .map((rk) => ({
      rank: String(rk.rank || ''),
      count: Number(rk.count || 0),
      avg: Number(Number(rk.avg || 0).toFixed(2)),
      pick: Number((Number(rk.pick || 0) * 8).toFixed(2)),
    }));

  let proGuide = null;
  const pcRoot = r.proComps?.content;
  if (pcRoot && typeof pcRoot === 'object') {
    const notesStr = String(pcRoot.content?.notes || '');
    const notes = notesStr
      .split(/\r?\n/)
      .map((s) => s.replace(/^\s*-\s*/, '').trim())
      .filter(Boolean);
    const variations = Array.isArray(pcRoot.content?.variations) ? pcRoot.content.variations : [];
    const augVar = variations.find((v) => v?.type === 'tierlist' && Array.isArray(v.tiers));
    const augmentTiers = augVar
      ? augVar.tiers.map((t) => ({
          tier: String(t.label || 'S').toUpperCase(),
          augments: (Array.isArray(t.content) ? t.content : [])
            .map((a) => ({
              id: String(a.apiName || ''),
              name: cleanMetaName(a.apiName || ''),
            }))
            .filter((a) => a.id),
        }))
      : [];
    proGuide = {
      title: String(pcRoot.metadata?.title || ''),
      author: String(pcRoot.author?.riotid || ''),
      notes,
      augmentTiers,
    };
  }

  const rawCounters = Array.isArray(r.counters) ? r.counters : [];
  const toCounterRow = (x) => ({
    clusterId: String(x.against || ''),
    compName: '',
    units: [],
    similarity: Math.round(Number(x.similarity || 0) * 100),
    placeChange: Number(Number(x.place_change || 0).toFixed(2)),
  });
  const counters = {
    favorable: rawCounters
      .filter((x) => Number(x.place_change || 0) < 0)
      .sort((a, b) => Number(a.place_change) - Number(b.place_change))
      .slice(0, 10)
      .map(toCounterRow),
    unfavorable: rawCounters
      .filter((x) => Number(x.place_change || 0) > 0)
      .sort((a, b) => Number(b.place_change) - Number(a.place_change))
      .slice(0, 10)
      .map(toCounterRow),
  };

  const result = {
    cluster: safeCluster,
    overallCount,
    overallAvg,
    earlyOptions,
    levelOptions,
    levelShares,
    levels,
    rerolls,
    positioning,
    augments: [],
    firstCarousel,
    unitStats,
    itemStats,
    builds,
    traitStats,
    playerCounts,
    trends,
    ranks,
    proGuide,
    counters,
  };
  compDetailsCache.set(cacheKey, result);
  return result;
}

module.exports = { fetchMetaTft, fetchMetaTftCompDetails, lookupProfileByRiotId };
