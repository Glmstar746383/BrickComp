import React, { useMemo, useState } from 'react';
import { BAG_SIZES, LEVELING_CURVES, SHOP_ODDS } from '../data/tftStatic';
import type { UnifiedComp } from '../types';
import { TRANSLATIONS, type Lang } from '../i18n';

interface ToolsViewProps {
  pinnedComp: UnifiedComp | null;
  comps: UnifiedComp[];
  lang: Lang;
}

export const ToolsView: React.FC<ToolsViewProps> = ({ pinnedComp, comps, lang }) => {
  const t = TRANSLATIONS[lang].tools;
  const [selectedId, setSelectedId] = useState(pinnedComp?.id || '');
  const [gold, setGold] = useState(32);
  const [streak, setStreak] = useState(3);
  const [winNext, setWinNext] = useState(true);

  const comp = useMemo(
    () => comps.find((c) => c.id === selectedId) || pinnedComp || comps[0] || null,
    [comps, selectedId, pinnedComp]
  );

  const balance = useMemo(() => {
    if (!comp) return null;
    const allItems = [...comp.items, ...comp.board.flatMap((u) => u.items.map((i) => i.name))].join(' ').toLowerCase();
    const frontline = comp.board.filter((u) => u.row <= 1).length;
    const backline = comp.board.filter((u) => u.row >= 2).length;
    const hasAntiHeal = /sunfire|morello|red buff|giáp lửa|quỷ thư|bùa đỏ/i.test(allItems);
    const hasShred = /spark|void|shred|nỏ sét|trượng hư vô/i.test(allItems);
    const hasSunder = /last whisper|evenshroud|cung xanh|giáp vai/i.test(allItems);
    const adItems = (allItems.match(/infinity|deathblade|giant|last whisper|guinsoo|bloodthirster|vô cực|kiếm tử thần/g) || []).length;
    const apItems = (allItems.match(/rabadon|jeweled|archangel|shojin|blue buff|morello|mũ phù thủy|găng bảo thạch|shojin/g) || []).length;
    return { frontline, backline, hasAntiHeal, hasShred, hasSunder, adItems, apItems };
  }, [comp]);

  const ecoResult = useMemo(() => {
    const base = 5;
    const interest = Math.min(5, Math.floor(Math.max(0, gold) / 10));
    const streakBonus = streak >= 6 ? 3 : streak >= 4 ? 2 : streak >= 2 ? 1 : 0;
    const winBonus = winNext ? 1 : 0;
    const totalIncome = base + interest + streakBonus + winBonus;
    return { base, interest, streakBonus, winBonus, totalIncome, nextGold: gold + totalIncome };
  }, [gold, streak, winNext]);

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, height: '100%', overflowY: 'auto' }}>
      {/* Team Balance Analyzer */}
      <div style={{ background: '#131822', borderRadius: 12, padding: 14, border: '1px solid rgba(200,170,110,0.2)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, gap: 8 }}>
          <h3 style={{ margin: 0, fontSize: 15, color: '#f0e6d2' }}>{t.balanceTitle}</h3>
          <select
            value={comp?.id || ''}
            onChange={(e) => setSelectedId(e.target.value)}
            style={{ maxWidth: 220, padding: '5px 8px', borderRadius: 6, background: '#18202e', border: '1px solid rgba(255,255,255,0.12)', color: '#e6edf3', fontSize: 11 }}
          >
            {comps.slice(0, 60).map((c) => (
              <option key={c.id} value={c.id}>
                [{c.source}] {c.name}
              </option>
            ))}
          </select>
        </div>

        {balance && comp ? (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, fontSize: 12 }}>
            <div style={{ background: '#18202e', padding: 10, borderRadius: 8 }}>
              <div style={{ color: '#8b9bb4', fontSize: 11 }}>{lang === 'vi' ? 'Tuyến trước / Tuyến sau' : 'Frontline / Backline'}</div>
              <div style={{ fontSize: 16, fontWeight: 700, color: '#f0e6d2', marginTop: 2 }}>
                {balance.frontline} {lang === 'vi' ? 'Trước' : 'Front'} • {balance.backline} {lang === 'vi' ? 'Sau' : 'Back'}
              </div>
            </div>
            <div style={{ background: '#18202e', padding: 10, borderRadius: 8 }}>
              <div style={{ color: '#8b9bb4', fontSize: 11 }}>{lang === 'vi' ? 'Nguồn sát thương' : 'Damage Profile'}</div>
              <div style={{ fontSize: 15, fontWeight: 700, color: '#0ac8b9', marginTop: 2 }}>
                {comp.damageType ||
                  (balance.adItems >= balance.apItems
                    ? lang === 'vi' ? 'Thiên Vật Lý / Hỗn Hợp' : 'AD Heavy / Mixed'
                    : lang === 'vi' ? 'Thiên Phép / Hỗn Hợp' : 'AP Heavy / Mixed')}
              </div>
            </div>
            <div style={{ background: '#18202e', padding: 10, borderRadius: 8 }}>
              <div style={{ color: '#8b9bb4', fontSize: 11 }}>{lang === 'vi' ? 'Giảm hồi máu (Anti-Heal)' : 'Anti-Heal'}</div>
              <div style={{ fontWeight: 700, color: balance.hasAntiHeal ? '#4ade80' : '#f87171', marginTop: 2 }}>
                {balance.hasAntiHeal
                  ? lang === 'vi' ? 'Đã có ✓' : 'Covered ✓'
                  : lang === 'vi' ? 'Thiếu (Áo Choàng Lửa / Quỷ Thư / Bùa Đỏ)' : 'Missing (Sunfire / Morello / Red)'}
              </div>
            </div>
            <div style={{ background: '#18202e', padding: 10, borderRadius: 8 }}>
              <div style={{ color: '#8b9bb4', fontSize: 11 }}>{lang === 'vi' ? 'Xuyên Giáp / Kháng Phép' : 'Resist Shred / Sunder'}</div>
              <div style={{ fontWeight: 700, color: balance.hasShred || balance.hasSunder ? '#4ade80' : '#fbbf24', marginTop: 2 }}>
                {balance.hasShred ? (lang === 'vi' ? 'Giảm Kháng Phép ✓ ' : 'MR Shred ✓ ') : ''}
                {balance.hasSunder ? (lang === 'vi' ? 'Xuyên Giáp ✓' : 'Armor Sunder ✓') : ''}
                {!balance.hasShred && !balance.hasSunder
                  ? lang === 'vi' ? 'Tùy chọn (Nỏ Sét / Cung Xanh / Giáp Vai)' : 'Optional (Spark / LW / Evenshroud)'
                  : ''}
              </div>
            </div>
          </div>
        ) : (
          <div style={{ color: '#8b9bb4', fontSize: 12 }}>{lang === 'vi' ? 'Chưa có đội hình nào được tải.' : 'No comp loaded yet.'}</div>
        )}
      </div>

      {/* Eco & Streak Calculator */}
      <div style={{ background: '#131822', borderRadius: 12, padding: 14, border: '1px solid rgba(200,170,110,0.2)' }}>
        <h3 style={{ margin: '0 0 10px', fontSize: 15, color: '#f0e6d2' }}>{t.ecoTitle}</h3>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginBottom: 12 }}>
          <label style={{ fontSize: 12, color: '#8b9bb4' }}>
            {lang === 'vi' ? 'Vàng hiện tại:' : 'Current Gold:'}
            <input
              type="number"
              min={0}
              max={200}
              value={gold}
              onChange={(e) => setGold(Number(e.target.value))}
              style={{ marginLeft: 6, width: 64, padding: '5px 8px', borderRadius: 6, background: '#18202e', border: '1px solid rgba(255,255,255,0.12)', color: '#e6edf3' }}
            />
          </label>
          <label style={{ fontSize: 12, color: '#8b9bb4' }}>
            {lang === 'vi' ? 'Chuỗi:' : 'Streak:'}
            <input
              type="number"
              min={0}
              max={15}
              value={streak}
              onChange={(e) => setStreak(Number(e.target.value))}
              style={{ marginLeft: 6, width: 56, padding: '5px 8px', borderRadius: 6, background: '#18202e', border: '1px solid rgba(255,255,255,0.12)', color: '#e6edf3' }}
            />
          </label>
          <label style={{ fontSize: 12, color: '#e6edf3', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <input type="checkbox" checked={winNext} onChange={(e) => setWinNext(e.target.checked)} /> {lang === 'vi' ? 'Thắng vòng (+1v)' : 'Win Round (+1g)'}
          </label>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8, fontSize: 12 }}>
          <div style={{ background: '#18202e', padding: 9, borderRadius: 8 }}>
            <div style={{ color: '#8b9bb4', fontSize: 11 }}>{lang === 'vi' ? 'Lợi tức' : 'Interest'}</div>
            <div style={{ fontWeight: 700, color: '#fbbf24', fontSize: 16 }}>+{ecoResult.interest}g</div>
          </div>
          <div style={{ background: '#18202e', padding: 9, borderRadius: 8 }}>
            <div style={{ color: '#8b9bb4', fontSize: 11 }}>{lang === 'vi' ? 'Thưởng chuỗi' : 'Streak'}</div>
            <div style={{ fontWeight: 700, color: '#0ac8b9', fontSize: 16 }}>+{ecoResult.streakBonus}g</div>
          </div>
          <div style={{ background: '#18202e', padding: 9, borderRadius: 8 }}>
            <div style={{ color: '#8b9bb4', fontSize: 11 }}>{lang === 'vi' ? 'Tổng nhận' : 'Total Gain'}</div>
            <div style={{ fontWeight: 700, color: '#4ade80', fontSize: 16 }}>+{ecoResult.totalIncome}g</div>
          </div>
          <div style={{ background: '#18202e', padding: 9, borderRadius: 8 }}>
            <div style={{ color: '#8b9bb4', fontSize: 11 }}>{lang === 'vi' ? 'Vàng vòng sau' : 'Next Round'}</div>
            <div style={{ fontWeight: 700, color: '#f0e6d2', fontSize: 16 }}>{ecoResult.nextGold}g</div>
          </div>
        </div>
      </div>

      {/* Shop Rolling Odds */}
      <div style={{ background: '#131822', borderRadius: 12, padding: 14, border: '1px solid rgba(200,170,110,0.2)' }}>
        <h3 style={{ margin: '0 0 10px', fontSize: 15, color: '#f0e6d2' }}>{t.oddsTitle}</h3>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12, textAlign: 'center' }}>
          <thead>
            <tr style={{ color: '#8b9bb4' }}>
              <th style={{ padding: 6 }}>{lang === 'vi' ? 'Cấp' : 'Level'}</th>
              {BAG_SIZES.map((b) => (
                <th key={b.cost} style={{ padding: 6, color: b.color }}>
                  <div>{lang === 'vi' ? `${b.cost} vàng (${b.copies} con)` : `${b.cost}-Cost (${b.copies})`}</div>
                  <div style={{ fontSize: 10, fontWeight: 500, color: '#8b9bb4' }}>
                    {b.uniqueUnits} {lang === 'vi' ? 'tướng' : 'units'} • {b.totalPool} {lang === 'vi' ? 'tổng' : 'total'}
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {SHOP_ODDS.map((row) => (
              <tr key={row.level} style={{ borderTop: '1px solid rgba(255,255,255,0.06)' }}>
                <td style={{ padding: 6, fontWeight: 700, color: '#c8aa6e' }}>{lang === 'vi' ? `Cấp ${row.level}` : `Lv ${row.level}`}</td>
                {row.odds.map((pct, i) => (
                  <td key={i} style={{ padding: 6, color: pct > 0 ? '#e6edf3' : '#475569' }}>
                    {pct}%
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Leveling Curves */}
      <div style={{ background: '#131822', borderRadius: 12, padding: 14, border: '1px solid rgba(200,170,110,0.2)' }}>
        <h3 style={{ margin: '0 0 10px', fontSize: 15, color: '#f0e6d2' }}>{t.curvesTitle}</h3>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {LEVELING_CURVES.map((curve) => (
            <div key={curve.name} style={{ background: '#18202e', padding: 10, borderRadius: 8 }}>
              <div style={{ fontSize: 12.5, fontWeight: 700, color: '#c8aa6e', marginBottom: 5 }}>
                {lang === 'vi' ? curve.name : curve.nameEn}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                {curve.stages.map((st, idx) => (
                  <div key={idx} style={{ fontSize: 11.5, color: '#cbd5e1' }}>
                    <strong style={{ color: '#0ac8b9' }}>{st.stage}</strong> ({lang === 'vi' ? `Cấp ${st.level}` : `Lv ${st.level}`}):{' '}
                    {lang === 'vi' ? st.note : st.noteEn}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
