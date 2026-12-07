import React, { useMemo, useState } from 'react';
import { BASE_COMPONENTS, ITEM_MATRIX, ITEM_VI_NAMES, localizeItem } from '../data/tftStatic';
import type { UnifiedComp, UnifiedItem } from '../types';
import { SourceBadge, TierBadge } from '../components/Badges';
import { TRANSLATIONS, type Lang } from '../i18n';

interface ItemsViewProps {
  items: UnifiedItem[];
  pinnedComp: UnifiedComp | null;
  lang: Lang;
}

export const ItemsView: React.FC<ItemsViewProps> = ({ items, pinnedComp, lang }) => {
  const t = TRANSLATIONS[lang].items;
  const [bench, setBench] = useState<string[]>([]);

  const pinnedItemNames = useMemo(() => {
    const all = [...(pinnedComp?.items || []), ...(pinnedComp?.itemPriorities || [])];
    return all.map((x) => x.toLowerCase().replace(/[^a-z0-9\u00c0-\u1ef9]/g, ''));
  }, [pinnedComp]);

  const isRecommendedForPinned = (itemName: string) => {
    const nEn = itemName.toLowerCase().replace(/[^a-z0-9]/g, '');
    const nVi = (ITEM_VI_NAMES[itemName] || '').toLowerCase().replace(/[^a-z0-9\u00c0-\u1ef9]/g, '');
    return pinnedItemNames.some((p) => {
      if (!p) return false;
      return p.includes(nEn) || nEn.includes(p) || (nVi && (p.includes(nVi) || nVi.includes(p)));
    });
  };

  const craftableFromBench = useMemo(() => {
    const out: Array<{ a: string; b: string; result: string; fitsPinned: boolean }> = [];
    const seen = new Set<string>();
    for (let i = 0; i < bench.length; i++) {
      for (let j = i + 1; j < bench.length; j++) {
        const res = ITEM_MATRIX[bench[i]]?.[bench[j]];
        if (res && !seen.has(res)) {
          seen.add(res);
          out.push({
            a: bench[i],
            b: bench[j],
            result: res,
            fitsPinned: isRecommendedForPinned(res),
          });
        }
      }
    }
    return out.sort((x, y) => Number(y.fitsPinned) - Number(x.fitsPinned));
  }, [bench, pinnedItemNames]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14, height: '100%', overflowY: 'auto' }}>
      {/* Bench simulator */}
      <div style={{ background: '#131822', borderRadius: 12, padding: 14, border: '1px solid rgba(200,170,110,0.2)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <h3 style={{ margin: 0, fontSize: 15, color: '#f0e6d2' }}>{t.benchTitle}</h3>
            <div style={{ fontSize: 12, color: '#8b9bb4', marginTop: 2 }}>{t.benchHint}</div>
          </div>
          {bench.length > 0 && (
            <button
              onClick={() => setBench([])}
              style={{
                padding: '5px 10px',
                borderRadius: 6,
                background: '#18202e',
                border: '1px solid rgba(255,255,255,0.12)',
                color: '#cbd5e1',
                fontSize: 11,
                cursor: 'pointer',
              }}
            >
              Clear ({bench.length})
            </button>
          )}
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
          {BASE_COMPONENTS.map((c) => (
            <button
              key={c.id}
              onClick={() => setBench((prev) => (prev.length < 10 ? [...prev, c.id] : prev))}
              style={{
                padding: '6px 10px',
                borderRadius: 7,
                background: '#18202e',
                border: `1px solid ${c.color}77`,
                color: '#e6edf3',
                fontSize: 12,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              + {lang === 'vi' ? c.vi : c.name}
            </button>
          ))}
        </div>

        {bench.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
            {bench.map((id, i) => {
              const def = BASE_COMPONENTS.find((b) => b.id === id);
              return (
                <span
                  key={i}
                  onClick={() => setBench((prev) => prev.filter((_, idx) => idx !== i))}
                  style={{
                    padding: '3px 8px',
                    borderRadius: 6,
                    background: 'rgba(200,170,110,0.18)',
                    border: '1px solid #c8aa6e',
                    fontSize: 11,
                    cursor: 'pointer',
                  }}
                >
                  {lang === 'vi' ? def?.vi : def?.name} ×
                </span>
              );
            })}
          </div>
        )}

        {craftableFromBench.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
            {craftableFromBench.map((c) => (
              <div
                key={c.result}
                style={{
                  padding: '6px 10px',
                  borderRadius: 8,
                  background: c.fitsPinned ? 'rgba(34, 197, 94, 0.16)' : '#0e131c',
                  border: c.fitsPinned ? '1px solid #22c55e' : '1px solid rgba(255,255,255,0.08)',
                  fontSize: 12,
                }}
              >
                <strong style={{ color: c.fitsPinned ? '#4ade80' : '#f0e6d2' }}>{localizeItem(c.result, lang)}</strong>
                {c.fitsPinned && <span style={{ marginLeft: 6, fontSize: 10, color: '#4ade80' }}>★ Pinned Fit</span>}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 8x8 Craft Matrix */}
      <div style={{ background: '#131822', borderRadius: 12, padding: 14, border: '1px solid rgba(200,170,110,0.2)', overflowX: 'auto' }}>
        <h3 style={{ margin: '0 0 10px', fontSize: 15, color: '#f0e6d2' }}>{t.matrixTitle}</h3>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11 }}>
          <thead>
            <tr>
              <th style={{ padding: 6, textAlign: 'left', color: '#8b9bb4' }}>Component</th>
              {BASE_COMPONENTS.map((col) => (
                <th key={col.id} style={{ padding: 6, color: col.color, fontWeight: 700, textAlign: 'center' }}>
                  {col.short}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {BASE_COMPONENTS.map((row) => (
              <tr key={row.id} style={{ borderTop: '1px solid rgba(255,255,255,0.06)' }}>
                <td style={{ padding: 6, color: row.color, fontWeight: 700, whiteSpace: 'nowrap' }}>
                  {lang === 'vi' ? row.vi : row.name}
                </td>
                {BASE_COMPONENTS.map((col) => {
                  const item = ITEM_MATRIX[row.id][col.id];
                  const fit = isRecommendedForPinned(item);
                  return (
                    <td
                      key={col.id}
                      style={{
                        padding: '6px 5px',
                        textAlign: 'center',
                        background: fit ? 'rgba(34, 197, 94, 0.14)' : 'transparent',
                        color: fit ? '#4ade80' : '#cbd5e1',
                        borderLeft: '1px solid rgba(255,255,255,0.04)',
                      }}
                    >
                      {localizeItem(item, lang)}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Live Meta Item Tier List */}
      <div style={{ background: '#131822', borderRadius: 12, padding: 14, border: '1px solid rgba(200,170,110,0.2)' }}>
        <h3 style={{ margin: '0 0 10px', fontSize: 15, color: '#f0e6d2' }}>
          {t.tierListTitle} ({items.length})
        </h3>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 8 }}>
          {items.slice(0, 80).map((it, idx) => (
            <div
              key={`${it.source}-${it.id}-${idx}`}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                padding: '7px 10px',
                borderRadius: 8,
                background: '#18202e',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
                <TierBadge tier={it.rank} />
                {it.imageUrl ? <img src={it.imageUrl} alt={it.name} style={{ width: 22, height: 22, borderRadius: 4 }} /> : null}
                <span style={{ fontSize: 12, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {it.name}
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexShrink: 0 }}>
                {it.avgPlace ? <span style={{ fontSize: 11, color: '#34d399' }}>{it.avgPlace}</span> : null}
                <SourceBadge source={it.source} />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
