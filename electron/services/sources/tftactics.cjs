// electron/services/sources/tftactics.cjs
'use strict';

const cheerio = require('cheerio');

const URL = 'https://tftactics.gg/tierlist/team-comps/';

async function fetchTftactics() {
  const res = await fetch(URL, {
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      Accept: 'text/html,application/xhtml+xml',
    },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`TFTactics HTTP ${res.status}`);
  const html = await res.text();
  const $ = cheerio.load(html);

  const comps = [];
  $('.team-portrait').each((idx, el) => {
    const card = $(el);
    const rank = card.find('.team-rank').first().text().trim() || 'A';
    const rawPlaystyle = card.find('.team-playstyle').first().text().trim() || 'Chuẩn';
    const playstyle = rawPlaystyle.replace(/Slow Roll\s*\((\d+)\)/i, 'Reroll (Cấp $1)');

    const nameEl = card.find('.team-name-elipsis').first().clone();
    nameEl.find('.team-name-extra').remove();
    const name = nameEl.text().trim() || `TFTactics Comp #${idx + 1}`;

    const champions = [];
    const board = [];
    const allItems = new Set();

    card.find('.team-characters > a.characters-item').each((cIdx, chEl) => {
      const ch = $(chEl);
      const chName = ch.find('.team-character-name').text().trim() || ch.find('img.character-icon').attr('alt') || '';
      const chImg = ch.find('.character-wrapper > img.character-icon').first().attr('src') || '';
      if (!chName) return;
      champions.push(chName);

      const unitItems = [];
      ch.find('.character-items img.character-icon').each((_, itEl) => {
        const itName = $(itEl).attr('alt') || '';
        const itImg = $(itEl).attr('src') || '';
        if (itName) {
          allItems.add(itName);
          unitItems.push({ id: itName, name: itName, imageUrl: itImg });
        }
      });

      const isFront = unitItems.length === 0 || /Warmog|Gargoyle|Sunfire|Bramble|Dragon|Steadfast|Crownguard|Ionic|Adaptive/i.test(unitItems.map((i) => i.name).join(' '));
      board.push({
        championId: chName,
        name: chName,
        starLevel: playstyle.toLowerCase().includes('slow roll') && cIdx < 2 ? 3 : 2,
        cost: 0,
        row: isFront ? (cIdx % 2 === 0 ? 0 : 1) : 3,
        col: cIdx % 7,
        imageUrl: chImg,
        items: unitItems,
      });
    });

    if (champions.length > 0) {
      comps.push({
        id: `tt-${idx}-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
        source: 'TFTactics',
        name,
        patch: 'Live',
        tier: rank.toUpperCase(),
        playstyle,
        levelPlan: playstyle,
        difficulty: '',
        damageType: '',
        avgPlace: null,
        top4Rate: null,
        winRate: null,
        pickRate: null,
        style: `${playstyle} • ${champions.length} tướng`,
        guide: `Tướng chính: ${champions.join(', ')}. Trang bị ưu tiên: ${[...allItems].join(', ') || 'Linh hoạt'}.`,
        conditions: '',
        champions,
        carries: board.filter((u) => u.items.length > 0).map((u) => u.name).slice(0, 3),
        traits: [],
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
      });
    }
  });

  return {
    source: 'TFTactics',
    ok: comps.length > 0,
    fetchedAt: new Date().toISOString(),
    comps,
    augments: [],
    items: [],
  };
}

module.exports = { fetchTftactics };
