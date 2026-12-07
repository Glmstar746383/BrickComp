// electron/services/metaAggregator.cjs
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { getCacheDir, ensureCacheDir } = require('./dataDir.cjs');
const { getCdragonIndex, normalizeKey } = require('./cdragonService.cjs');
const { fetchCoachingTft } = require('./sources/coachingTft.cjs');
const { fetchMetaTft } = require('./sources/metaTft.cjs');
const { fetchTftactics } = require('./sources/tftactics.cjs');
const { fetchLolchess } = require('./sources/lolchess.cjs');
const { fetchOpgg } = require('./sources/opgg.cjs');
const {
  normalizeLookupKey,
  translateItemName,
  translateRole,
  cleanUnitDisplayName,
  translateTraitName,
  formatVietnameseCompName,
  cleanTftDescription,
  translateChampRole,
} = require('./viTranslator.cjs');

const CACHE_DIR = getCacheDir();
const SNAPSHOT_FILE = path.join(CACHE_DIR, 'meta-snapshot.json');
const UNLOCKS_FILE = path.resolve(__dirname, '..', 'data', 'set19-unlocks.json');
const AUGMENTS_VI_FILE = path.resolve(__dirname, '..', 'data', 'set19-augments-vi.json');
const SCHEMA_VERSION = 13;
const DEFAULT_INTERVAL_MIN = 30;

function loadAugmentViMap() {
  const map = {};
  const byId = {};
  try {
    if (!fs.existsSync(AUGMENTS_VI_FILE)) return map;
    const raw = JSON.parse(fs.readFileSync(AUGMENTS_VI_FILE, 'utf8'));
    for (const [k, v] of Object.entries(raw || {})) {
      const list = Array.isArray(v) ? v.filter((x) => typeof x === 'string' && x) : typeof v === 'string' && v ? [v] : [];
      if (list.length === 0) continue;
      // Prefer Vietnamese alias (containing diacritics), fallback to first alias
      const primary = list.find((s) => /[\u00c0-\u1ef9]/.test(s)) || list[0];
      const entry = { id: k, name: primary, aliases: list };
      map[k] = entry;
      map[normalizeLookupKey(k)] = entry;
      byId[k] = entry;
    }
    // Reverse-index aliases -> official entry (exact ID keys above take precedence)
    for (const entry of Object.values(byId)) {
      for (const alias of entry.aliases) {
        const ak = normalizeLookupKey(alias);
        if (ak && !map[ak]) map[ak] = entry;
      }
    }
  } catch {
    // Non-fatal
  }
  return map;
}

function loadUnlockMap() {
  const map = {};
  try {
    if (!fs.existsSync(UNLOCKS_FILE)) return map;
    const raw = JSON.parse(fs.readFileSync(UNLOCKS_FILE, 'utf8'));
    const units = raw?.units || {};
    for (const [tftId, info] of Object.entries(units)) {
      if (!info || !info.vi) continue;
      const cleanName = tftId.replace(/^TFT\d+_/i, '').replace(/([a-z])([A-Z])/g, '$1 $2');
      const entry = {
        champion: cleanName,
        tftId,
        key: info.key || '',
        vi: info.vi,
        en: info.en || '',
      };
      map[tftId] = entry;
      map[normalizeLookupKey(tftId)] = entry;
      if (info.key) {
        map[info.key] = entry;
        map[normalizeLookupKey(info.key)] = entry;
      }
      map[normalizeLookupKey(cleanName)] = entry;
    }
  } catch {
    // Non-fatal
  }
  return map;
}

function toSafeStr(v) {
  if (v == null) return '';
  if (typeof v === 'string') return v;
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  if (Array.isArray(v)) return v.map(toSafeStr).filter(Boolean).join(', ');
  if (typeof v === 'object') return toSafeStr(v.name || v.label || v.title || v.id || '');
  return '';
}

function sanitizeComp(c) {
  if (!c || typeof c !== 'object') return null;
  const carryBuilds = Array.isArray(c.carryBuilds)
    ? c.carryBuilds
        .filter((b) => b && typeof b === 'object')
        .map((b) => ({
          champion: toSafeStr(b.champion || b.name).replace(/^TFT\d+_/i, ''),
          championImageUrl: toSafeStr(b.championImageUrl),
          championCost: Number(b.championCost || 0),
          role: toSafeStr(b.role),
          items: Array.isArray(b.items)
            ? b.items.flatMap((x) => toSafeStr(x).split('|').map((s) => s.trim())).filter(Boolean)
            : [],
          itemIcons: Array.isArray(b.itemIcons)
            ? b.itemIcons
                .filter((it) => it && typeof it === 'object')
                .map((it) => ({
                  name: toSafeStr(it.name),
                  imageUrl: toSafeStr(it.imageUrl),
                }))
                .filter((it) => it.name)
            : [],
        }))
    : [];

  const flatPriorities = [];
  for (const p of Array.isArray(c.itemPriorities) ? c.itemPriorities : []) {
    if (typeof p === 'string') {
      if (p) flatPriorities.push(p);
    } else if (p && typeof p === 'object') {
      const champion = toSafeStr(p.champion || p.name).replace(/^TFT\d+_/i, '');
      const role = toSafeStr(p.role);
      const items = Array.isArray(p.items)
        ? p.items.flatMap((x) => toSafeStr(x).split('|').map((s) => s.trim())).filter(Boolean)
        : [];
      if (champion || items.length) carryBuilds.push({ champion: champion || 'Carry', role, items });
      flatPriorities.push(...items);
    }
  }

  return {
    ...c,
    id: toSafeStr(c.id),
    source: toSafeStr(c.source),
    clusterId: c.clusterId ? toSafeStr(c.clusterId) : undefined,
    metaClusterGroup: c.metaClusterGroup ? toSafeStr(c.metaClusterGroup) : undefined,
    name: toSafeStr(c.name) || 'Unnamed Comp',
    patch: toSafeStr(c.patch),
    tier: (toSafeStr(c.tier) || 'B').toUpperCase(),
    playstyle: toSafeStr(c.playstyle) || 'Chuẩn',
    levelPlan: toSafeStr(c.levelPlan),
    difficulty: toSafeStr(c.difficulty),
    damageType: toSafeStr(c.damageType),
    style: toSafeStr(c.style),
    guide: toSafeStr(c.guide),
    conditions: toSafeStr(c.conditions),
    champions: Array.isArray(c.champions) ? c.champions.map(toSafeStr).filter(Boolean) : [],
    carries: Array.isArray(c.carries) ? c.carries.map(toSafeStr).filter(Boolean) : [],
    traits: Array.isArray(c.traits) ? c.traits.map(toSafeStr).filter(Boolean) : [],
    items: Array.isArray(c.items) ? c.items.map(toSafeStr).filter(Boolean) : [],
    itemPriorities: [...new Set(flatPriorities)],
    itemPriorityIcons: Array.isArray(c.itemPriorityIcons)
      ? c.itemPriorityIcons
          .filter((it) => it && typeof it === 'object')
          .map((it) => ({ name: toSafeStr(it.name), imageUrl: toSafeStr(it.imageUrl) }))
          .filter((it) => it.name)
      : [],
    carryBuilds,
  };
}

function buildMergedLookup(cd, extraRefs) {
  const champMap = {};
  const itemMap = {};
  const traitMap = {};

  if (cd) {
    for (const [k, v] of Object.entries(cd.champions || {})) {
      if (!v) continue;
      const entry = { name: v.name, imageUrl: v.icon || '', cost: Number(v.cost || 0) };
      champMap[k] = entry;
      champMap[normalizeLookupKey(k)] = entry;
    }
    for (const [k, v] of Object.entries(cd.items || {})) {
      if (!v) continue;
      const entry = { name: v.name, imageUrl: v.icon || '', desc: v.desc || '' };
      itemMap[k] = entry;
      itemMap[normalizeLookupKey(k)] = entry;
    }
    for (const [k, v] of Object.entries(cd.traits || {})) {
      if (!v?.name) continue;
      traitMap[k] = v.name;
      traitMap[normalizeLookupKey(k)] = v.name;
    }
  }

  const ctRefs = extraRefs?.CoachingTFT?.champions || {};
  for (const [k, v] of Object.entries(ctRefs)) {
    if (!v?.imageUrl) continue;
    champMap[k] = v;
    champMap[normalizeLookupKey(k)] = v;
  }

  const lcRefs = extraRefs?.LoLChess || {};
  for (const [k, v] of Object.entries(lcRefs.champions || {})) {
    if (!v?.imageUrl) continue;
    champMap[k] = v;
    champMap[normalizeLookupKey(k)] = v;
  }
  for (const [k, v] of Object.entries(lcRefs.items || {})) {
    if (!v?.name) continue;
    const prev = itemMap[normalizeLookupKey(k)] || {};
    const merged = {
      name: v.name,
      imageUrl: v.imageUrl || prev.imageUrl || '',
      desc: prev.desc || '',
    };
    itemMap[k] = merged;
    itemMap[normalizeLookupKey(k)] = merged;
  }
  for (const [k, v] of Object.entries(lcRefs.traits || {})) {
    if (!v) continue;
    traitMap[k] = v;
    traitMap[normalizeLookupKey(k)] = v;
  }

  // 4. OP.GG Set 19 official Vietnamese refs
  const opggRefs = extraRefs?.['OP.GG'] || {};
  for (const [k, v] of Object.entries(opggRefs.champions || {})) {
    if (!v?.imageUrl) continue;
    if (!champMap[normalizeLookupKey(k)]) {
      champMap[k] = v;
      champMap[normalizeLookupKey(k)] = v;
    }
  }
  for (const [k, v] of Object.entries(opggRefs.items || {})) {
    if (!v?.name) continue;
    const prev = itemMap[normalizeLookupKey(k)] || {};
    const merged = {
      name: v.name,
      imageUrl: v.imageUrl || prev.imageUrl || '',
      desc: v.desc || prev.desc || '',
    };
    itemMap[k] = merged;
    itemMap[normalizeLookupKey(k)] = merged;
  }
  for (const [k, v] of Object.entries(opggRefs.traits || {})) {
    if (!v) continue;
    traitMap[k] = v;
    traitMap[normalizeLookupKey(k)] = v;
  }

  return { champMap, itemMap, traitMap };
}

function buildChampionsAndTraits(extraCatalogs, champMap, itemMap, traitMap, unlockMap, resolveItemRef) {
  const lcChamps = Array.isArray(extraCatalogs?.LoLChess?.champions) ? extraCatalogs.LoLChess.champions : [];
  const lcTraits = Array.isArray(extraCatalogs?.LoLChess?.traits) ? extraCatalogs.LoLChess.traits : [];
  const opggChamps = Array.isArray(extraCatalogs?.['OP.GG']?.champions) ? extraCatalogs['OP.GG'].champions : [];
  const opggTraits = Array.isArray(extraCatalogs?.['OP.GG']?.traits) ? extraCatalogs['OP.GG'].traits : [];

  const opggChampByKey = {};
  for (const c of opggChamps) {
    if (!c) continue;
    if (c.key) {
      opggChampByKey[c.key] = c;
      opggChampByKey[normalizeLookupKey(c.key)] = c;
    }
    if (c.name) opggChampByKey[normalizeLookupKey(c.name)] = c;
  }

  const opggTraitByKey = {};
  for (const t of opggTraits) {
    if (!t) continue;
    if (t.key) {
      opggTraitByKey[t.key] = t;
      opggTraitByKey[normalizeLookupKey(t.key)] = t;
    }
    if (t.name) opggTraitByKey[normalizeLookupKey(t.name)] = t;
  }

  // Build LoLChess trait key -> VI name map for champion trait resolution
  const lcTraitNameByKey = {};
  for (const t of lcTraits) {
    if (!t?.name) continue;
    if (t.key) {
      lcTraitNameByKey[t.key] = t.name;
      lcTraitNameByKey[normalizeLookupKey(t.key)] = t.name;
    }
    if (t.ingameKey) {
      lcTraitNameByKey[t.ingameKey] = t.name;
      lcTraitNameByKey[normalizeLookupKey(t.ingameKey)] = t.name;
    }
  }

  // Merge champions (deduplicate by ingameKey/key, preferring entries with skill.name)
  const champByKey = new Map();
  const upsertChamp = (raw, source) => {
    if (!raw) return;
    const rawId = String(raw.ingameKey || raw.key || '').trim();
    const rawKey = String(raw.key || raw.ingameKey || raw.name || '').trim();
    const cleanName = cleanUnitDisplayName(raw.name || rawKey);
    if (!cleanName) return;

    const cost = Array.isArray(raw.cost) ? Number(raw.cost[0] || 0) : Number(raw.cost || 0);
    const skillObj = source === 'LoLChess' ? raw.skill : raw.ability;
    const skillName = String(skillObj?.name || '').trim();
    const skillDescRaw = source === 'LoLChess' ? skillObj?.desc : skillObj?.description;
    const skillDesc = cleanTftDescription(skillDescRaw || '');
    const skillIcon = String(skillObj?.imageUrl || '').trim();
    const skillStats = Array.isArray(skillObj?.stats)
      ? skillObj.stats.map((s) => cleanTftDescription(s)).filter(Boolean)
      : [];

    // Skip non-playable cost-0 tokens without skills (e.g., Bongos, Ukulele)
    if (cost <= 0 && !skillName) return;

    const dedupKey = normalizeLookupKey(rawId || rawKey || cleanName);
    const existing = champByKey.get(dedupKey);
    if (existing && existing.skill?.name && !skillName) return;

    const opggFallback =
      source === 'LoLChess'
        ? opggChampByKey[rawId] || opggChampByKey[normalizeLookupKey(rawId)] || opggChampByKey[normalizeLookupKey(cleanName)] || null
        : null;

    const finalSkillName = skillName || String(opggFallback?.ability?.name || '').trim();
    const finalSkillDesc = skillDesc || cleanTftDescription(opggFallback?.ability?.description || '');

    const cs = opggFallback?.combatStats || raw.combatStats || {};
    const hpArr = Array.isArray(raw.health)
      ? raw.health.map((n) => Number(n || 0)).filter((n) => n > 0)
      : cs.health
      ? [Number(cs.health)]
      : [];
    const adArr = Array.isArray(raw.attackDamage)
      ? raw.attackDamage.map((n) => Number(n || 0)).filter((n) => n > 0)
      : cs.attackDamage
      ? [Number(cs.attackDamage)]
      : [];

    const startingMana = Number(
      skillObj?.startingMana ?? cs.initialMana ?? 0
    );
    const maxMana = Number(
      skillObj?.skillMana ?? cs.mana ?? 0
    );
    const armor = Number(raw.armor ?? cs.armor ?? 0);
    const mr = Number(raw.magicalResistance ?? cs.magicResistance ?? 0);
    const attackSpeed = Number(raw.attackSpeed ?? cs.attackSpeed ?? 0);
    const range = Number(raw.attackRange ?? cs.range ?? 1);

    const rawTraits = Array.isArray(raw.traits) ? raw.traits : [];
    const viTraits = [];
    for (const tr of rawTraits) {
      if (typeof tr !== 'string' || !tr) continue;
      const vi = lcTraitNameByKey[tr] || lcTraitNameByKey[normalizeLookupKey(tr)] || translateTraitName(tr, traitMap);
      if (vi && !viTraits.includes(vi)) viTraits.push(vi);
    }

    const uRule =
      unlockMap[rawId] ||
      unlockMap[normalizeLookupKey(rawId)] ||
      unlockMap[rawKey] ||
      unlockMap[normalizeLookupKey(rawKey)] ||
      unlockMap[normalizeLookupKey(cleanName)] ||
      null;
    const lcUnlockDesc = cleanTftDescription(raw.unlock?.desc || '');
    const unlockRule = uRule
      ? { vi: uRule.vi, en: uRule.en || '' }
      : lcUnlockDesc
      ? { vi: lcUnlockDesc }
      : null;

    const recRaw = Array.isArray(raw.recommendItems) ? raw.recommendItems : [];
    const recommendItems = recRaw.slice(0, 6).map((ik) => resolveItemRef(ik)).filter((x) => x.name);

    const cRef = champMap[rawId] || champMap[normalizeLookupKey(rawId)] || champMap[normalizeLookupKey(cleanName)];
    const imageUrl = raw.imageUrl || raw.originalImageUrl || opggFallback?.imageUrl || cRef?.imageUrl || '';

    const merged = {
      id: rawId || rawKey,
      key: rawKey,
      name: cleanName,
      imageUrl: imageUrl || existing?.imageUrl || '',
      cost: cost || existing?.cost || 1,
      role: translateChampRole(raw.role) || existing?.role || '',
      traits: viTraits.length > 0 ? viTraits : existing?.traits || [],
      stats: {
        hp: hpArr.length > 0 ? hpArr : existing?.stats?.hp || [],
        ad: adArr.length > 0 ? adArr : existing?.stats?.ad || [],
        armor: armor || existing?.stats?.armor || 0,
        mr: mr || existing?.stats?.mr || 0,
        attackSpeed: attackSpeed || existing?.stats?.attackSpeed || 0,
        range: range || existing?.stats?.range || 1,
        startingMana: startingMana || existing?.stats?.startingMana || 0,
        maxMana: maxMana || existing?.stats?.maxMana || 0,
      },
      skill: {
        name: finalSkillName || existing?.skill?.name || '',
        imageUrl: skillIcon || existing?.skill?.imageUrl || '',
        desc: finalSkillDesc || existing?.skill?.desc || '',
        stats: skillStats.length > 0 ? skillStats : existing?.skill?.stats || [],
      },
      recommendItems: recommendItems.length > 0 ? recommendItems : existing?.recommendItems || [],
      unlockRule: unlockRule || existing?.unlockRule || null,
    };

    champByKey.set(dedupKey, merged);
  };

  for (const c of lcChamps) upsertChamp(c, 'LoLChess');
  for (const c of opggChamps) {
    const dk = normalizeLookupKey(c.key || c.name);
    if (!champByKey.has(dk)) upsertChamp(c, 'OP.GG');
  }

  const champions = [...champByKey.values()].sort((a, b) => {
    if (a.cost !== b.cost) return a.cost - b.cost;
    return a.name.localeCompare(b.name, 'vi');
  });

  // Build traits list with levels and linked champions
  const styleCodeToName = (st) => {
    if (typeof st === 'string') return st.toLowerCase();
    const n = Number(st || 0);
    if (n === 1 || n === 2) return 'bronze';
    if (n === 3) return 'silver';
    if (n === 4) return 'unique';
    if (n === 5) return 'gold';
    if (n >= 6) return 'chromatic';
    return 'bronze';
  };

  const traitByKey = new Map();
  const rawTraitSources = lcTraits.length > 0 ? lcTraits : opggTraits;
  for (const t of rawTraitSources) {
    if (!t?.name) continue;
    const rawId = String(t.ingameKey || t.key || t.name);
    const rawKey = String(t.key || t.ingameKey || t.name);
    const normT = normalizeLookupKey(rawId);
    const opggT =
      opggTraitByKey[rawId] ||
      opggTraitByKey[normT] ||
      opggTraitByKey[normalizeLookupKey(rawKey)] ||
      opggTraitByKey[normalizeLookupKey(t.name)] ||
      null;

    const viName = String(t.name || opggT?.name || rawKey).trim();
    const desc = cleanTftDescription(t.desc || t.description || opggT?.description || '');
    const imageUrl = t.whiteImageUrl || t.imageUrl || opggT?.imageUrl || '';

    const levels = [];
    if (Array.isArray(t.styles) && t.styles.length > 0 && t.stats && Object.keys(t.stats).length > 0) {
      for (const st of t.styles) {
        const cnt = Number(st.min || 0);
        if (!cnt) continue;
        const statDesc = cleanTftDescription(t.stats[String(cnt)] || '');
        levels.push({
          count: cnt,
          style: styleCodeToName(st.style),
          desc: statDesc,
        });
      }
    } else if (Array.isArray(opggT?.levels) && opggT.levels.length > 0) {
      for (const lv of opggT.levels) {
        const cnt = Number(lv.count || 0);
        if (!cnt) continue;
        const cleaned = cleanTftDescription(lv.description || '').replace(new RegExp(`^\\(?${cnt}\\)?\\s*[:\\)]?\\s*`), '');
        levels.push({
          count: cnt,
          style: styleCodeToName(lv.style),
          desc: cleaned,
        });
      }
    } else if (Array.isArray(t.styles) && t.styles.length > 0) {
      for (const st of t.styles) {
        const cnt = Number(st.min || 0);
        if (!cnt) continue;
        levels.push({
          count: cnt,
          style: styleCodeToName(st.style),
          desc: cleanTftDescription(t.stats?.[String(cnt)] || ''),
        });
      }
    }

    const traitChamps = champions
      .filter((ch) =>
        (ch.traits || []).some(
          (trName) => normalizeLookupKey(trName) === normalizeLookupKey(viName) || normalizeLookupKey(trName) === normalizeLookupKey(rawKey)
        )
      )
      .map((ch) => ({
        name: ch.name,
        cost: ch.cost,
        imageUrl: ch.imageUrl,
        unlockable: Boolean(ch.unlockRule),
      }));

    // Fallback to OP.GG trait.champions if traitChamps is empty
    if (traitChamps.length === 0 && Array.isArray(opggT?.champions)) {
      for (const oc of opggT.champions) {
        const cName = cleanUnitDisplayName(oc.name || oc.key);
        const match = champions.find((ch) => normalizeLookupKey(ch.name) === normalizeLookupKey(cName));
        traitChamps.push({
          name: match?.name || cName,
          cost: match?.cost || Number(oc.cost || 1),
          imageUrl: match?.imageUrl || oc.tileImageUrl || '',
          unlockable: Boolean(match?.unlockRule),
        });
      }
      traitChamps.sort((a, b) => (a.cost !== b.cost ? a.cost - b.cost : a.name.localeCompare(b.name, 'vi')));
    }

    const isUnique =
      (levels.length === 1 && levels[0].count === 1) ||
      (levels.length === 0 && traitChamps.length <= 1);
    const type = String(t.type || 'ORIGIN').toUpperCase() === 'CLASS' ? 'CLASS' : 'ORIGIN';

    if (!traitByKey.has(normalizeLookupKey(viName))) {
      traitByKey.set(normalizeLookupKey(viName), {
        id: rawId,
        key: rawKey,
        name: viName,
        type,
        isUnique,
        imageUrl,
        desc,
        levels,
        champions: traitChamps,
      });
    }
  }

  const traits = [...traitByKey.values()].sort((a, b) => {
    if (a.isUnique !== b.isUnique) return a.isUnique ? 1 : -1;
    if (a.type !== b.type) return a.type === 'ORIGIN' ? -1 : 1;
    return a.name.localeCompare(b.name, 'vi');
  });

  return { champions, traits };
}

function enrichAllData(comps, augments, items, rawUnitTopBuilds, cd, extraRefs, extraCatalogs) {
  const { champMap, itemMap, traitMap } = buildMergedLookup(cd, extraRefs);
  const unlockMap = loadUnlockMap();
  const augViMap = loadAugmentViMap();

  const findChamp = (idOrName) => {
    if (!idOrName) return null;
    return champMap[idOrName] || champMap[normalizeLookupKey(idOrName)] || champMap[normalizeKey(idOrName)] || null;
  };
  const findItemRef = (idOrName) => {
    if (!idOrName) return null;
    return itemMap[idOrName] || itemMap[normalizeLookupKey(idOrName)] || itemMap[normalizeKey(idOrName)] || null;
  };
  const findAug = (idOrName, enName, mappedId) => {
    const lcAugs = extraRefs?.LoLChess?.augments || {};
    const mtAugs = extraRefs?.MetaTFT?.augments || {};
    const cdAugs = cd?.augments || {};

    const candidates = [];
    const pushCand = (val) => {
      if (!val || typeof val !== 'string') return;
      const clean = val.replace(/^ct-aug-/i, '').trim();
      if (!clean) return;
      candidates.push(val, clean);
      const stripped = clean
        .replace(/(?:PlusPlus|Plus|\+\+|\+)$/i, '')
        .replace(/\s+(?:I|II|III)$/i, '')
        .trim();
      if (stripped && stripped !== clean) candidates.push(stripped);
    };
    pushCand(mappedId);
    pushCand(idOrName);
    pushCand(enName);

    const lookupIn = (dict) => {
      for (const c of candidates) {
        if (dict[c]) return dict[c];
        const k1 = normalizeLookupKey(c);
        if (k1 && dict[k1]) return dict[k1];
        const k2 = normalizeKey(c);
        if (k2 && dict[k2]) return dict[k2];
      }
      return null;
    };

    const lc = lookupIn(lcAugs);
    const mt = lookupIn(mtAugs);
    const cdHit = lookupIn(cdAugs);
    if (!lc && !mt && !cdHit) return null;

    const pickIcon = (...urls) => {
      for (const u of urls) {
        if (u && !/missing-t\d/i.test(u)) return u;
      }
      return urls.find(Boolean) || '';
    };

    return {
      name: lc?.name || mt?.name || cdHit?.name || '',
      enName: lc?.enName || mt?.enName || cdHit?.enName || '',
      icon: pickIcon(lc?.imageUrl, mt?.imageUrl, cdHit?.icon),
      desc: lc?.desc || cdHit?.desc || mt?.desc || '',
      tier: lc?.tier || '',
    };
  };
  const resolveItemRef = (rawItemName) => {
    const viName = translateItemName(rawItemName, itemMap);
    const iref = findItemRef(rawItemName) || findItemRef(viName);
    return {
      name: viName,
      imageUrl: iref?.imageUrl || '',
    };
  };

  for (const c of comps) {
    const boardChampByName = {};
    for (const u of c.board || []) {
      const ref = findChamp(u.championId) || findChamp(u.name);
      if (ref) {
        if (!u.imageUrl) u.imageUrl = ref.imageUrl;
        if (!u.cost && ref.cost) u.cost = ref.cost;
      }
      if (u.name) {
        boardChampByName[normalizeLookupKey(u.name)] = u;
      }
      for (const it of u.items || []) {
        const iref = findItemRef(it.id) || findItemRef(it.name);
        it.name = translateItemName(it.name || it.id, itemMap);
        if (iref && !it.imageUrl) {
          it.imageUrl = iref.imageUrl;
        }
      }
    }

    c.champions = (c.champions || []).map(cleanUnitDisplayName).filter(Boolean);
    c.carries = (c.carries || []).map(cleanUnitDisplayName).filter(Boolean);
    for (const u of c.board || []) {
      u.name = cleanUnitDisplayName(u.name);
    }

    c.items = (c.items || []).map((n) => translateItemName(n, itemMap));
    c.itemPriorities = (c.itemPriorities || []).map((n) => translateItemName(n, itemMap));
    c.itemPriorityIcons = (c.itemPriorities.length ? c.itemPriorities : c.items)
      .slice(0, 8)
      .map((name) => resolveItemRef(name));
    c.carryBuilds = (c.carryBuilds || []).map((cb) => {
      const viItems = (cb.items || []).map((n) => translateItemName(n, itemMap));
      const cleanChamp = cleanUnitDisplayName(cb.champion);
      const cRef = findChamp(cleanChamp) || boardChampByName[normalizeLookupKey(cleanChamp)];
      return {
        ...cb,
        champion: cleanChamp,
        championImageUrl: cRef?.imageUrl || '',
        championCost: Number(cRef?.cost || 0),
        role: translateRole(cb.role, viItems),
        items: viItems,
        itemIcons: viItems.map((name) => resolveItemRef(name)),
      };
    });

    // Attach Set 19 champion unlock conditions for champions present in this comp
    const unlockSeen = new Set();
    const unlockRules = [];
    const candidateNames = [
      ...(c.board || []).map((u) => ({ name: u.name, id: u.championId, img: u.imageUrl, cost: u.cost })),
      ...(c.champions || []).map((n) => ({ name: n, id: n, img: '', cost: 0 })),
    ];
    for (const cand of candidateNames) {
      const uRule = unlockMap[cand.id] || unlockMap[normalizeLookupKey(cand.id)] || unlockMap[normalizeLookupKey(cand.name)];
      if (!uRule || unlockSeen.has(uRule.tftId)) continue;
      unlockSeen.add(uRule.tftId);
      const cRef = findChamp(cand.id) || findChamp(cand.name) || findChamp(uRule.champion);
      unlockRules.push({
        champion: cand.name || uRule.champion,
        imageUrl: cand.img || cRef?.imageUrl || '',
        cost: Number(cand.cost || cRef?.cost || 0),
        vi: uRule.vi,
        en: uRule.en,
      });
    }
    c.unlockRules = unlockRules;

    c.traits = (c.traits || []).map((tr) => {
      const m = tr.match(/^(.*?)\s+(\d+)$/);
      if (m) {
        const viName = translateTraitName(m[1], traitMap);
        return `${viName} ${m[2]}`;
      }
      return translateTraitName(tr, traitMap);
    });

    if (c.source !== 'CoachingTFT') {
      c.name = formatVietnameseCompName(c, traitMap, augViMap);
      const topList = (c.itemPriorities.length ? c.itemPriorities : c.items).slice(0, 5);
      c.guide = `Tướng chính: ${(c.champions || []).join(', ')}. Trang bị ưu tiên: ${topList.join(', ') || 'Linh hoạt'}.`;
    }

    for (const a of c.augments || []) {
      const viOverride =
        augViMap[a.id] ||
        augViMap[normalizeLookupKey(a.id)] ||
        augViMap[normalizeLookupKey(a.name)];
      const aref = findAug(a.id, a.name, viOverride?.id);
      if (viOverride?.name) a.name = viOverride.name;
      else if (aref?.name && c.source === 'MetaTFT') a.name = aref.name;
      if (aref?.icon && !a.imageUrl) a.imageUrl = aref.icon;
    }
  }

  // Deduplicate identical Vietnamese comp names within the same source
  const nameCounts = new Map();
  for (const c of comps) {
    if (c.source === 'CoachingTFT') continue;
    const key = `${c.source}:${c.name}`;
    const prev = nameCounts.get(key) || 0;
    nameCounts.set(key, prev + 1);
    if (prev > 0) {
      const extra = c.carries?.[1] || c.champions?.[1] || c.playstyle;
      if (extra && !c.name.toLowerCase().includes(extra.toLowerCase())) {
        c.name = `${c.name} (${extra})`;
      } else {
        c.name = `${c.name} #${prev + 1}`;
      }
    }
  }

  for (const a of augments) {
    if (!a.enName && a.source === 'MetaTFT') {
      a.enName = a.name;
    }
    const cleanId = String(a.id || '').replace(/^ct-aug-/i, '');
    const viOverride =
      augViMap[a.id] ||
      augViMap[cleanId] ||
      augViMap[normalizeLookupKey(cleanId)] ||
      augViMap[normalizeLookupKey(a.name)] ||
      (a.enName ? augViMap[normalizeLookupKey(a.enName)] : null);
    const aref = findAug(a.id, a.name, viOverride?.id);

    if (viOverride) {
      if (a.source === 'MetaTFT' || !aref?.name) {
        a.name = viOverride.name;
      } else if (aref?.name) {
        a.name = aref.name;
      }
      a.aliases = viOverride.aliases;
    } else if (aref?.name) {
      if (a.source === 'MetaTFT') a.name = aref.name;
    }
    if (aref) {
      if (!a.enName && aref.enName) a.enName = aref.enName;
      if (aref.icon && (!a.imageUrl || /missing-t\d/i.test(a.imageUrl))) {
        a.imageUrl = aref.icon;
      }
      if (!a.desc && aref.desc) a.desc = aref.desc;
      if ((!a.augmentTier || a.augmentTier === 'all') && aref.tier) {
        a.augmentTier = aref.tier;
      }
    }
  }

  for (const it of items) {
    const iref = findItemRef(it.id) || findItemRef(it.name);
    it.name = translateItemName(it.name || it.id, itemMap);
    if (iref) {
      if (!it.imageUrl) it.imageUrl = iref.imageUrl;
      if (iref.desc) it.desc = iref.desc;
    }
  }

  const unitTopBuilds = {};
  for (const [unitName, builds] of Object.entries(rawUnitTopBuilds || {})) {
    const normKey = normalizeLookupKey(unitName);
    unitTopBuilds[normKey] = builds.map((b) => ({
      champion: unitName,
      avg: b.avg,
      count: b.count,
      items: (b.items || []).map((itName) => resolveItemRef(itName)),
    }));
  }

  const { champions, traits } = buildChampionsAndTraits(
    extraCatalogs,
    champMap,
    itemMap,
    traitMap,
    unlockMap,
    resolveItemRef
  );

  // Build quick champion -> traits & traitInfo lookup to normalize trait unit counts across all sources
  const champTraitsByNorm = {};
  for (const ch of champions) {
    champTraitsByNorm[normalizeLookupKey(ch.name)] = ch.traits || [];
    if (ch.key) champTraitsByNorm[normalizeLookupKey(ch.key)] = ch.traits || [];
    if (ch.id) champTraitsByNorm[normalizeLookupKey(ch.id)] = ch.traits || [];
  }
  const traitInfoByNorm = {};
  for (const tr of traits) {
    traitInfoByNorm[normalizeLookupKey(tr.name)] = tr;
    if (tr.key) traitInfoByNorm[normalizeLookupKey(tr.key)] = tr;
    if (tr.id) traitInfoByNorm[normalizeLookupKey(tr.id)] = tr;
  }

  for (const c of comps) {
    // Count real traits from unique champions on board (plus any Trait Emblems equipped on board)
    const boardCounts = {};
    const seenBoardChamps = new Set();
    for (const u of c.board || []) {
      const ck = normalizeLookupKey(u.name || u.championId);
      if (ck && !seenBoardChamps.has(ck)) {
        seenBoardChamps.add(ck);
        for (const trName of champTraitsByNorm[ck] || []) {
          const tk = normalizeLookupKey(trName);
          boardCounts[tk] = (boardCounts[tk] || 0) + 1;
        }
      }
      for (const it of u.items || []) {
        const itName = String(it?.name || '');
        const em = itName.match(/^Ấn\s+(.+)$/i);
        if (em) {
          const trInfo = traitInfoByNorm[normalizeLookupKey(em[1])];
          if (trInfo) {
            const tk = normalizeLookupKey(trInfo.name);
            boardCounts[tk] = (boardCounts[tk] || 0) + 1;
          }
        }
      }
    }

    const hasBoardTraits = Object.keys(boardCounts).length > 0;
    const resolvedMap = new Map();
    if (c.traits && c.traits.length > 0) {
      for (const trStr of c.traits) {
        const m = String(trStr).match(/^(.*?)\s+(\d+)$/);
        const rawName = (m ? m[1] : trStr).trim();
        const rawNum = m ? Number(m[2]) : 1;
        const tk = normalizeLookupKey(rawName);
        let trInfo = traitInfoByNorm[tk];
        if (!trInfo && /unique\s*trait|superstar\s*trait/i.test(rawName)) {
          const champPrefix = rawName.replace(/(?:Unique\s*Trait|Superstar\s*Trait).*/i, '');
          const ck = normalizeLookupKey(champPrefix);
          const uniqueTrName = (champTraitsByNorm[ck] || []).find((tn) => traitInfoByNorm[normalizeLookupKey(tn)]?.isUnique);
          if (uniqueTrName) trInfo = traitInfoByNorm[normalizeLookupKey(uniqueTrName)];
        }
        // Discard stale/wrong Set 18 trait labels when we have real Set 19 board traits
        if (!trInfo && hasBoardTraits) continue;

        const finalName = trInfo?.name || rawName;
        const finalKey = normalizeLookupKey(finalName);
        const boardCnt = boardCounts[finalKey] || 0;
        let finalCount = rawNum;
        if (c.source === 'MetaTFT') {
          if (trInfo?.isUnique) {
            finalCount = Math.max(1, boardCnt);
          } else if (trInfo?.levels?.length) {
            const tierMin = trInfo.levels[rawNum - 1]?.count || rawNum;
            finalCount = Math.max(boardCnt, tierMin);
          } else if (boardCnt > 0) {
            finalCount = boardCnt;
          }
        } else if (boardCnt > 0) {
          finalCount = Math.max(rawNum, boardCnt);
        }
        if (finalName && !resolvedMap.has(finalKey)) {
          resolvedMap.set(finalKey, { name: finalName, count: finalCount, trInfo });
        }
      }
    }

    if (hasBoardTraits) {
      for (const [tk, cnt] of Object.entries(boardCounts)) {
        const trInfo = traitInfoByNorm[tk];
        if (!trInfo) continue;
        const minReq = trInfo.isUnique ? 1 : trInfo.levels?.[0]?.count || 2;
        if (cnt >= minReq) {
          const finalKey = normalizeLookupKey(trInfo.name);
          const prev = resolvedMap.get(finalKey);
          if (!prev) {
            resolvedMap.set(finalKey, { name: trInfo.name, count: cnt, trInfo });
          } else if (cnt > prev.count) {
            prev.count = cnt;
          }
        }
      }
    }

    const styleWeight = (item) => {
      const { count, trInfo } = item;
      if (!trInfo) return 1;
      if (trInfo.isUnique && count >= 1) return 2;
      let best = 0;
      for (const lv of trInfo.levels || []) {
        if (lv.count <= count) {
          const w = lv.style === 'chromatic' ? 6 : lv.style === 'gold' ? 5 : lv.style === 'silver' ? 4 : lv.style === 'bronze' ? 3 : 2;
          if (w > best) best = w;
        }
      }
      return best;
    };

    c.traits = [...resolvedMap.values()]
      .sort((a, b) => styleWeight(b) - styleWeight(a) || b.count - a.count)
      .map((item) => `${item.name} ${item.count}`);
  }

  return { unitTopBuilds, champions, traits };
}

function enrichCompDetails(details, snap) {
  if (!details || typeof details !== 'object') return details;
  const champByKey = {};
  for (const ch of snap?.champions || []) {
    if (ch.name) champByKey[normalizeLookupKey(ch.name)] = ch;
    if (ch.key) champByKey[normalizeLookupKey(ch.key)] = ch;
    if (ch.id) champByKey[normalizeLookupKey(ch.id)] = ch;
  }

  const itemRefByKey = {};
  const itemByKey = {};
  for (const it of snap?.items || []) {
    const k1 = normalizeLookupKey(it.name);
    const k2 = normalizeLookupKey(it.id);
    if (k1) itemRefByKey[k1] = { name: it.name, imageUrl: it.imageUrl || '' };
    if (k2) itemRefByKey[k2] = { name: it.name, imageUrl: it.imageUrl || '' };
    if (it.name && it.imageUrl) itemByKey[k1] = it.imageUrl;
    if (it.id && it.imageUrl) itemByKey[k2] = it.imageUrl;
  }
  for (const [k, v] of Object.entries(snap?.catalog?.items || {})) {
    const kn = normalizeLookupKey(k);
    const vn = v?.name ? normalizeLookupKey(v.name) : '';
    const ref = { name: v?.name || k, imageUrl: v?.icon || '', composition: v?.composition || [] };
    if (kn) itemRefByKey[kn] = { ...(itemRefByKey[kn] || {}), ...ref, imageUrl: ref.imageUrl || itemRefByKey[kn]?.imageUrl || '' };
    if (vn) itemRefByKey[vn] = { ...(itemRefByKey[vn] || {}), ...ref, imageUrl: ref.imageUrl || itemRefByKey[vn]?.imageUrl || '' };
    if (v?.icon) {
      itemByKey[kn] = v.icon;
      if (vn) itemByKey[vn] = v.icon;
    }
  }

  const traitByKey = {};
  for (const tr of snap?.traits || []) {
    if (tr.name) traitByKey[normalizeLookupKey(tr.name)] = tr;
    if (tr.key) traitByKey[normalizeLookupKey(tr.key)] = tr;
    if (tr.id) traitByKey[normalizeLookupKey(tr.id)] = tr;
  }

  const augByKey = {};
  for (const a of snap?.augments || []) {
    if (a.id) augByKey[normalizeLookupKey(a.id)] = a;
    if (a.name) augByKey[normalizeLookupKey(a.name)] = a;
    if (a.enName) augByKey[normalizeLookupKey(a.enName)] = a;
    for (const al of a.aliases || []) {
      augByKey[normalizeLookupKey(al)] = a;
    }
  }

  const compByCluster = {};
  for (const c of snap?.comps || []) {
    if (c.source === 'MetaTFT' && c.clusterId) {
      compByCluster[String(c.clusterId)] = c;
    }
  }

  const findChampRef = (id, name) =>
    champByKey[normalizeLookupKey(id)] || champByKey[normalizeLookupKey(name)] || null;

  const enrichUnit = (u) => {
    const ch = findChampRef(u.id, u.name);
    return {
      ...u,
      name: ch?.name || u.name,
      imageUrl: ch?.imageUrl || u.imageUrl || '',
      cost: ch?.cost || u.cost || 1,
      unlockable: Boolean(ch?.unlockRule),
    };
  };

  const resolveItemFull = (id, name) => {
    const viName = translateItemName(name || id, {});
    const ref =
      itemRefByKey[normalizeLookupKey(id)] ||
      itemRefByKey[normalizeLookupKey(viName)] ||
      itemRefByKey[normalizeLookupKey(name)];
    const finalName = ref?.name && /[\u00c0-\u1ef9]/.test(ref.name) ? ref.name : viName || ref?.name || name || id;
    const img =
      ref?.imageUrl ||
      itemByKey[normalizeLookupKey(id)] ||
      itemByKey[normalizeLookupKey(finalName)] ||
      itemByKey[normalizeLookupKey(name)] ||
      '';
    return { name: finalName, imageUrl: img };
  };

  const translateOptTrait = (raw) => {
    const m = String(raw || '').match(/^(.*?)\s+(\d+)$/);
    const tName = m ? m[1] : String(raw || '');
    const tierIdx = m ? Number(m[2]) : 1;
    const tk = normalizeLookupKey(tName).replace(/(19|18|17)$/, '');
    const tr = traitByKey[tk] || traitByKey[normalizeLookupKey(translateTraitName(tName, {}))];
    const dispName = tr?.name || translateTraitName(tName, {});
    const unitCnt = tr?.isUnique ? 1 : tr?.levels?.[tierIdx - 1]?.count || tierIdx;
    return `${unitCnt} ${dispName}`;
  };

  const enrichedItemStats = (details.itemStats || []).map((it) => {
    const resolved = resolveItemFull(it.id, it.name);
    return {
      ...it,
      name: resolved.name,
      imageUrl: resolved.imageUrl,
      units: (it.units || []).map(enrichUnit),
    };
  });

  // Compute top carousel components from top items' compositions
  const compCountMap = {};
  for (const it of enrichedItemStats.slice(0, 12)) {
    const catRef = itemRefByKey[normalizeLookupKey(it.id)] || itemRefByKey[normalizeLookupKey(it.name)];
    const compList = Array.isArray(catRef?.composition) ? catRef.composition : [];
    for (const partId of compList) {
      const partResolved = resolveItemFull(partId, partId);
      const pk = partResolved.name;
      if (!pk) continue;
      if (!compCountMap[pk]) compCountMap[pk] = { name: pk, imageUrl: partResolved.imageUrl, count: 0 };
      compCountMap[pk].count += 1;
    }
  }
  const carouselCounts = Object.values(compCountMap)
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);

  const enrichedTraitStats = (details.traitStats || []).map((t) => {
    const tk = normalizeLookupKey(t.id || t.name).replace(/(19|18|17)$/, '');
    const tr = traitByKey[tk] || traitByKey[normalizeLookupKey(t.name)];
    return {
      ...t,
      name: tr?.name || translateTraitName(t.name, {}),
      imageUrl: tr?.imageUrl || t.imageUrl || '',
      levels: (t.levels || []).map((lv) => {
        const matchLv = tr?.levels?.[lv.level - 1];
        return {
          ...lv,
          unitCount: tr?.isUnique ? 1 : matchLv?.count || lv.level,
          style: tr?.isUnique ? 'unique' : matchLv?.style || 'bronze',
        };
      }),
    };
  });

  const enrichCounterRow = (row) => {
    const opp = compByCluster[String(row.clusterId)];
    return {
      ...row,
      compName: opp?.name || `Đội hình #${row.clusterId}`,
      units: (opp?.board || []).slice(0, 9).map((u) => {
        const ch = findChampRef(u.championId, u.name);
        return {
          id: u.championId || u.name,
          name: u.name,
          imageUrl: u.imageUrl || ch?.imageUrl || '',
          cost: u.cost || ch?.cost || 1,
          unlockable: Boolean(ch?.unlockRule),
        };
      }),
    };
  };

  return {
    ...details,
    earlyOptions: (details.earlyOptions || []).map((row) => ({
      ...row,
      units: (row.units || []).map(enrichUnit),
    })),
    levelOptions: Object.fromEntries(
      Object.entries(details.levelOptions || {}).map(([lvl, rows]) => [
        lvl,
        (rows || []).map((r) => ({
          ...r,
          units: (r.units || []).map(enrichUnit),
          traits: (r.traits || []).map(translateOptTrait),
        })),
      ])
    ),
    firstCarousel: (details.firstCarousel || []).map((it) => {
      const r = resolveItemFull(it.name, it.name);
      return { ...it, name: r.name, imageUrl: it.imageUrl || r.imageUrl };
    }),
    carouselCounts,
    unitStats: (details.unitStats || []).map(enrichUnit),
    itemStats: enrichedItemStats,
    builds: (details.builds || []).map((b) => {
      const ch = findChampRef(b.unitId, b.unitName);
      return {
        ...b,
        unitName: ch?.name || b.unitName,
        unitImageUrl: ch?.imageUrl || '',
        unitCost: ch?.cost || 1,
        unitUnlockable: Boolean(ch?.unlockRule),
        items: (b.items || []).map((it) => resolveItemFull(it.id, it.name)),
      };
    }),
    traitStats: enrichedTraitStats,
    proGuide: details.proGuide
      ? {
          ...details.proGuide,
          augmentTiers: (details.proGuide.augmentTiers || []).map((tg) => ({
            ...tg,
            augments: (tg.augments || []).map((a) => {
              const found = augByKey[normalizeLookupKey(a.id)] || augByKey[normalizeLookupKey(a.name)];
              return {
                ...a,
                name: found?.name || a.name,
                imageUrl: found?.imageUrl || a.imageUrl || '',
                desc: found?.desc || '',
              };
            }),
          })),
        }
      : null,
    counters: details.counters
      ? {
          favorable: (details.counters.favorable || []).map(enrichCounterRow),
          unfavorable: (details.counters.unfavorable || []).map(enrichCounterRow),
        }
      : undefined,
  };
}

function isOldSetPatch(patchStr, liveSetNum) {
  if (!patchStr || !liveSetNum) return false;
  const s = String(patchStr).trim();
  const m = s.match(/(?:^|v|set\s*|tftset)(\d{1,2})(?:\.\d|[a-z]|\b|$)/i);
  if (!m) return false;
  const num = Number(m[1]);
  return Number.isFinite(num) && num >= 1 && num < liveSetNum;
}

function filterCurrentSetComps(comps, liveSetName, champions) {
  const setMatch = String(liveSetName || '').match(/(\d{1,2})/);
  const liveSetNum = setMatch ? Number(setMatch[1]) : 19;
  const activeChampSet = new Set();
  for (const ch of champions || []) {
    if (ch.name) activeChampSet.add(normalizeLookupKey(ch.name));
    if (ch.key) activeChampSet.add(normalizeLookupKey(ch.key));
    if (ch.id) activeChampSet.add(normalizeLookupKey(ch.id));
  }

  return comps.filter((c) => {
    if (isOldSetPatch(c.patch, liveSetNum)) return false;
    if (activeChampSet.size >= 40) {
      const units = (c.champions && c.champions.length ? c.champions : (c.board || []).map((u) => u.name)).filter(Boolean);
      if (units.length >= 4) {
        const hits = units.filter((u) => activeChampSet.has(normalizeLookupKey(u))).length;
        if (hits / units.length < 0.4) return false;
      }
    }
    return true;
  });
}

class MetaAggregator {
  constructor() {
    this.snapshot = this.loadDiskCache();
    this.syncing = false;
    this.autoSyncMinutes = DEFAULT_INTERVAL_MIN;
    this.timer = null;
    this.listeners = new Set();
  }

  loadDiskCache() {
    try {
      if (!fs.existsSync(SNAPSHOT_FILE)) return null;
      const parsed = JSON.parse(fs.readFileSync(SNAPSHOT_FILE, 'utf8'));
      if (!parsed || parsed.schemaVersion !== SCHEMA_VERSION) return null;
      if (Array.isArray(parsed.comps)) {
        parsed.comps = parsed.comps.map(sanitizeComp).filter(Boolean);
      }
      return parsed;
    } catch {
      return null;
    }
  }

  saveDiskCache(data) {
    try {
      ensureCacheDir();
      fs.writeFileSync(SNAPSHOT_FILE, JSON.stringify(data), 'utf8');
    } catch {
      // Non-fatal
    }
  }

  onUpdate(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emitUpdate() {
    for (const fn of this.listeners) {
      try {
        fn(this.snapshot);
      } catch {
        // Ignore subscriber error
      }
    }
  }

  startAutoSync(minutes = DEFAULT_INTERVAL_MIN) {
    this.autoSyncMinutes = Math.max(5, Number(minutes) || DEFAULT_INTERVAL_MIN);
    if (this.timer) clearInterval(this.timer);
    this.timer = setInterval(() => {
      this.syncNow().catch(() => {});
    }, this.autoSyncMinutes * 60 * 1000);
  }

  stopAutoSync() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async getSnapshot() {
    if (this.snapshot) return this.snapshot;
    return this.syncNow();
  }

  async syncNow() {
    if (this.syncing && this.snapshot) return this.snapshot;
    this.syncing = true;

    try {
      const [cdRes, ctRes, metaRes, ttRes, lcRes, opggRes] = await Promise.allSettled([
        getCdragonIndex(false),
        fetchCoachingTft(),
        fetchMetaTft(),
        fetchTftactics(),
        fetchLolchess(),
        fetchOpgg(),
      ]);

      const cd = cdRes.status === 'fulfilled' ? cdRes.value : null;
      const sourceEntries = [
        { name: 'CoachingTFT', res: ctRes },
        { name: 'MetaTFT', res: metaRes },
        { name: 'OP.GG', res: opggRes },
        { name: 'TFTactics', res: ttRes },
        { name: 'LoLChess', res: lcRes },
      ];

      const comps = [];
      const augments = [];
      const items = [];
      const sourceStatuses = {};
      const extraRefs = {};
      const extraCatalogs = {};
      let rawUnitTopBuilds = {};

      for (const { name, res } of sourceEntries) {
        if (res.status === 'fulfilled' && res.value) {
          const v = res.value;
          comps.push(...(v.comps || []));
          augments.push(...(v.augments || []));
          items.push(...(v.items || []));
          if (v.refs) extraRefs[name] = v.refs;
          if (v.catalog) extraCatalogs[name] = v.catalog;
          if (v.unitTopBuilds) rawUnitTopBuilds = v.unitTopBuilds;
          sourceStatuses[name] = {
            ok: Boolean(v.ok),
            count: (v.comps || []).length,
            augments: (v.augments || []).length,
            items: (v.items || []).length,
            patch: v.patch || '',
            fetchedAt: v.fetchedAt,
            error: null,
          };
        } else {
          const prevComps = (this.snapshot?.comps || []).filter((c) => c.source === name);
          const prevAugs = (this.snapshot?.augments || []).filter((a) => a.source === name);
          const prevItems = (this.snapshot?.items || []).filter((i) => i.source === name);
          comps.push(...prevComps);
          augments.push(...prevAugs);
          items.push(...prevItems);
          sourceStatuses[name] = {
            ok: false,
            count: prevComps.length,
            augments: prevAugs.length,
            items: prevItems.length,
            patch: '',
            fetchedAt: this.snapshot?.sources?.[name]?.fetchedAt || null,
            error: res.status === 'rejected' ? res.reason?.message || 'Fetch failed' : 'Empty response',
          };
        }
      }

      const sanitizedComps = comps.map(sanitizeComp).filter(Boolean);
      const { unitTopBuilds, champions, traits } = enrichAllData(
        sanitizedComps,
        augments,
        items,
        rawUnitTopBuilds,
        cd,
        extraRefs,
        extraCatalogs
      );
      const liveSetName = sourceStatuses.MetaTFT?.patch || cd?.latestSetName || 'TFTSet19';
      const currentSetComps = filterCurrentSetComps(sanitizedComps, liveSetName, champions);
      for (const name of Object.keys(sourceStatuses)) {
        sourceStatuses[name].count = currentSetComps.filter((c) => c.source === name).length;
      }

      const plannerCodes = extraRefs?.MetaTFT?.plannerCodes || {};
      const resolveUnitCode = (rawId, rawName, hintText) => {
        const sId = String(rawId || '').trim();
        const sName = String(rawName || '').trim();
        if (sId && plannerCodes[sId]) return plannerCodes[sId];
        const kId = normalizeLookupKey(sId);
        const kName = normalizeLookupKey(sName);
        if (kId === 'akali' || kName === 'akali') {
          if (/true\s*damage/i.test(hintText || '')) {
            return plannerCodes.akalitruedamage || '3ea';
          }
          return plannerCodes.akalikda || '3ec';
        }
        return (
          plannerCodes[kId] ||
          plannerCodes[kId.replace(/(?:19|18|17)$/, '')] ||
          plannerCodes[kName] ||
          plannerCodes[kName.replace(/(?:19|18|17)$/, '')] ||
          ''
        );
      };

      for (const ch of champions) {
        const code = resolveUnitCode(ch.id || ch.key, ch.name, ch.traits?.join(' '));
        if (code) ch.plannerCode = code;
      }

      const setKeyMatch = String(liveSetName || '').match(/TFTSet\d+(?:_Act\d+)?/i);
      const teamSetKey = setKeyMatch ? setKeyMatch[0].replace(/^tftset/i, 'TFTSet') : 'TFTSet19';
      const teamPrefix = teamSetKey === 'TFTSet13' || teamSetKey === 'TFTSet4_Act2' ? '01' : '02';
      const padToken = teamPrefix === '02' ? '000' : '00';

      for (const comp of currentSetComps) {
        const hint = `${comp.name || ''} ${(comp.traits || []).join(' ')}`;
        const sourceUnits =
          Array.isArray(comp.board) && comp.board.length > 0
            ? comp.board.map((u) => ({ id: u.championId, name: u.name }))
            : (comp.champions || []).map((name) => ({ id: '', name }));
        const codes = [];
        const seen = new Set();
        for (const u of sourceUnits) {
          const hex = resolveUnitCode(u.id, u.name, hint);
          if (!hex || seen.has(hex)) continue;
          seen.add(hex);
          codes.push(hex);
          if (codes.length >= 10) break;
        }
        if (codes.length > 0) {
          let teamCode = teamPrefix;
          for (let i = 0; i < 10; i++) {
            teamCode += codes[i] || padToken;
          }
          teamCode += teamSetKey;
          comp.teamCode = teamCode;
        }
      }

      const champIcons = {};
      const itemIcons = {};
      if (cd) {
        for (const [k, v] of Object.entries(cd.champions || {})) {
          if (v?.icon) champIcons[k] = { name: v.name, icon: v.icon, cost: v.cost, traits: v.traits };
        }
        for (const [k, v] of Object.entries(cd.items || {})) {
          if (v?.icon) itemIcons[k] = { name: v.name, icon: v.icon, composition: v.composition };
        }
      }

      this.snapshot = {
        schemaVersion: SCHEMA_VERSION,
        syncedAt: new Date().toISOString(),
        autoSyncMinutes: this.autoSyncMinutes,
        setName: liveSetName || 'TFT Live',
        sources: sourceStatuses,
        cdragon: {
          ok: Boolean(cd && !cd.error),
          setName: cd?.latestSetName || '',
          counts: cd?.counts || {},
          error: cd?.error || null,
        },
        comps: currentSetComps,
        augments,
        items,
        champions,
        traits,
        unitTopBuilds,
        catalog: {
          champions: champIcons,
          items: itemIcons,
        },
      };

      this.saveDiskCache(this.snapshot);
      this.emitUpdate();
      return this.snapshot;
    } finally {
      this.syncing = false;
    }
  }
}

const aggregator = new MetaAggregator();

module.exports = {
  aggregator,
  MetaAggregator,
  enrichCompDetails,
};
