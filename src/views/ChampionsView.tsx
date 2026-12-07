import React, { useMemo, useState } from 'react';
import { Search, Swords, LockOpen } from 'lucide-react';
import type { ChampionInfo, UnitTopBuild } from '../types';
import { useAltBuildHover } from '../components/AltBuildTooltip';
import { TRANSLATIONS, type Lang } from '../i18n';

interface ChampionsViewProps {
  champions: ChampionInfo[];
  unitTopBuilds?: Record<string, UnitTopBuild[]>;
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

function normKey(s: string): string {
  return String(s || '')
    .toLowerCase()
    .replace(/^(da_|tft\d+_|tft_)/i, '')
    .replace(/[^a-z0-9]/g, '');
}

export const ChampionsView: React.FC<ChampionsViewProps> = ({
  champions,
  unitTopBuilds,
  lang,
}) => {
  const t = TRANSLATIONS[lang].champions;
  const { onChampEnter, onChampMove, onChampLeave } = useAltBuildHover();
  const [query, setQuery] = useState('');
  const [costFilter, setCostFilter] = useState('ALL');
  const [traitFilter, setTraitFilter] = useState('ALL');
  const [onlyUnlockable, setOnlyUnlockable] = useState(false);

  const availableCosts = useMemo(() => {
    const s = new Set<number>();
    for (const c of champions) {
      if (c.cost > 0) s.add(c.cost);
    }
    return Array.from(s).sort((a, b) => a - b);
  }, [champions]);

  const availableTraits = useMemo(() => {
    const s = new Set<string>();
    for (const c of champions) {
      for (const tr of c.traits || []) {
        if (tr) s.add(tr);
      }
    }
    return Array.from(s).sort((a, b) => a.localeCompare(b, 'vi'));
  }, [champions]);

  const unlockableCount = useMemo(
    () => champions.filter((c) => Boolean(c.unlockRule?.vi)).length,
    [champions]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return champions.filter((c) => {
      if (costFilter !== 'ALL' && String(c.cost) !== costFilter) return false;
      if (traitFilter !== 'ALL' && !(c.traits || []).includes(traitFilter)) return false;
      if (onlyUnlockable && !c.unlockRule?.vi) return false;
      if (q) {
        const hay = `${c.name} ${c.role} ${(c.traits || []).join(' ')} ${c.skill?.name || ''} ${c.skill?.desc || ''} ${c.unlockRule?.vi || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [champions, query, costFilter, traitFilter, onlyUnlockable]);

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
          background: 'rgba(10, 200, 185, 0.1)',
          border: '1px solid rgba(10, 200, 185, 0.35)',
          color: '#67e8f9',
          fontSize: 12,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Swords size={16} />
          <span>{t.notice}</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 11.5, color: '#f0e6d2', fontWeight: 700 }}>
          <span>{filtered.length}/{champions.length} tướng</span>
          <span style={{ color: '#fbbf24' }}>• 🔓 {unlockableCount} tướng mở khóa</span>
        </div>
      </div>

      {/* Filter Bar */}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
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
          value={costFilter}
          onChange={(e) => setCostFilter(e.target.value)}
          style={{
            padding: '7px 10px',
            borderRadius: 8,
            background: '#131822',
            border: '1px solid rgba(200,170,110,0.2)',
            color: '#e6edf3',
            fontSize: 12,
          }}
        >
          <option value="ALL">{t.allCosts}</option>
          {availableCosts.map((c) => (
            <option key={c} value={String(c)}>
              {c} vàng
            </option>
          ))}
        </select>

        <select
          value={traitFilter}
          onChange={(e) => setTraitFilter(e.target.value)}
          style={{
            padding: '7px 10px',
            borderRadius: 8,
            background: '#131822',
            border: '1px solid rgba(200,170,110,0.2)',
            color: '#e6edf3',
            fontSize: 12,
          }}
        >
          <option value="ALL">{t.allTraits}</option>
          {availableTraits.map((tr) => (
            <option key={tr} value={tr}>
              {tr}
            </option>
          ))}
        </select>

        <label
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            padding: '7px 10px',
            borderRadius: 8,
            background: onlyUnlockable ? 'rgba(245, 158, 11, 0.16)' : '#131822',
            border: onlyUnlockable ? '1px solid rgba(245, 158, 11, 0.5)' : '1px solid rgba(200,170,110,0.2)',
            color: onlyUnlockable ? '#fbbf24' : '#cbd5e1',
            fontSize: 12,
            fontWeight: 600,
            cursor: 'pointer',
            userSelect: 'none',
          }}
        >
          <input
            type="checkbox"
            checked={onlyUnlockable}
            onChange={(e) => setOnlyUnlockable(e.target.checked)}
          />
          <LockOpen size={13} /> {t.onlyUnlockable} ({unlockableCount})
        </label>
      </div>

      {/* Champions Card Grid */}
      <div
        data-testid="champions-grid"
        style={{
          flex: 1,
          overflowY: 'auto',
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))',
          gap: 10,
          alignContent: 'start',
        }}
      >
        {filtered.map((c) => {
          const costColor = COST_COLORS[c.cost] || '#c8aa6e';
          const topBuildItems =
            unitTopBuilds?.[normKey(c.name)]?.[0]?.items ||
            unitTopBuilds?.[normKey(c.key)]?.[0]?.items ||
            c.recommendItems ||
            [];

          return (
            <div
              key={c.id || c.key}
              style={{
                background: '#131822',
                borderRadius: 10,
                padding: 12,
                border: c.unlockRule?.vi
                  ? '1px solid rgba(245, 158, 11, 0.38)'
                  : '1px solid rgba(255,255,255,0.08)',
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              {/* Card Header */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div
                  onMouseEnter={(e) => onChampEnter(c.name, c.imageUrl, e)}
                  onMouseMove={onChampMove}
                  onMouseLeave={onChampLeave}
                  style={{ position: 'relative', flexShrink: 0, cursor: 'pointer' }}
                >
                  {c.imageUrl ? (
                    <img
                      src={c.imageUrl}
                      alt={c.name}
                      style={{
                        width: 44,
                        height: 44,
                        borderRadius: 8,
                        objectFit: 'cover',
                        border: `2px solid ${costColor}`,
                        display: 'block',
                      }}
                    />
                  ) : (
                    <div
                      style={{
                        width: 44,
                        height: 44,
                        borderRadius: 8,
                        background: '#1c2536',
                        border: `2px solid ${costColor}`,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontWeight: 800,
                        fontSize: 13,
                        color: '#f0e6d2',
                      }}
                    >
                      {c.name.slice(0, 2)}
                    </div>
                  )}
                  <span
                    style={{
                      position: 'absolute',
                      right: -4,
                      bottom: -4,
                      fontSize: 9.5,
                      fontWeight: 800,
                      padding: '0 4px',
                      borderRadius: 4,
                      background: '#0b0e14',
                      border: `1px solid ${costColor}`,
                      color: costColor,
                    }}
                  >
                    {c.cost}g
                  </span>
                </div>

                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                    <span
                      style={{
                        fontSize: 14,
                        fontWeight: 800,
                        color: '#f0e6d2',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {c.name}
                    </span>
                    {c.unlockRule?.vi && (
                      <span
                        style={{
                          fontSize: 10,
                          fontWeight: 700,
                          padding: '1px 6px',
                          borderRadius: 5,
                          background: 'rgba(245, 158, 11, 0.16)',
                          border: '1px solid rgba(245, 158, 11, 0.45)',
                          color: '#fbbf24',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        🔓 Mở khóa
                      </span>
                    )}
                  </div>

                  {c.role && (
                    <div style={{ fontSize: 10.5, color: '#8b9bb4', marginTop: 1 }}>{c.role}</div>
                  )}

                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 4 }}>
                    {(c.traits || []).map((tr) => (
                      <span
                        key={tr}
                        style={{
                          fontSize: 10,
                          padding: '1px 6px',
                          borderRadius: 4,
                          background: 'rgba(10, 200, 185, 0.12)',
                          border: '1px solid rgba(10, 200, 185, 0.3)',
                          color: '#67e8f9',
                          fontWeight: 600,
                        }}
                      >
                        {tr}
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              {/* Unlock Rule Banner */}
              {c.unlockRule?.vi && (
                <div
                  style={{
                    background: 'rgba(245, 158, 11, 0.11)',
                    border: '1px solid rgba(245, 158, 11, 0.38)',
                    borderRadius: 7,
                    padding: '6px 8px',
                    fontSize: 11,
                    color: '#fde68a',
                    lineHeight: 1.38,
                  }}
                >
                  <strong style={{ color: '#fbbf24' }}>Mở khóa: </strong>
                  {c.unlockRule.vi}
                </div>
              )}

              {/* Skill Section */}
              <div
                style={{
                  background: '#0f141d',
                  border: '1px solid rgba(200, 170, 110, 0.16)',
                  borderRadius: 8,
                  padding: 9,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
                    {c.skill?.imageUrl ? (
                      <img
                        src={c.skill.imageUrl}
                        alt={c.skill.name}
                        style={{
                          width: 26,
                          height: 26,
                          borderRadius: 5,
                          objectFit: 'cover',
                          border: '1px solid rgba(200,170,110,0.4)',
                          flexShrink: 0,
                        }}
                      />
                    ) : null}
                    <span
                      style={{
                        fontSize: 12,
                        fontWeight: 700,
                        color: '#f0e6d2',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {c.skill?.name || 'Kỹ năng'}
                    </span>
                  </div>
                  {c.stats.maxMana > 0 && (
                    <span
                      style={{
                        fontSize: 10.5,
                        fontWeight: 700,
                        color: '#60a5fa',
                        background: 'rgba(59, 130, 246, 0.14)',
                        border: '1px solid rgba(59, 130, 246, 0.3)',
                        borderRadius: 5,
                        padding: '1px 6px',
                        flexShrink: 0,
                      }}
                    >
                      ⚡ {c.stats.startingMana}/{c.stats.maxMana}
                    </span>
                  )}
                </div>

                {c.skill?.desc && (
                  <div style={{ fontSize: 11, color: '#cbd5e1', lineHeight: 1.42, whiteSpace: 'pre-line' }}>
                    {c.skill.desc}
                  </div>
                )}

                {c.skill?.stats && c.skill.stats.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 2, paddingTop: 4, borderTop: '1px solid rgba(255,255,255,0.06)' }}>
                    {c.skill.stats.slice(0, 3).map((st, idx) => (
                      <div key={idx} style={{ fontSize: 10.5, color: '#c8aa6e' }}>
                        • {st}
                      </div>
                    ))}
                  </div>
                )}

                {/* Compact Base Stats */}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, fontSize: 10, color: '#8b9bb4', paddingTop: 3, borderTop: '1px solid rgba(255,255,255,0.05)' }}>
                  {c.stats.hp.length > 0 && <span>Máu: {c.stats.hp.join('/')}</span>}
                  {c.stats.ad.length > 0 && <span>SMCK: {c.stats.ad.join('/')}</span>}
                  {c.stats.armor > 0 && <span>Giáp/KP: {c.stats.armor}/{c.stats.mr}</span>}
                  {c.stats.attackSpeed > 0 && <span>AS: {c.stats.attackSpeed}</span>}
                  {c.stats.range > 0 && <span>Tầm: {c.stats.range}</span>}
                </div>
              </div>

              {/* Recommended Items Footer */}
              {topBuildItems.length > 0 && (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, marginTop: 'auto' }}>
                  <span style={{ fontSize: 10.5, color: '#8b9bb4', fontWeight: 600 }}>Đồ đề xuất:</span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                    {topBuildItems.slice(0, 5).map((it, idx) =>
                      it.imageUrl ? (
                        <img
                          key={idx}
                          src={it.imageUrl}
                          alt={it.name}
                          title={it.name}
                          style={{
                            width: 24,
                            height: 24,
                            borderRadius: 5,
                            border: '1px solid rgba(200, 170, 110, 0.35)',
                            objectFit: 'cover',
                          }}
                        />
                      ) : (
                        <span key={idx} style={{ fontSize: 9.5, padding: '2px 5px', borderRadius: 4, background: '#1c2536', color: '#cbd5e1' }}>
                          {it.name}
                        </span>
                      )
                    )}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
