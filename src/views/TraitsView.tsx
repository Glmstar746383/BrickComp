import React, { useMemo, useState } from 'react';
import { Search, Users } from 'lucide-react';
import type { TraitInfo } from '../types';
import { useAltBuildHover } from '../components/AltBuildTooltip';
import { TRANSLATIONS, type Lang } from '../i18n';

interface TraitsViewProps {
  traits: TraitInfo[];
  lang: Lang;
}

const COST_COLORS: Record<number, string> = {
  1: '#9ca3af',
  2: '#22c55e',
  3: '#3b82f6',
  4: '#a855f7',
  5: '#f59e0b',
  7: '#f43f5e',
};

const STYLE_COLORS: Record<string, { bg: string; border: string; color: string }> = {
  bronze: { bg: 'rgba(180, 83, 9, 0.22)', border: '#b45309', color: '#fdba74' },
  silver: { bg: 'rgba(148, 163, 184, 0.2)', border: '#94a3b8', color: '#e2e8f0' },
  gold: { bg: 'rgba(234, 179, 8, 0.2)', border: '#eab308', color: '#fde047' },
  chromatic: { bg: 'rgba(168, 85, 247, 0.22)', border: '#c084fc', color: '#e9d5ff' },
  unique: { bg: 'rgba(245, 158, 11, 0.22)', border: '#f59e0b', color: '#fcd34d' },
};

export const TraitsView: React.FC<TraitsViewProps> = ({ traits, lang }) => {
  const t = TRANSLATIONS[lang].traits;
  const { onChampEnter, onChampMove, onChampLeave } = useAltBuildHover();
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'ALL' | 'ORIGIN' | 'CLASS' | 'UNIQUE'>('ALL');

  const counts = useMemo(() => {
    let origin = 0;
    let cls = 0;
    let unique = 0;
    for (const tr of traits) {
      if (tr.isUnique) unique++;
      else if (tr.type === 'CLASS') cls++;
      else origin++;
    }
    return { origin, cls, unique };
  }, [traits]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return traits.filter((tr) => {
      if (typeFilter === 'UNIQUE' && !tr.isUnique) return false;
      if (typeFilter === 'ORIGIN' && (tr.isUnique || tr.type !== 'ORIGIN')) return false;
      if (typeFilter === 'CLASS' && (tr.isUnique || tr.type !== 'CLASS')) return false;
      if (q) {
        const hay = `${tr.name} ${tr.desc} ${(tr.levels || []).map((l) => l.desc).join(' ')} ${(tr.champions || []).map((c) => c.name).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [traits, query, typeFilter]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, height: '100%' }}>
      {/* Top Banner (matching AugmentsView) */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          flexWrap: 'wrap',
          padding: '10px 14px',
          borderRadius: 10,
          background: 'rgba(200, 170, 110, 0.1)',
          border: '1px solid rgba(200, 170, 110, 0.35)',
          color: '#f0e6d2',
          fontSize: 12,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Users size={16} color="#c8aa6e" />
          <span>{t.notice}</span>
        </div>
        <div style={{ fontSize: 11.5, color: '#cbd5e1', fontWeight: 700 }}>
          {counts.origin} Tộc • {counts.cls} Hệ • {counts.unique} Độc Nhất
        </div>
      </div>

      {/* Filter Bar */}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: 220, position: 'relative' }}>
          <Search size={14} color="#8b9bb4" style={{ position: 'absolute', left: 10, top: 10 }} />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.searchPlaceholder}
            style={{
              width: '100%',
              padding: '8px 10px 8px 30px',
              borderRadius: 8,
              background: '#131822',
              border: '1px solid rgba(200,170,110,0.2)',
              color: '#e6edf3',
              fontSize: 12,
            }}
          />
        </div>

        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value as 'ALL' | 'ORIGIN' | 'CLASS' | 'UNIQUE')}
          style={{
            padding: '7px 10px',
            borderRadius: 8,
            background: '#131822',
            border: '1px solid rgba(200,170,110,0.2)',
            color: '#e6edf3',
            fontSize: 12,
          }}
        >
          <option value="ALL">{t.allTypes} ({traits.length})</option>
          <option value="ORIGIN">Tộc / Origin ({counts.origin})</option>
          <option value="CLASS">Hệ / Class ({counts.cls})</option>
          <option value="UNIQUE">Độc Nhất ({counts.unique})</option>
        </select>
      </div>

      {/* Traits Card Grid */}
      <div
        data-testid="traits-grid"
        style={{
          flex: 1,
          overflowY: 'auto',
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(330px, 1fr))',
          gap: 10,
          alignContent: 'start',
        }}
      >
        {filtered.map((tr) => {
          const typeLabel = tr.isUnique ? 'Độc Nhất' : tr.type === 'CLASS' ? 'Hệ' : 'Tộc';
          const typeBadgeStyle = tr.isUnique
            ? { background: 'rgba(245, 158, 11, 0.16)', border: '1px solid rgba(245, 158, 11, 0.45)', color: '#fbbf24' }
            : tr.type === 'CLASS'
            ? { background: 'rgba(59, 130, 246, 0.16)', border: '1px solid rgba(59, 130, 246, 0.4)', color: '#93c5fd' }
            : { background: 'rgba(10, 200, 185, 0.14)', border: '1px solid rgba(10, 200, 185, 0.4)', color: '#67e8f9' };

          return (
            <div
              key={tr.id || tr.key}
              style={{
                background: '#131822',
                borderRadius: 10,
                padding: 12,
                border: '1px solid rgba(255,255,255,0.08)',
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              {/* Trait Header */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 9, minWidth: 0 }}>
                  {tr.imageUrl ? (
                    <div
                      style={{
                        width: 34,
                        height: 34,
                        borderRadius: 8,
                        background: '#0f141d',
                        border: '1px solid rgba(200,170,110,0.35)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                      }}
                    >
                      <img src={tr.imageUrl} alt={tr.name} style={{ width: 22, height: 22, objectFit: 'contain' }} />
                    </div>
                  ) : null}
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 14, fontWeight: 800, color: '#f0e6d2', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {tr.name}
                    </div>
                    <div style={{ fontSize: 10.5, color: '#8b9bb4' }}>
                      {tr.champions.length} tướng
                    </div>
                  </div>
                </div>
                <span
                  style={{
                    ...typeBadgeStyle,
                    fontSize: 10.5,
                    fontWeight: 700,
                    padding: '2px 8px',
                    borderRadius: 6,
                    whiteSpace: 'nowrap',
                  }}
                >
                  {typeLabel}
                </span>
              </div>

              {/* Description */}
              {tr.desc && (
                <div style={{ fontSize: 11.5, color: '#cbd5e1', lineHeight: 1.42, whiteSpace: 'pre-line' }}>
                  {tr.desc}
                </div>
              )}

              {/* Breakpoint Tiers */}
              {tr.levels && tr.levels.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4, background: '#0f141d', borderRadius: 8, padding: '7px 9px', border: '1px solid rgba(255,255,255,0.05)' }}>
                  {tr.levels.map((lv, idx) => {
                    const st = STYLE_COLORS[lv.style] || STYLE_COLORS.bronze;
                    return (
                      <div key={idx} style={{ display: 'flex', alignItems: 'flex-start', gap: 7, fontSize: 11 }}>
                        <span
                          style={{
                            minWidth: 22,
                            textAlign: 'center',
                            fontWeight: 800,
                            fontSize: 10.5,
                            padding: '1px 5px',
                            borderRadius: 5,
                            background: st.bg,
                            border: `1px solid ${st.border}`,
                            color: st.color,
                            flexShrink: 0,
                          }}
                        >
                          {lv.count}
                        </span>
                        <span style={{ color: '#cbd5e1', lineHeight: 1.35 }}>
                          {lv.desc || `Kích hoạt mốc ${lv.count}`}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Champions belonging to this trait */}
              {tr.champions && tr.champions.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 'auto', paddingTop: 4, borderTop: '1px solid rgba(255,255,255,0.06)' }}>
                  {tr.champions.map((ch, idx) => {
                    const costColor = COST_COLORS[ch.cost] || '#c8aa6e';
                    return (
                      <div
                        key={`${ch.name}-${idx}`}
                        onMouseEnter={(e) => onChampEnter(ch.name, ch.imageUrl, e)}
                        onMouseMove={onChampMove}
                        onMouseLeave={onChampLeave}
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          gap: 2,
                          width: 46,
                          cursor: 'pointer',
                        }}
                      >
                        <div style={{ position: 'relative' }}>
                          {ch.imageUrl ? (
                            <img
                              src={ch.imageUrl}
                              alt={ch.name}
                              style={{
                                width: 34,
                                height: 34,
                                borderRadius: 6,
                                objectFit: 'cover',
                                border: `2px solid ${costColor}`,
                                display: 'block',
                              }}
                            />
                          ) : (
                            <div
                              style={{
                                width: 34,
                                height: 34,
                                borderRadius: 6,
                                background: '#1c2536',
                                border: `2px solid ${costColor}`,
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                fontSize: 10,
                                fontWeight: 700,
                                color: '#f0e6d2',
                              }}
                            >
                              {ch.name.slice(0, 2)}
                            </div>
                          )}
                          {ch.unlockable && (
                            <span
                              style={{
                                position: 'absolute',
                                top: -4,
                                right: -4,
                                fontSize: 9,
                                background: '#0b0e14',
                                borderRadius: 99,
                                padding: '0 2px',
                                lineHeight: 1.2,
                              }}
                            >
                              🔓
                            </span>
                          )}
                        </div>
                        <span
                          style={{
                            fontSize: 9.5,
                            color: '#cbd5e1',
                            maxWidth: 46,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                            textAlign: 'center',
                          }}
                        >
                          {ch.name}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
