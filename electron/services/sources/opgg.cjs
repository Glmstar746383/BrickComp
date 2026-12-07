// electron/services/sources/opgg.cjs
'use strict';

const { normalizeLookupKey } = require('../viTranslator.cjs');

const URL = 'https://op.gg/vi/tft/meta-trends/comps';

function extractBalancedValue(str, startIndex) {
  const open = str[startIndex];
  const close = open === '{' ? '}' : ']';
  let depth = 0;
  let inStr = false;
  for (let i = startIndex; i < str.length; i++) {
    const ch = str[i];
    if (ch === '"' && str[i - 1] !== '\\') {
      inStr = !inStr;
      continue;
    }
    if (inStr) continue;
    if (ch === open) depth++;
    else if (ch === close) {
      depth--;
      if (depth === 0) {
        return JSON.parse(str.slice(startIndex, i + 1));
      }
    }
  }
  throw new Error(`Unbalanced JSON starting at ${startIndex}`);
}

function extractOpggPayload(html) {
  const pushes = [...html.matchAll(/self\.__next_f\.push\(\[1,"([\s\S]*?)"\]\)/g)];
  if (!pushes.length) throw new Error('OP.GG RSC payload not found');

  let decoded = '';
  for (const m of pushes) {
    try {
      decoded += JSON.parse(`"${m[1]}"`);
    } catch {
      // Skip malformed chunk
    }
  }

  const marker = '"comps":[{"id":"';
  const compKey = decoded.indexOf(marker);
  if (compKey === -1) throw new Error('OP.GG comps array not found in RSC payload');

  // Walk backwards to enclosing object `{`
  let depth = 0;
  let inStr = false;
  let objStart = -1;
  for (let i = compKey - 1; i >= 0; i--) {
    const ch = decoded[i];
    if (ch === '"' && decoded[i - 1] !== '\\') {
      inStr = !inStr;
      continue;
    }
    if (inStr) continue;
    if (ch === '}' || ch === ']') depth++;
    else if (ch === '{' || ch === '[') {
      if (depth === 0) {
        objStart = i;
        break;
      }
      depth--;
    }
  }
  if (objStart === -1) throw new Error('OP.GG container object not found');

  const container = extractBalancedValue(decoded, objStart);

  // Extract the companion items array in RSC payload
  let itemsList = [];
  const itemsIdx = decoded.indexOf('"items":[{"key":"');
  if (itemsIdx !== -1) {
    try {
      itemsList = extractBalancedValue(decoded, itemsIdx + '"items":'.length);
    } catch {
      itemsList = [];
    }
  }

  // Extract the companion detailed champions & traits arrays in RSC payload
  let detailedChampions = [];
  let cPos = 0;
  while ((cPos = decoded.indexOf('"champions":[{', cPos)) !== -1) {
    try {
      const arr = extractBalancedValue(decoded, cPos + '"champions":'.length);
      if (Array.isArray(arr) && arr.length > detailedChampions.length && arr[0]?.ability) {
        detailedChampions = arr;
      }
    } catch {
      // Skip partial array
    }
    cPos += 14;
  }

  let detailedTraits = [];
  let tPos = 0;
  while ((tPos = decoded.indexOf('"traits":[{', tPos)) !== -1) {
    try {
      const arr = extractBalancedValue(decoded, tPos + '"traits":'.length);
      if (Array.isArray(arr) && arr.length >= 20 && arr[0]?.key && (arr[0]?.description || arr[0]?.levels)) {
        detailedTraits = arr;
      }
    } catch {
      // Skip partial array
    }
    tPos += 11;
  }

  return { container, itemsList, detailedChampions, detailedTraits };
}

function mapDifficulty(diff) {
  const n = Number(diff || 0);
  if (n === 1) return 'Dễ';
  if (n === 2) return 'Trung bình';
  if (n >= 3) return 'Khó';
  return '';
}

function mapTier(t) {
  const up = String(t || 'B').toUpperCase();
  if (up === 'OP') return 'S';
  return ['S', 'A', 'B', 'C', 'D'].includes(up) ? up : 'B';
}

async function fetchOpgg() {
  const res = await fetch(URL, {
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      'Accept-Language': 'vi-VN,vi;q=0.9,en;q=0.8',
      Accept: 'text/html,application/xhtml+xml',
    },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`OP.GG HTTP ${res.status}`);
  const html = await res.text();
  const { container, itemsList, detailedChampions, detailedTraits } = extractOpggPayload(html);

  const champCatalog = Array.isArray(container.champions) ? container.champions : [];
  const traitCatalog = Array.isArray(container.traits) ? container.traits : [];
  const rawComps = Array.isArray(container.comps) ? container.comps : [];
  const patch = container.generation?.patch || container.metadata?.currentPatch || '19.1';

  const champRefs = {};
  for (const c of champCatalog) {
    if (!c?.key) continue;
    const entry = {
      name: c.name || c.key,
      imageUrl: c.imageUrl || '',
      cost: Number(c.cost || 0),
    };
    champRefs[c.key] = entry;
    champRefs[normalizeLookupKey(c.key)] = entry;
  }

  const itemRefs = {};
  for (const it of itemsList) {
    if (!it?.key) continue;
    const entry = {
      name: it.name || it.key,
      imageUrl: it.imageUrl || '',
      desc: String(it.description || '').replace(/<[^>]+>/g, ''),
    };
    itemRefs[it.key] = entry;
    itemRefs[normalizeLookupKey(it.key)] = entry;
  }

  const traitRefs = {};
  for (const t of traitCatalog) {
    if (!t?.key || !t?.name) continue;
    traitRefs[normalizeLookupKey(t.key)] = t.name;
  }

  const comps = rawComps.map((c, idx) => {
    const rawUnits = Array.isArray(c.units) ? c.units : [];
    const champions = [];
    const allItems = new Set();
    const carries = [];
    const carryBuilds = [];
    const occupied = new Set();

    let frontIdx = 0;
    let backIdx = 0;

    const board = rawUnits.map((u) => {
      const ref = champCatalog[u.champion] || {};
      const uName = ref.name || ref.key || `Unit ${u.champion}`;
      champions.push(uName);

      const unitItems = (u.items || []).map((itIdx) => {
        const iRef = typeof itIdx === 'number' ? itemsList[itIdx] : itIdx;
        const iName = iRef?.name || iRef?.key || String(itIdx);
        allItems.add(iName);
        return {
          id: iRef?.key || iName,
          name: iName,
          imageUrl: iRef?.imageUrl || '',
        };
      });

      if (u.role === 'carry' || unitItems.length > 0) {
        if (!carries.includes(uName)) carries.push(uName);
      }
      if (unitItems.length > 0 && carryBuilds.length < 4) {
        carryBuilds.push({
          champion: uName,
          championImageUrl: ref.imageUrl || '',
          championCost: Number(ref.cost || 0),
          role: u.role === 'tank' ? 'Chống chịu' : 'Chủ lực',
          items: unitItems.map((x) => x.name),
          itemIcons: unitItems.map((x) => ({ name: x.name, imageUrl: x.imageUrl })),
        });
      }

      let row = 0;
      let col = 0;
      if (u.cell && Number.isFinite(Number(u.cell.row)) && Number.isFinite(Number(u.cell.col))) {
        row = Number(u.cell.row);
        col = Number(u.cell.col);
      } else if (u.role === 'tank') {
        row = Math.floor(frontIdx / 7) % 2;
        col = frontIdx % 7;
        frontIdx++;
      } else {
        row = 3 - (Math.floor(backIdx / 7) % 2);
        col = backIdx % 7;
        backIdx++;
      }
      while (occupied.has(`${row}-${col}`)) {
        col = (col + 1) % 7;
        if (col === 0) row = (row + 1) % 4;
      }
      occupied.add(`${row}-${col}`);

      return {
        championId: ref.key || uName,
        name: uName,
        starLevel: Number(u.star || u.observedStar || 2),
        cost: Number(ref.cost || 0),
        row,
        col,
        imageUrl: ref.imageUrl || '',
        items: unitItems,
      };
    });

    const traits = (c.traits || [])
      .map((tr) => {
        const tRef = traitCatalog[tr.trait] || {};
        return tRef.name ? `${tRef.name} ${tr.count}` : '';
      })
      .filter(Boolean);

    const augments = (c.requirementBadges || [])
      .filter((b) => b?.type === 'augment')
      .map((b) => ({
        id: b.key || b.name,
        name: b.name || b.key,
        tier: 'gold',
        rank: 'S',
        imageUrl: b.imageUrl || '',
      }));

    const conditions = (c.requirementBadges || [])
      .map((b) => b?.description || '')
      .filter(Boolean)
      .join(' ');

    const playstyle = c.isReroll
      ? `Reroll (Cấp ${c.strategyLevel || 6})`
      : `Fast ${c.level || 8}`;

    const st = c.stats || {};
    const avgPlace = Number(st.avgPlacement || 0) || null;
    const top4Rate = st.top4Rate ? Number((st.top4Rate * 100).toFixed(1)) : null;
    const winRate = st.winRate ? Number((st.winRate * 100).toFixed(1)) : null;
    const pickRate = st.pickRate ? Number((st.pickRate * 100).toFixed(2)) : null;

    return {
      id: `opgg-${c.id || idx}`,
      source: 'OP.GG',
      name: c.name || `OP.GG Comp #${idx + 1}`,
      patch: String(patch),
      tier: mapTier(st.tier),
      playstyle,
      levelPlan: `Cấp ${c.strategyLevel || c.level || 8}`,
      difficulty: mapDifficulty(c.difficulty),
      damageType: '',
      avgPlace: avgPlace ? Number(avgPlace.toFixed(2)) : null,
      top4Rate,
      winRate,
      pickRate,
      style: `${playstyle} • ${champions.length} tướng${st.count ? ` • ${Number(st.count).toLocaleString()} trận` : ''}`,
      guide: '',
      conditions,
      champions,
      carries: carries.slice(0, 3),
      traits,
      items: [...allItems],
      itemPriorities: [...allItems].slice(0, 6),
      carryBuilds,
      board,
      augments,
    };
  });

  return {
    source: 'OP.GG',
    ok: comps.length > 0,
    fetchedAt: new Date().toISOString(),
    patch: String(patch),
    comps,
    augments: [],
    items: [],
    refs: {
      champions: champRefs,
      items: itemRefs,
      traits: traitRefs,
    },
    catalog: {
      champions: detailedChampions,
      traits: detailedTraits,
    },
  };
}

module.exports = { fetchOpgg };
