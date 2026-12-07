import type { Lang } from '../i18n';
import type {
  AnalyzedMatch,
  AnalyzedMatchTrait,
  AnalyzedMatchUnit,
  ChampionInfo,
  EarnedBrickTitle,
  EarnedMetaTag,
  LpHistoryPoint,
  MetaTftProfileData,
  MetaTftProfileMatch,
  PlayerAnalyticsSummary,
  TraitInfo,
} from '../types';
import viDict from '../data/titles/vi.json';
import enDict from '../data/titles/en.json';

function normKey(s: string): string {
  return String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/^(da_|tft\d+_|tft_item_|tft_trait_|tft_)/i, '')
    .replace(/(19|18|17)$/, '')
    .replace(/[^a-z0-9]/g, '');
}

const COMPONENT_KEY_RE =
  /^(bfsword|recurvebow|needlesslylargerod|tearofthegoddess|chainvest|negatroncloak|giantsbelt|sparringgloves|spatula|fryingpan|component)/i;
const PURE_AD_RE = /(infinityedge|deathblade|lastwhisper|runaan|krakensfury|redbuff)/i;
const PURE_AP_RE = /(rabadon|archangel|jeweledgauntlet|arcanegauntlet|voidstaff|morello|nashor|bluebuff)/i;
const TANK_ITEM_RE =
  /(warmog|gargoyle|sunfire|bramble|ironwill|dragon|protectorsvow|frozenheart|spiritvisage|redemption|evenshroud|steadfast|nightharvester|fimbulwinter)/i;
const AD_ITEM_RE =
  /(infinityedge|deathblade|lastwhisper|runaan|krakensfury|redbuff|bloodthirster|sterak|edgeofnight|titansresolve|guinsoo|strikersflail|guardbreaker|giantslayer)/i;
const AP_ITEM_RE =
  /(rabadon|archangel|jeweledgauntlet|arcanegauntlet|voidstaff|morello|nashor|bluebuff|spearofshojin|hextechgunblade|crownguard|adaptivehelm|ionicspark)/i;

const SET19_BAND_TRAIT_RE =
  /(kda|pentakill|heartsteel|jazz|truedamage|8bit|hyperpop|oceansong|beachpop|rnb|virtuoso|codien|encore|dientiep|demonvision|rock|edgelord|biendo)/i;

export function formatRoundStage(lastRound: number): string {
  const r = Math.max(1, Math.round(lastRound || 1));
  if (r <= 4) return `1-${r}`;
  const stage = 2 + Math.floor((r - 5) / 7);
  const sub = 1 + ((r - 5) % 7);
  return `${stage}-${sub}`;
}

export function formatDuration(sec: number): string {
  const s = Math.max(0, Math.round(sec || 0));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

export function formatRelativeTime(tsMs: number, lang: Lang): string {
  if (!tsMs) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - tsMs) / 1000));
  if (diffSec < 60) return lang === 'vi' ? 'Vừa xong' : 'Just now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return lang === 'vi' ? `${mins} phút trước` : `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return lang === 'vi' ? `${hrs} giờ trước` : `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return lang === 'vi' ? `${days} ngày trước` : `${days}d ago`;
}

export function formatQueueLabel(queueId: number, lang: Lang): string {
  if (queueId === 1100) return lang === 'vi' ? 'Xếp Hạng' : 'Ranked';
  if (queueId === 1160) return lang === 'vi' ? 'Cặp Đôi' : 'Double Up';
  if (queueId === 1090) return lang === 'vi' ? 'Thường' : 'Normal';
  if (queueId === 1130) return 'Hyper Roll';
  return 'TFT';
}

export function formatTierShort(ratingText: string): string {
  const s = String(ratingText || '').trim().toUpperCase();
  const m = s.match(/^(IRON|BRONZE|SILVER|GOLD|PLATINUM|EMERALD|DIAMOND|MASTER|GRANDMASTER|CHALLENGER)(?:\s+(I|II|III|IV))?/);
  if (!m) return s.slice(0, 6);
  const abbr: Record<string, string> = {
    IRON: 'FE',
    BRONZE: 'B',
    SILVER: 'S',
    GOLD: 'G',
    PLATINUM: 'P',
    EMERALD: 'E',
    DIAMOND: 'D',
    MASTER: 'M',
    GRANDMASTER: 'GM',
    CHALLENGER: 'C',
  };
  return `${abbr[m[1]] || m[1].slice(0, 2)}${m[2] ? ` ${m[2]}` : ''}`;
}

function classifyUnitRole(ch: ChampionInfo | undefined): 'TANK' | 'AP' | 'AD' | 'FLEX' {
  const r = String(ch?.role || '').toLowerCase();
  if (/đỡ đòn|chống chịu|tank|warden|juggernaut|sentinel/.test(r)) return 'TANK';
  if (/phép|ap|caster|mage|sorcerer|enchanter/.test(r)) return 'AP';
  if (/vật lý|ad|marksman|xạ thủ|sát thủ|đấu sĩ|fighter|slayer/.test(r)) return 'AD';
  return 'FLEX';
}

export function analyzePlayerProfile(
  profile: MetaTftProfileData,
  options: {
    region: string;
    queueFilter: 'all' | '1090' | '1100' | '1160';
    lang: Lang;
    champions?: ChampionInfo[];
    traits?: TraitInfo[];
    itemsCatalog?: Record<string, { name: string; icon: string; composition: string[] }>;
  }
): PlayerAnalyticsSummary {
  const { region, queueFilter, lang, champions = [], traits = [], itemsCatalog = {} } = options;
  const dict = lang === 'vi' ? viDict : enDict;

  const champByKey = new Map<string, ChampionInfo>();
  for (const ch of champions) {
    if (ch.id) champByKey.set(normKey(ch.id), ch);
    if (ch.key) champByKey.set(normKey(ch.key), ch);
    if (ch.name) champByKey.set(normKey(ch.name), ch);
  }

  const traitByKey = new Map<string, TraitInfo>();
  for (const tr of traits) {
    if (tr.id) traitByKey.set(normKey(tr.id), tr);
    if (tr.key) traitByKey.set(normKey(tr.key), tr);
    if (tr.name) traitByKey.set(normKey(tr.name), tr);
  }

  const itemByKey = new Map<string, { name: string; icon: string; composition: string[] }>();
  for (const [k, v] of Object.entries(itemsCatalog)) {
    itemByKey.set(normKey(k), v);
    if (v?.name) itemByKey.set(normKey(v.name), v);
  }

  const allRawMatches = Array.isArray(profile.matches) ? profile.matches : [];
  const filteredRaw: MetaTftProfileMatch[] =
    queueFilter === 'all'
      ? allRawMatches
      : allRawMatches.filter((m) => String(m.queue_id || m.rating_queue_id || '') === queueFilter);

  const rankedMatchesChrono = allRawMatches
    .filter((m) => (m.queue_id === 1100 || m.rating_queue_id === 1100) && Number(m.summary?.player_rating_numeric || 0) > 0)
    .slice()
    .sort((a, b) => Number(a.match_timestamp || 0) - Number(b.match_timestamp || 0));

  const lpDeltaByMatchId = new Map<string, number>();
  for (let i = 0; i < rankedMatchesChrono.length; i++) {
    const cur = rankedMatchesChrono[i];
    const curLp = Number(cur.summary?.player_rating_numeric || 0);
    const nextMatch = rankedMatchesChrono[i + 1];
    const nextLp = nextMatch
      ? Number(nextMatch.summary?.player_rating_numeric || 0)
      : Number(profile.ranked?.rating_numeric || 0);
    if (curLp > 0 && nextLp > 0 && Math.abs(nextLp - curLp) <= 250) {
      lpDeltaByMatchId.set(cur.riot_match_id, nextLp - curLp);
    }
  }

  const lpHistory: LpHistoryPoint[] = rankedMatchesChrono.map((m) => {
    const d = new Date(Number(m.match_timestamp || 0));
    const lbl = d.toLocaleDateString(lang === 'vi' ? 'vi-VN' : 'en-US', { day: 'numeric', month: 'short' });
    return {
      label: lbl,
      ratingNumeric: Number(m.summary?.player_rating_numeric || 0),
      ratingText: String(m.summary?.player_rating || ''),
      timestamp: Number(m.match_timestamp || 0),
    };
  });
  if (
    profile.ranked?.rating_numeric &&
    (lpHistory.length === 0 || lpHistory[lpHistory.length - 1].ratingNumeric !== profile.ranked.rating_numeric)
  ) {
    const ts = profile.ranked.timestamp ? Date.parse(profile.ranked.timestamp) : Date.now();
    lpHistory.push({
      label: new Date(ts).toLocaleDateString(lang === 'vi' ? 'vi-VN' : 'en-US', { day: 'numeric', month: 'short' }),
      ratingNumeric: Number(profile.ranked.rating_numeric),
      ratingText: String(profile.ranked.rating_text || ''),
      timestamp: Number.isFinite(ts) ? ts : Date.now(),
    });
  }

  const recentSlice = filteredRaw.slice(0, 20);
  const titleAggMap = new Map<string, EarnedBrickTitle>();

  const bumpTitle = (id: keyof typeof viDict.brickTitles, list: EarnedBrickTitle[]) => {
    const meta = dict.brickTitles[id];
    if (!meta) return;
    if (!list.some((x) => x.id === id)) {
      list.push({
        id: meta.id,
        group: meta.group as EarnedBrickTitle['group'],
        tone: meta.tone as EarnedBrickTitle['tone'],
        badge: meta.badge,
        name: meta.name,
        quote: meta.quote,
        hint: meta.hint,
        count: 1,
      });
    }
    const prev = titleAggMap.get(id);
    if (prev) prev.count += 1;
    else {
      titleAggMap.set(id, {
        id: meta.id,
        group: meta.group as EarnedBrickTitle['group'],
        tone: meta.tone as EarnedBrickTitle['tone'],
        badge: meta.badge,
        name: meta.name,
        quote: meta.quote,
        hint: meta.hint,
        count: 1,
      });
    }
  };

  let totalItemsCount = 0;
  let tankItemsCount = 0;
  let adItemsCount = 0;
  let apItemsCount = 0;
  let lowGoldEndGames = 0;
  const traitFreq = new Map<string, number>();
  const oppDiffs: number[] = [];

  const analyzedMatches: AnalyzedMatch[] = recentSlice.map((m, mIdx) => {
    const sm = m.summary || {};
    const placement = Number(m.placement || 8);
    const level = Number(sm.level || 1);
    const lastRound = Number(sm.last_round || 1);
    const goldLeft = sm.gold_left != null ? Number(sm.gold_left) : null;
    const playersEliminated = Number(sm.players_eliminated || 0);
    const totalDamageToPlayers = Number(sm.total_damage_to_players || 0);
    const playerRating = String(sm.player_rating || '');
    const playerRatingNumeric = sm.player_rating_numeric != null ? Number(sm.player_rating_numeric) : null;

    if (playerRatingNumeric && m.avg_rating_numeric) {
      oppDiffs.push(Number(m.avg_rating_numeric) - playerRatingNumeric);
    }
    if (goldLeft !== null && goldLeft <= 3 && lastRound >= 24) {
      lowGoldEndGames += 1;
    }

    const units: AnalyzedMatchUnit[] = (sm.units || []).map((u) => {
      const ch = champByKey.get(normKey(u.character_id));
      const uRole = classifyUnitRole(ch);
      const uItems = (u.itemNames || []).map((rawIt) => {
        const itRef = itemByKey.get(normKey(rawIt));
        return {
          id: rawIt,
          name: itRef?.name || rawIt.replace(/^DA_/, ''),
          imageUrl: itRef?.icon || '',
        };
      });

      for (const it of uItems) {
        const nk = normKey(it.id);
        if (COMPONENT_KEY_RE.test(nk)) continue;
        totalItemsCount += 1;
        if (uRole === 'TANK' || TANK_ITEM_RE.test(nk)) {
          if (uRole === 'TANK') tankItemsCount += 1;
        }
        if (AD_ITEM_RE.test(nk)) adItemsCount += 1;
        if (AP_ITEM_RE.test(nk)) apItemsCount += 1;
      }

      return {
        id: u.character_id,
        name: ch?.name || u.character_id.replace(/^DA_(\d+_)?|19$/g, ''),
        cost: ch?.cost || 1,
        star: Number(u.tier || 1),
        imageUrl: ch?.imageUrl || '',
        unlockable: Boolean(ch?.unlockRule),
        items: uItems,
      };
    });

    // Resolve active traits from Riot strings ("DA_Prodigy19_4" or "DA_Amumu19_UniqueTrait_1")
    const resolvedTraits: AnalyzedMatchTrait[] = [];
    let hasHighTierTrait = false;
    let hasSet19Band = false;
    for (const rawTr of sm.traits || []) {
      const tm = String(rawTr).match(/^(.*)_(\d+)$/);
      const base = tm ? tm[1] : String(rawTr);
      const tierIdx = tm ? Number(tm[2]) : 1;
      const trInfo = traitByKey.get(normKey(base));
      if (!trInfo && /UniqueTrait/i.test(base)) {
        const prefix = base.replace(/_?UniqueTrait.*/i, '');
        const ch = champByKey.get(normKey(prefix));
        const uniqueName = ch?.traits.find((tn) => traitByKey.get(normKey(tn))?.isUnique);
        const uTr = uniqueName ? traitByKey.get(normKey(uniqueName)) : undefined;
        if (uTr) {
          resolvedTraits.push({ name: uTr.name, count: 1, imageUrl: uTr.imageUrl, style: 'unique' });
        }
        continue;
      }
      if (!trInfo) continue;
      if (SET19_BAND_TRAIT_RE.test(normKey(trInfo.name)) || SET19_BAND_TRAIT_RE.test(normKey(trInfo.id))) {
        hasSet19Band = true;
      }
      const lvlObj = trInfo.levels?.[Math.max(0, tierIdx - 1)] || trInfo.levels?.[0];
      const cnt = lvlObj?.count || tierIdx;
      const style = trInfo.isUnique ? 'unique' : lvlObj?.style || 'bronze';
      if (style === 'gold' || style === 'chromatic') hasHighTierTrait = true;
      resolvedTraits.push({ name: trInfo.name, count: cnt, imageUrl: trInfo.imageUrl, style });
      traitFreq.set(trInfo.name, (traitFreq.get(trInfo.name) || 0) + 1);
    }
    const styleRank: Record<string, number> = { chromatic: 5, gold: 4, silver: 3, bronze: 2, unique: 1 };
    resolvedTraits.sort((a, b) => (styleRank[b.style] || 0) - (styleRank[a.style] || 0) || b.count - a.count);

    // Evaluate per-match BrickComp titles
    const matchTitles: EarnedBrickTitle[] = [];
    if (goldLeft !== null && goldLeft >= 50 && placement >= 2) {
      bumpTitle('rich_corpse', matchTitles);
    }
    if ((level <= 6 && lastRound >= 26) || (goldLeft !== null && goldLeft <= 1 && lastRound >= 26 && placement >= 6)) {
      bumpTitle('d_key_addict', matchTitles);
    }
    const nextOlder = recentSlice[mIdx + 1];
    if (placement <= 2 && nextOlder && nextOlder.placement >= 6) {
      bumpTitle('rollercoaster', matchTitles);
    }
    if (placement >= 7 && lastRound <= 25) {
      bumpTitle('vip_spectator', matchTitles);
    }

    // Check Mason (mismatched AD/AP items) & Scrap & Solo Carry & Lottery
    let offRoleItems = 0;
    let looseComponents = 0;
    let fullThreeUnits = 0;
    let itemizedUnits = 0;
    let cheapNon3Star = 0;
    for (const u of units) {
      const ch = champByKey.get(normKey(u.id)) || champByKey.get(normKey(u.name));
      const role = classifyUnitRole(ch);
      let completedOnUnit = 0;
      for (const it of u.items) {
        const nk = normKey(it.id);
        const catIt = itemByKey.get(nk);
        const isBaseComp =
          COMPONENT_KEY_RE.test(nk) ||
          (catIt && Array.isArray(catIt.composition) && catIt.composition.length === 0 && !/emblem|radiant|artifact/i.test(nk) && it.name.length <= 22 && COMPONENT_KEY_RE.test(nk));
        if (isBaseComp) {
          looseComponents += 1;
        } else {
          completedOnUnit += 1;
        }
        if (role === 'AP' && PURE_AD_RE.test(nk)) offRoleItems += 1;
        if (role === 'AD' && PURE_AP_RE.test(nk)) offRoleItems += 1;
      }
      if (u.items.length > 0) itemizedUnits += 1;
      if (completedOnUnit >= 3) fullThreeUnits += 1;
      if (u.cost <= 2 && u.star < 3) cheapNon3Star += 1;
    }
    if (offRoleItems >= 2) {
      bumpTitle('true_mason', matchTitles);
    }
    if (looseComponents >= 2) {
      bumpTitle('scrap_warehouse', matchTitles);
    }
    if (units.length >= 6 && fullThreeUnits === 1 && itemizedUnits <= 2) {
      bumpTitle('solo_carry', matchTitles);
    }
    if (lastRound >= 26 && cheapNon3Star >= 4) {
      bumpTitle('lottery_seller', matchTitles);
    }
    if (playersEliminated >= 4) {
      bumpTitle('bouncer_assassin', matchTitles);
    } else if (placement <= 4 && playersEliminated === 0 && goldLeft !== null) {
      bumpTitle('friendly_peacemaker', matchTitles);
    }
    if (resolvedTraits.length >= 7 && !hasHighTierTrait) {
      bumpTitle('trait_encyclopedia', matchTitles);
    }
    if (placement >= 7 && hasSet19Band) {
      bumpTitle('broken_concert', matchTitles);
    }

    // Match Brick Score (0-100%)
    let mBrick = ((placement - 1) / 7) * 62;
    if (placement >= 5) mBrick += 12;
    if (goldLeft !== null && goldLeft >= 50 && placement >= 4) mBrick += 12;
    if (offRoleItems >= 2) mBrick += 10;
    if (looseComponents >= 2) mBrick += 8;
    if (placement >= 7 && lastRound <= 25) mBrick += 12;
    if (placement === 1) mBrick -= 14;
    if (playersEliminated >= 4) mBrick -= 8;
    const brickScore = Math.max(0, Math.min(100, Math.round(mBrick)));

    return {
      id: m.riot_match_id,
      placement,
      queueId: Number(m.queue_id || 1100),
      queueLabel: formatQueueLabel(Number(m.queue_id || 1100), lang),
      timestamp: Number(m.match_timestamp || 0),
      relativeTime: formatRelativeTime(Number(m.match_timestamp || 0), lang),
      durationSec: Number(m.game_duration || sm.time_eliminated || 0),
      durationLabel: formatDuration(Number(m.game_duration || sm.time_eliminated || 0)),
      stageLabel: formatRoundStage(lastRound),
      lastRound,
      level,
      goldLeft,
      playersEliminated,
      totalDamageToPlayers,
      playerRating,
      playerRatingNumeric,
      lpDelta: lpDeltaByMatchId.get(m.riot_match_id) ?? null,
      units,
      traits: resolvedTraits,
      matchTitles,
      brickScore,
    };
  });

  if (lowGoldEndGames >= 3 && !titleAggMap.has('d_key_addict')) {
    const list: EarnedBrickTitle[] = [];
    bumpTitle('d_key_addict', list);
  }

  const totalGames = analyzedMatches.length;
  const placementHist = [0, 0, 0, 0, 0, 0, 0, 0];
  let sumPlace = 0;
  let wins = 0;
  let top4Count = 0;
  for (const am of analyzedMatches) {
    const p = Math.max(1, Math.min(8, am.placement));
    placementHist[p - 1] += 1;
    sumPlace += p;
    if (p === 1) wins += 1;
    if (p <= 4) top4Count += 1;
  }
  const avgPlace = totalGames > 0 ? Number((sumPlace / totalGames).toFixed(2)) : 0;
  const top4Rate = totalGames > 0 ? Number(((top4Count / totalGames) * 100).toFixed(1)) : 0;
  const winRate = totalGames > 0 ? Number(((wins / totalGames) * 100).toFixed(1)) : 0;

  // Playstyle Sliders (0-100)
  // 1) Flex vs Forcer via overlap of top 3 traits/carries across consecutive games
  let overlapSum = 0;
  let overlapPairs = 0;
  for (let i = 0; i < analyzedMatches.length - 1; i++) {
    const a = new Set(analyzedMatches[i].units.filter((u) => u.items.length > 0).map((u) => normKey(u.id)));
    const b = new Set(analyzedMatches[i + 1].units.filter((u) => u.items.length > 0).map((u) => normKey(u.id)));
    if (a.size > 0 && b.size > 0) {
      let inter = 0;
      for (const k of a) if (b.has(k)) inter++;
      overlapSum += inter / Math.max(a.size, b.size);
      overlapPairs++;
    }
  }
  const flexVsForcer = overlapPairs > 0 ? Math.min(100, Math.round((overlapSum / overlapPairs) * 140)) : 50;
  const tankPct = totalItemsCount > 0 ? Math.round((tankItemsCount / totalItemsCount) * 100) : 33;
  // Center around 30% tank items -> slider near 45-55; higher tankPct -> toward Tank (left = 0)
  const tankVsDamage = Math.max(5, Math.min(95, Math.round(100 - tankPct * 1.45)));
  const offTotal = adItemsCount + apItemsCount;
  const adVsAp = offTotal > 0 ? Math.round((apItemsCount / offTotal) * 100) : 50;

  // Compute MetaTFT-style Player Tags
  const metaTags: EarnedMetaTag[] = [];
  const pushTag = (id: keyof typeof viDict.metaTags, vars: Record<string, string | number> = {}) => {
    const tpl = dict.metaTags[id];
    if (!tpl) return;
    let name = tpl.name;
    let desc = tpl.desc;
    for (const [k, v] of Object.entries(vars)) {
      name = name.replaceAll(`{${k}}`, String(v));
      desc = desc.replaceAll(`{${k}}`, String(v));
    }
    metaTags.push({ id: tpl.id, tone: tpl.tone, name, desc });
  };

  if (totalGames >= 2) {
    const topTrait = [...traitFreq.entries()].sort((a, b) => b[1] - a[1])[0];
    if (topTrait && topTrait[1] >= Math.max(2, Math.floor(totalGames * 0.2))) {
      pushTag('trait_enjoyer', { trait: topTrait[0], count: topTrait[1] });
    }
    if (tankPct >= 28) pushTag('strong_frontline', { percent: tankPct });
    else if (totalItemsCount >= 8 && tankPct <= 14) pushTag('weak_frontline', { percent: tankPct });

    // Chain Wins / Chain Losses
    let afterTop4 = 0;
    let afterTop4Hit = 0;
    let afterBot4 = 0;
    let afterBot4Hit = 0;
    for (let i = analyzedMatches.length - 1; i > 0; i--) {
      const older = analyzedMatches[i];
      const newer = analyzedMatches[i - 1];
      if (older.placement <= 4) {
        afterTop4++;
        if (newer.placement <= 4) afterTop4Hit++;
      } else {
        afterBot4++;
        if (newer.placement >= 5) afterBot4Hit++;
      }
    }
    if (afterTop4 >= 3 && afterTop4Hit / afterTop4 >= 0.65) {
      pushTag('chain_wins', { percent: Math.round((afterTop4Hit / afterTop4) * 100) });
    } else if (afterBot4 >= 3 && afterBot4Hit / afterBot4 >= 0.65) {
      pushTag('chain_losses');
    }

    if (wins >= Math.max(2, Math.ceil(totalGames * 0.2))) {
      pushTag('winner', { wins, total: totalGames });
    }
    const last5 = analyzedMatches.slice(0, 5);
    const top4Last5 = last5.filter((x) => x.placement <= 4).length;
    if (last5.length >= 4 && top4Last5 >= 4) {
      pushTag('hot_streak', { top4: top4Last5 });
    } else if (last5.length >= 4 && last5.length - top4Last5 >= 4) {
      pushTag('cold_streak', { bot4: last5.length - top4Last5 });
    }

    if (offTotal >= 6) {
      const apPct = Math.round((apItemsCount / offTotal) * 100);
      if (apPct >= 62) pushTag('prefers_ap', { percent: apPct });
      else if (100 - apPct >= 62) pushTag('prefers_ad', { percent: 100 - apPct });
    }

    if (flexVsForcer >= 65) pushTag('forcer');
    else if (flexVsForcer <= 35) pushTag('flexible');

    if (oppDiffs.length >= 3) {
      const avgDiff = Math.round(oppDiffs.reduce((s, x) => s + x, 0) / oppDiffs.length);
      if (avgDiff <= -60) pushTag('bad_mmr', { diff: Math.abs(avgDiff) });
      else if (avgDiff >= 60) pushTag('good_mmr', { diff: avgDiff });
    }

    const foil = analyzedMatches.filter((x) => x.placement === 1 || x.placement >= 7).length;
    if (totalGames >= 5 && foil / totalGames >= 0.5 && wins >= 1) {
      pushTag('first_or_last', { count: foil });
    }
  }

  // Overall Brick Meter (0-100%)
  const bot4Rate = totalGames > 0 ? (totalGames - top4Count) / totalGames : 0;
  let brickScore =
    totalGames > 0
      ? Math.round(((avgPlace - 1) / 7) * 52 + bot4Rate * 28 + Math.min(24, titleAggMap.size * 5) - (wins / totalGames) * 14)
      : 0;
  brickScore = Math.max(0, Math.min(100, brickScore));
  const tierFound =
    dict.brickTiers.find((tr) => brickScore >= tr.min && brickScore <= tr.max) || dict.brickTiers[0];

  const sortedTitles = [...titleAggMap.values()].sort((a, b) => b.count - a.count);

  return {
    riotId: String(profile.summoner?.riot_id || ''),
    region: String(profile.summoner?.summoner_region || region).toUpperCase(),
    profileIconId: Number(profile.summoner?.profile_icon_id || 29),
    rankText: String(profile.ranked?.rating_text || (lang === 'vi' ? 'Chưa Xếp Hạng' : 'Unranked')),
    ratingNumeric: Number(profile.ranked?.rating_numeric || 0),
    peakRankText: String(profile.ranked?.peak_rating || ''),
    totalGames,
    avgPlace,
    top4Count,
    top4Rate,
    wins,
    winRate,
    placementHist,
    last20Placements: analyzedMatches.slice(0, 20).map((m) => m.placement),
    last10Placements: analyzedMatches.slice(0, 10).map((m) => m.placement),
    lpHistory,
    playstyle: {
      flexVsForcer,
      tankVsDamage,
      adVsAp,
    },
    brickScore,
    brickTier: { label: tierFound.label, verdict: tierFound.verdict },
    brickTitles: sortedTitles,
    metaTags: metaTags.slice(0, 8),
    matches: analyzedMatches,
  };
}
