// electron/services/sources/coachingTft.cjs
'use strict';

const { normalizeLookupKey } = require('../viTranslator.cjs');

const BASE = 'https://api.coachingtft.vn';

function toStr(v) {
  if (v == null) return '';
  if (typeof v === 'string') return v;
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  if (Array.isArray(v)) return v.map(toStr).filter(Boolean).join(', ');
  if (typeof v === 'object') {
    return toStr(v.name || v.label || v.title || v.text || v.id || '');
  }
  return '';
}

function absImageUrl(url) {
  const s = toStr(url);
  if (!s) return '';
  if (s.startsWith('http://') || s.startsWith('https://')) return s;
  if (s.startsWith('/')) return `https://coachingtft.vn${s}`;
  return s;
}

function normalizeBoard(rawBoard, champRefs) {
  const units = [];
  if (!Array.isArray(rawBoard)) return units;
  rawBoard.forEach((row, rowIdx) => {
    if (!Array.isArray(row)) return;
    row.forEach((cell, colIdx) => {
      if (!cell || typeof cell !== 'object') return;
      const cid = toStr(cell.championId || cell.name);
      const cname = toStr(cell.name || cell.championId);
      const ref =
        champRefs[cid] ||
        champRefs[normalizeLookupKey(cid)] ||
        champRefs[normalizeLookupKey(cname)] ||
        null;
      units.push({
        championId: cid,
        name: cname,
        starLevel: Number(cell.starLevel || 2),
        cost: Number(cell.cost || ref?.cost || 0),
        row: rowIdx,
        col: colIdx,
        imageUrl: absImageUrl(cell.imageUrl) || ref?.imageUrl || '',
        items: Array.isArray(cell.items)
          ? cell.items.map((it) => ({
              id: toStr(it?.itemId || it?.name || it),
              name: toStr(it?.name || it?.itemId || it),
              imageUrl: absImageUrl(it?.imageUrl),
            }))
          : [],
      });
    });
  });
  return units;
}

function normalizeCarryBuilds(rawPriorities) {
  const carryBuilds = [];
  const flatItems = [];
  const seen = new Set();

  if (!Array.isArray(rawPriorities)) return { carryBuilds, flatItems };

  for (const entry of rawPriorities) {
    if (typeof entry === 'string') {
      if (entry && !seen.has(entry)) {
        seen.add(entry);
        flatItems.push(entry);
      }
      continue;
    }
    if (entry && typeof entry === 'object') {
      const champion = toStr(entry.champion || entry.name || '').replace(/^TFT\d+_/i, '');
      const role = toStr(entry.role || '');
      const items = Array.isArray(entry.items)
        ? entry.items.flatMap((x) => toStr(x).split('|').map((s) => s.trim())).filter(Boolean)
        : [];
      if (champion || items.length > 0) {
        carryBuilds.push({ champion: champion || 'Carry', role, items });
      }
      for (const it of items) {
        if (!seen.has(it)) {
          seen.add(it);
          flatItems.push(it);
        }
      }
    }
  }
  return { carryBuilds, flatItems };
}

function normalizePlaystyle(comp) {
  const cat = toStr(comp.mainCategory).toLowerCase();
  const lp = toStr(comp.levelPlan).trim();
  if (cat.includes('reroll')) return lp ? `Reroll (${lp})` : 'Reroll';
  if (cat.includes('fast')) return lp ? `Fast (${lp})` : 'Fast 8/9';
  return lp || toStr(comp.mainCategory) || 'Chuẩn';
}

async function fetchJson(pathUrl) {
  const res = await fetch(`${BASE}${pathUrl}`, {
    headers: { 'User-Agent': 'BrickComp/1.0' },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`CoachingTFT ${pathUrl} HTTP ${res.status}`);
  return res.json();
}

async function fetchCoachingTft() {
  const [compsRaw, augsRaw, itemsRaw, champsRaw] = await Promise.all([
    fetchJson('/api/public/tft/comps?set=19'),
    fetchJson('/api/public/tft/augment-tier-list?set=19').catch(() => null),
    fetchJson('/api/public/tft/item-tier-list?set=19').catch(() => null),
    fetchJson('/api/public/tft/champions?set=19').catch(() => []),
  ]);

  const champRefs = {};
  for (const ch of Array.isArray(champsRaw) ? champsRaw : []) {
    const img = absImageUrl(ch.imageUrl);
    if (!img) continue;
    const entry = {
      name: toStr(ch.name).replace(/^TFT\d+_/i, ''),
      imageUrl: img,
      cost: Number(ch.cost || 0),
    };
    if (ch.name) champRefs[ch.name] = entry;
    champRefs[normalizeLookupKey(ch.name)] = entry;
  }

  const compsList = Array.isArray(compsRaw) ? compsRaw : [];
  const comps = compsList.map((c) => {
    const board = normalizeBoard(c.board, champRefs);
    const { carryBuilds, flatItems } = normalizeCarryBuilds(c.itemPriorities);
    const carries = carryBuilds.length > 0
      ? carryBuilds.map((b) => b.champion).slice(0, 3)
      : board.filter((u) => u.items.length > 0).slice(0, 3).map((u) => u.name);

    const items = Array.isArray(c.items) ? c.items.map(toStr).filter(Boolean) : [];
    const itemPriorities = flatItems.length > 0 ? flatItems : items.slice(0, 6);

    return {
      id: `ct-${toStr(c.id)}`,
      source: 'CoachingTFT',
      name: toStr(c.name) || 'Unnamed Comp',
      patch: toStr(c.patch),
      tier: (toStr(c.tier) || 'B').toUpperCase(),
      playstyle: normalizePlaystyle(c),
      levelPlan: toStr(c.levelPlan),
      difficulty: toStr(c.difficulty),
      damageType: toStr(c.damageType),
      avgPlace: Number(c.rankAvg || 0) || null,
      top4Rate: Number(c.top4Rate || 0) || null,
      winRate: Number(c.winRate || 0) || null,
      pickRate: Number(c.pickRate || 0) || null,
      style: toStr(c.style),
      guide: toStr(c.guide),
      conditions: toStr(c.conditions),
      champions: Array.isArray(c.champions) ? c.champions.map(toStr).filter(Boolean) : [],
      carries,
      traits: Array.isArray(c.traits) ? c.traits.map(toStr).filter(Boolean) : [],
      items,
      itemPriorities,
      carryBuilds,
      board,
      augments: Array.isArray(c.augments)
        ? c.augments.map((a) => ({
            id: toStr(a?.id || a?.name),
            name: toStr(a?.name || a?.id),
            tier: toStr(a?.tier) || 'gold',
            rank: (toStr(a?.rank) || 'A').toUpperCase(),
            round: toStr(a?.round),
            imageUrl: absImageUrl(a?.imageUrl),
          }))
        : [],
    };
  });

  const augments = [];
  if (augsRaw) {
    const seen = new Set();
    const s19 = augsRaw.set19 && typeof augsRaw.set19 === 'object' ? augsRaw.set19 : {};
    const s19Buckets = [
      { list: s19.silverTiers, augTier: 'silver' },
      { list: s19.goldTiers, augTier: 'gold' },
      { list: s19.prismaticTiers, augTier: 'prismatic' },
    ];
    const hasS19Augs = s19Buckets.some((b) => Array.isArray(b.list) && b.list.length > 0);
    const buckets = hasS19Augs
      ? s19Buckets
      : [
          { list: augsRaw.silverTiers, augTier: 'silver' },
          { list: augsRaw.goldTiers, augTier: 'gold' },
          { list: augsRaw.prismaticTiers, augTier: 'prismatic' },
          { list: augsRaw.tiers, augTier: 'all' },
        ];
    for (const b of buckets) {
      const list = Array.isArray(b.list) ? b.list : [];
      for (const tierGroup of list) {
        const rank = (toStr(tierGroup?.tier || tierGroup?.label) || 'B').toUpperCase();
        for (const name of tierGroup?.augments || []) {
          const cleanName = toStr(name);
          if (!cleanName) continue;
          const k = `${b.augTier}:${cleanName}`;
          if (seen.has(k)) continue;
          seen.add(k);
          augments.push({
            id: `ct-aug-${cleanName}`,
            name: cleanName,
            source: 'CoachingTFT',
            rank,
            augmentTier: b.augTier,
          });
        }
      }
    }
  }

  const items = [];
  const itemGroups =
    Array.isArray(itemsRaw?.set19Tiers) && itemsRaw.set19Tiers.length > 0
      ? itemsRaw.set19Tiers
      : Array.isArray(itemsRaw?.set19?.tiers) && itemsRaw.set19.tiers.length > 0
      ? itemsRaw.set19.tiers
      : Array.isArray(itemsRaw?.tiers)
      ? itemsRaw.tiers
      : [];
  for (const group of itemGroups) {
    const rank = (toStr(group?.tier || group?.label) || 'B').toUpperCase();
    for (const it of group?.items || []) {
      const id = toStr(it);
      if (!id) continue;
      items.push({
        id,
        name: id.replace(/^TFT_Item_/i, '').replace(/([A-Z])/g, ' $1').trim(),
        source: 'CoachingTFT',
        rank,
      });
    }
  }

  return {
    source: 'CoachingTFT',
    ok: true,
    fetchedAt: new Date().toISOString(),
    comps,
    augments,
    items,
    refs: {
      champions: champRefs,
    },
  };
}

module.exports = { fetchCoachingTft };
