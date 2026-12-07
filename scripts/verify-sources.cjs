// scripts/verify-sources.cjs
'use strict';

const assert = require('node:assert');
const { aggregator } = require('../electron/services/metaAggregator.cjs');
const { startLocalApiServer, stopLocalApiServer } = require('../electron/services/localApiServer.cjs');
const { matchAugmentName } = require('../electron/services/augmentScanner.cjs');

async function main() {
  console.log('1) Syncing live TFT data from CoachingTFT, MetaTFT, TFTactics, LoLChess, and CommunityDragon...');
  const snap = await aggregator.syncNow();

  console.log('Set:', snap.setName);
  console.log('CDragon counts:', snap.cdragon?.counts || {});
  for (const [name, st] of Object.entries(snap.sources)) {
    console.log(`  - ${name}: ok=${st.ok} comps=${st.count} augs=${st.augments} items=${st.items} err=${st.error || 'none'}`);
  }
  console.log(`Total aggregated: ${snap.comps.length} comps, ${snap.augments.length} augments, ${snap.items.length} items`);

  const okSources = Object.values(snap.sources).filter((s) => s.ok && s.count > 0).length;
  assert(okSources >= 3, `Expected at least 3 live sources to succeed, got ${okSources}`);
  assert(snap.comps.length >= 100, `Expected >= 100 total comps, got ${snap.comps.length}`);

  const oldSetComps = snap.comps.filter((c) => /^(?:17|18)(?:\.|$)/.test(String(c.patch || '').trim()));
  assert.strictEqual(oldSetComps.length, 0, `Old-set comps leaked: ${oldSetComps.slice(0, 5).map((c) => `${c.source}:${c.patch}:${c.name}`).join(', ')}`);

  const ctComps = snap.comps.filter((c) => c.source === 'CoachingTFT');
  assert(ctComps.length >= 15 && ctComps.every((c) => String(c.patch || '').startsWith('19')), `Expected Set 19 CoachingTFT comps, got ${ctComps.length}`);

  const metaSComps = snap.comps.filter((c) => c.source === 'MetaTFT' && c.tier === 'S');
  assert(metaSComps.length >= 5, `Expected >= 5 MetaTFT Tier S comps, got ${metaSComps.length}`);
  assert(metaSComps[0].winRate != null && metaSComps[0].top4Rate != null, 'Expected MetaTFT Tier S comp to include winRate and top4Rate');
  console.log(`Set 19 & MetaTFT Tier S check passed: CoachingTFT=${ctComps.length}, MetaTFT_S=${metaSComps.length} (top: ${metaSComps[0].name} avg=${metaSComps[0].avgPlace} win=${metaSComps[0].winRate}%)`);

  // Verify portrait coverage across ALL comps
  let totalBoardUnits = 0;
  let unitsWithImage = 0;
  const missingUnits = new Set();
  for (const c of snap.comps) {
    for (const u of c.board || []) {
      totalBoardUnits++;
      if (u.imageUrl && u.imageUrl.startsWith('http')) {
        unitsWithImage++;
      } else {
        missingUnits.add(`${c.source}:${u.name}`);
      }
    }
  }
  const portraitPct = totalBoardUnits > 0 ? ((unitsWithImage / totalBoardUnits) * 100).toFixed(1) : '0';
  console.log(`Portrait coverage: ${unitsWithImage}/${totalBoardUnits} (${portraitPct}%)`);
  if (missingUnits.size > 0) {
    console.log('Missing portraits sample:', [...missingUnits].slice(0, 10));
  }
  assert(Number(portraitPct) >= 95, `Expected >=95% champion portrait coverage, got ${portraitPct}%`);

  // Verify zero raw English standard item names leaked in comps
  const forbiddenEnItems = [
    'Bloodthirster',
    'Edge Of Night',
    'Titans Resolve',
    'Deathblade',
    'Infinity Edge',
    'Dragons Claw',
    'Spirit Visage',
    'Warmogs Armor',
    'Gargoyle Stoneplate',
    'Hand Of Justice',
  ];
  const leakedItems = [];
  for (const c of snap.comps) {
    const bag = [
      ...(c.items || []),
      ...(c.itemPriorities || []),
      ...(c.carryBuilds || []).flatMap((b) => b.items || []),
    ];
    for (const it of bag) {
      if (forbiddenEnItems.includes(it)) {
        leakedItems.push(`${c.source}:${c.name}:${it}`);
      }
    }
  }
  assert.strictEqual(leakedItems.length, 0, `Untranslated English items found: ${leakedItems.slice(0, 5).join(', ')}`);
  console.log('Vietnamese item translation verified (0 untranslated core English item names)');

  // Verify visual carryBuilds, unitTopBuilds, unlockRules, and augment fuzzy matching
  const topBuildsCount = Object.keys(snap.unitTopBuilds || {}).length;
  assert(topBuildsCount >= 50, `Expected >= 50 champions in unitTopBuilds, got ${topBuildsCount}`);
  const sampleMeta = snap.comps.find((c) => c.source === 'MetaTFT' && (c.carryBuilds || []).length > 0);
  assert(sampleMeta, 'Expected MetaTFT comp with carryBuilds');
  assert(sampleMeta.carryBuilds[0].championImageUrl, 'Expected carryBuilds[0].championImageUrl');
  assert(sampleMeta.carryBuilds[0].itemIcons?.some((i) => i.imageUrl), 'Expected carryBuilds itemIcons with imageUrl');

  // Verify reloading from disk cache preserves championImageUrl & itemIcons
  const reloaded = aggregator.loadDiskCache();
  const reloadedMeta = (reloaded?.comps || []).find((c) => c.id === sampleMeta.id);
  assert(reloadedMeta?.carryBuilds?.[0]?.championImageUrl, 'Disk cache reload stripped carryBuilds.championImageUrl!');
  assert(reloadedMeta?.carryBuilds?.[0]?.itemIcons?.some((i) => i.imageUrl), 'Disk cache reload stripped carryBuilds.itemIcons!');
  assert(reloadedMeta?.itemPriorityIcons?.some((i) => i.imageUrl), 'Disk cache reload stripped itemPriorityIcons!');

  const compsWithUnlock = snap.comps.filter((c) => (c.unlockRules || []).length > 0).length;
  assert(compsWithUnlock >= 20, `Expected >= 20 comps with Set 19 unlockRules, got ${compsWithUnlock}`);

  const m1 = matchAugmentName('Ngee Chi Mong', snap.augments);
  const m2 = matchAugmentName('Riu Khüc Dinh', snap.augments);
  const m3 = matchAugmentName('Cuöc Vién Chinh', snap.augments);
  assert(m1 && m1.rank, 'Failed fuzzy match for Ngee Chi Mong');
  assert(m2 && m2.rank, 'Failed fuzzy match for Riu Khüc Dinh');
  assert(m3 && m3.rank, 'Failed fuzzy match for Cuöc Vién Chinh');
  console.log(`Visual builds (${topBuildsCount} champs), unlockRules (${compsWithUnlock} comps), & live-screenshot OCR matcher verified:`, {
    m1: `${m1.matchedName} [${m1.rank}]`,
    m2: `${m2.matchedName} [${m2.rank}]`,
    m3: `${m3.matchedName} [${m3.rank}]`,
  });

  // Verify clean Vietnamese comp naming across MetaTFT, OP.GG, TFTactics, and LoLChess
  assert(snap.sources['OP.GG']?.ok && snap.sources['OP.GG']?.count >= 20, `Expected OP.GG >= 20 comps, got ${snap.sources['OP.GG']?.count}`);
  const badNameRe = /(?<!\/)\bDA\b|DA_|Trickshots|Ocean Song|Mosher|Bodyguard|Glitter Bomb|Virtuosos|Choreographer\b/i;
  const badNamedComps = snap.comps.filter((c) => badNameRe.test(c.name)).map((c) => `${c.source}:${c.name}`);
  assert.strictEqual(badNamedComps.length, 0, `Unclean comp names found: ${badNamedComps.slice(0, 6).join(', ')}`);
  console.log('Sample OP.GG VI names:', snap.comps.filter((c) => c.source === 'OP.GG').slice(0, 6).map((c) => c.name));
  console.log('Sample MetaTFT VI names:', snap.comps.filter((c) => c.source === 'MetaTFT').slice(0, 6).map((c) => c.name));
  console.log('Sample TFTactics VI names:', snap.comps.filter((c) => c.source === 'TFTactics').slice(0, 6).map((c) => c.name));

  // Verify Set 19 champions & traits catalog
  const champsList = snap.champions || [];
  const traitsList = snap.traits || [];
  assert(champsList.length >= 80, `Expected >= 80 Set 19 champions, got ${champsList.length}`);
  const champsWithSkill = champsList.filter((c) => c.skill?.name && c.skill?.desc).length;
  const skillPct = ((champsWithSkill / champsList.length) * 100).toFixed(1);
  assert(Number(skillPct) >= 95, `Expected >=95% champions with skill desc, got ${skillPct}%`);
  const leakedTokens = [];
  for (const c of champsList) {
    if (/%i:|<br/i.test(c.skill?.desc || '')) leakedTokens.push(`champ:${c.name}`);
  }
  for (const tr of traitsList) {
    if (/%i:|<br/i.test(tr.desc || '')) leakedTokens.push(`trait:${tr.name}`);
    for (const lv of tr.levels || []) {
      if (/%i:|<br/i.test(lv.desc || '')) leakedTokens.push(`traitLv:${tr.name}`);
    }
  }
  assert.strictEqual(leakedTokens.length, 0, `Raw %i: or <br> leaked in descriptions: ${leakedTokens.slice(0, 6).join(', ')}`);
  const unlockableChamps = champsList.filter((c) => c.unlockRule?.vi);
  assert(unlockableChamps.length >= 25, `Expected >= 25 unlockable Set 19 champions, got ${unlockableChamps.length}`);
  for (const mustName of ['Alune', 'Rakan', 'Zac']) {
    const found = unlockableChamps.find((c) => c.name.toLowerCase() === mustName.toLowerCase());
    assert(found && found.unlockRule?.vi, `Expected unlockable champion ${mustName} with VI unlockRule`);
  }
  assert(traitsList.length >= 30, `Expected >= 30 Set 19 traits, got ${traitsList.length}`);
  const traitsWithChamps = traitsList.filter((tr) => (tr.champions || []).length > 0).length;
  assert(traitsWithChamps >= 25, `Expected >= 25 traits linked to champions, got ${traitsWithChamps}`);
  assert((reloaded?.champions || []).length === champsList.length, 'Disk cache reload lost champions list!');
  assert((reloaded?.traits || []).length === traitsList.length, 'Disk cache reload lost traits list!');
  console.log(
    `Champions & Traits verified: ${champsList.length} champs (${skillPct}% skills, ${unlockableChamps.length} unlockable), ${traitsList.length} traits (${traitsWithChamps} with units), 0 raw %i:/<br> leaks`
  );

  const { normalizeLookupKey } = require('../electron/services/viTranslator.cjs');

  // Verify 0 raw @...@ / <TFTCurveTable / %i: tokens in augments & traits, high augment icon+desc coverage, and 0 unrecognized comp traits
  const augs = snap.augments || [];
  const badAugTokens = augs.filter((a) => /@[^@\s]+@|<TFTCurveTable|%i:|<br/i.test(a.desc || ''));
  assert.strictEqual(badAugTokens.length, 0, `Raw template tokens leaked in augments: ${badAugTokens.slice(0, 5).map((a) => a.name).join(', ')}`);
  const richAugs = augs.filter((a) => Boolean(a.imageUrl && a.desc)).length;
  const augRichPct = augs.length > 0 ? ((richAugs / augs.length) * 100).toFixed(1) : '0';
  console.log(`Augment icon+desc coverage: ${richAugs}/${augs.length} (${augRichPct}%)`);
  assert(Number(augRichPct) >= 90, `Expected >= 90% augments with both icon & desc, got ${augRichPct}%`);

  const traitKeySet = new Set();
  for (const tr of traitsList) {
    assert(tr.imageUrl, `Trait missing imageUrl: ${tr.name}`);
    assert(tr.desc || (tr.levels && tr.levels.length > 0), `Trait missing desc & levels: ${tr.name}`);
    traitKeySet.add(normalizeLookupKey(tr.name));
    if (tr.key) traitKeySet.add(normalizeLookupKey(tr.key));
    if (tr.id) traitKeySet.add(normalizeLookupKey(tr.id));
  }
  const badCompTraits = [];
  for (const c of snap.comps) {
    for (const rawTr of c.traits || []) {
      const m = String(rawTr).match(/^(.*?)\s+(\d+)$/);
      const trName = m ? m[1] : String(rawTr);
      const k = normalizeLookupKey(trName).replace(/(19|18|17)$/, '');
      if (!traitKeySet.has(k)) {
        badCompTraits.push(`${c.source}:${c.name}:${rawTr}`);
      }
    }
  }
  assert.strictEqual(badCompTraits.length, 0, `Unrecognized comp.traits missing from snap.traits: ${badCompTraits.slice(0, 8).join(', ')}`);
  console.log(`Traits integrity verified: 0 unrecognized comp.traits across ${snap.comps.length} comps, 0 raw @token@ leaks in augments`);

  const badTeamCodes = [];
  for (const c of snap.comps) {
    if (!c.teamCode || !/^02([0-9a-f]{3}){10}TFTSet\d+$/.test(c.teamCode)) {
      badTeamCodes.push(`${c.source}:${c.name}:${c.teamCode || 'MISSING'}`);
    }
  }
  assert.strictEqual(badTeamCodes.length, 0, `Invalid or missing teamCode: ${badTeamCodes.slice(0, 6).join(', ')}`);
  console.log(`Team Planner codes verified: ${snap.comps.length}/${snap.comps.length} valid (sample: ${metaSComps[0]?.name} -> ${metaSComps[0]?.teamCode})`);

  console.log('2) Verifying local API server endpoints...');
  await startLocalApiServer(47822);
  try {
    for (const route of ['/api/meta', '/api/compliance', '/api/live-game', '/api/journal']) {
      const res = await fetch(`http://127.0.0.1:47822${route}`);
      assert.strictEqual(res.status, 200, `${route} returned ${res.status}`);
      console.log(`  - GET ${route} -> 200 OK`);
    }
    const overlayRes = await fetch('http://127.0.0.1:47822/api/meta?overlay=1');
    const overlayJson = await overlayRes.json();
    const leakedWinrate = (overlayJson.augments || []).some((a) => 'winRate' in a || 'avgPlace' in a);
    assert.strictEqual(leakedWinrate, false, 'Overlay payload leaked raw augment winrates!');
    assert((overlayJson.champions || []).length >= 80, 'Overlay payload missing champions for Alt tooltip!');
    assert((overlayJson.traits || []).length >= 30, 'Overlay payload missing traits!');
    console.log('  - Overlay Riot-compliance sanitization verified (0 raw winrates exposed, champions & traits preserved)');

    const sampleCid = metaSComps[0]?.clusterId;
    const sampleGrp = metaSComps[0]?.metaClusterGroup || '';
    if (sampleCid) {
      const detRes = await fetch(
        `http://127.0.0.1:47822/api/comp-details?cluster=${encodeURIComponent(sampleCid)}&clusterGroup=${encodeURIComponent(sampleGrp)}`
      );
      assert.strictEqual(detRes.status, 200, `GET /api/comp-details returned ${detRes.status}`);
      const detJson = await detRes.json();
      assert((detJson.unitStats || []).length >= 5, 'Expected unitStats populated');
      assert((detJson.itemStats || []).length >= 5, 'Expected itemStats populated');
      assert((detJson.builds || []).length >= 3, 'Expected builds populated');
      assert((detJson.traitStats || []).length >= 3, 'Expected traitStats populated');
      assert((detJson.playerCounts || []).length >= 3, 'Expected playerCounts populated');
      assert((detJson.trends || []).length >= 2, 'Expected trends populated');
      assert((detJson.ranks || []).length >= 5, 'Expected ranks populated');
      assert(
        (detJson.counters?.favorable || []).length > 0 || (detJson.counters?.unfavorable || []).length > 0,
        'Expected counters populated'
      );
      assert(Array.isArray(metaSComps[0].placementDist) && metaSComps[0].placementDist.length === 8, 'Expected placementDist on MetaTFT comp');
      console.log(
        `  - MetaTFT comp-details verified: unitStats=${detJson.unitStats.length}, itemStats=${detJson.itemStats.length}, builds=${detJson.builds.length}, traitStats=${detJson.traitStats.length}, counters=${(detJson.counters?.favorable?.length || 0) + (detJson.counters?.unfavorable?.length || 0)}`
      );
    }

    const profRes = await fetch(
      'http://127.0.0.1:47822/api/profile?region=VN2&name=You%20See%20You%20See&tag=1601'
    );
    assert.strictEqual(profRes.status, 200, `GET /api/profile returned ${profRes.status}`);
    const profJson = await profRes.json();
    const profMatches = profJson.matches || [];
    assert(profMatches.length > 0, 'Expected Riot profile matches > 0');
    const enrichedGold = profMatches.filter((m) => m.summary && m.summary.gold_left != null).length;
    assert(enrichedGold > 0, 'Expected match_data_url enrichment to populate summary.gold_left');
    console.log(
      `  - Riot profile lookup verified: ${profJson.summoner?.riot_id} (${profMatches.length} matches, ${enrichedGold} gold_left enriched)`
    );
  } finally {
    await stopLocalApiServer();
  }

  console.log('ALL VERIFICATION CHECKS PASSED');
}

main().catch((err) => {
  console.error('VERIFY FAILED:', err);
  process.exit(1);
});
