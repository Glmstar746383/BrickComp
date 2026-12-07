import React, { useMemo, useState } from 'react';
import { Pin, Plus, Trash2, Search } from 'lucide-react';
import {
  BASE_COMPONENTS,
  COMPLETED_ITEMS_VI,
  ITEM_MATRIX,
  ITEM_VI_NAMES,
  SET19_ARTIFACTS,
  SET19_EMBLEMS,
  SET19_RADIANTS,
  localizeItem,
} from '../data/tftStatic';
import type { UnifiedAugment, UnifiedComp } from '../types';
import { SourceBadge, TierBadge } from '../components/Badges';
import { useAltBuildHover } from '../components/AltBuildTooltip';
import { TRANSLATIONS, type Lang } from '../i18n';

interface FlexFinderViewProps {
  comps: UnifiedComp[];
  augments?: UnifiedAugment[];
  onPin: (comp: UnifiedComp) => void;
  lang: Lang;
}

type FlexCategory = 'components' | 'completed' | 'emblems' | 'artifacts' | 'radiants' | 'augments' | 'champs';

export const FlexFinderView: React.FC<FlexFinderViewProps> = ({
  comps,
  augments = [],
  onPin,
  lang,
}) => {
  const t = TRANSLATIONS[lang].flex;
  const { onChampEnter, onChampMove, onChampLeave } = useAltBuildHover();
  const [cat, setCat] = useState<FlexCategory>('components');
  const [subFilter, setSubFilter] = useState('');

  const [selectedComponents, setSelectedComponents] = useState<string[]>([]);
  const [selectedCompleted, setSelectedCompleted] = useState<string[]>([]);
  const [selectedEmblems, setSelectedEmblems] = useState<string[]>([]);
  const [selectedArtifacts, setSelectedArtifacts] = useState<string[]>([]);
  const [selectedRadiants, setSelectedRadiants] = useState<string[]>([]);
  const [selectedAugments, setSelectedAugments] = useState<string[]>([]);
  const [champInput, setChampInput] = useState('');
  const [ownedChamps, setOwnedChamps] = useState<string[]>([]);

  const toggleUnique = (setter: React.Dispatch<React.SetStateAction<string[]>>, val: string) => {
    setter((prev) => (prev.includes(val) ? prev.filter((x) => x !== val) : [...prev, val]));
  };

  const addChampion = () => {
    const clean = champInput.trim();
    if (!clean) return;
    if (!ownedChamps.some((c) => c.toLowerCase() === clean.toLowerCase())) {
      setOwnedChamps((prev) => [...prev, clean]);
    }
    setChampInput('');
  };

  const clearAll = () => {
    setSelectedComponents([]);
    setSelectedCompleted([]);
    setSelectedEmblems([]);
    setSelectedArtifacts([]);
    setSelectedRadiants([]);
    setSelectedAugments([]);
    setOwnedChamps([]);
  };

  const slammableItems = useMemo(() => {
    const crafted = new Set<string>();
    for (let i = 0; i < selectedComponents.length; i++) {
      for (let j = i + 1; j < selectedComponents.length; j++) {
        const item = ITEM_MATRIX[selectedComponents[i]]?.[selectedComponents[j]];
        if (item) crafted.add(item);
      }
    }
    return Array.from(crafted);
  }, [selectedComponents]);

  const uniqueAugmentNames = useMemo(() => {
    const seen = new Set<string>();
    const out: UnifiedAugment[] = [];
    for (const a of augments) {
      if (!a.name || seen.has(a.name)) continue;
      seen.add(a.name);
      out.push(a);
    }
    return out;
  }, [augments]);

  const uniqueChampPool = useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of comps) {
      for (const ch of c.champions || []) {
        counts.set(ch, (counts.get(ch) || 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 40)
      .map(([name]) => name);
  }, [comps]);

  const ranked = useMemo(() => {
    const tierWeight: Record<string, number> = { S: 14, A: 9, B: 4, C: 1 };
    const norm = (s: string) =>
      String(s || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/đ/g, 'd')
        .replace(/Đ/g, 'D')
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '');

    return comps
      .map((comp) => {
        const compItemsNorm = [...comp.items, ...comp.itemPriorities, ...(comp.carryBuilds || []).flatMap((b) => b.items)].map(norm);
        const compChampsNorm = comp.champions.map(norm);
        const compTraitsNorm = comp.traits.map(norm);
        const compAugsNorm = [
          ...(comp.augments || []).map((a) => a.name),
          comp.name,
          comp.style,
          comp.guide,
        ].map(norm);
        const fullTextNorm = norm(`${comp.name} ${comp.style} ${comp.guide} ${comp.conditions} ${comp.items.join(' ')}`);

        const matchedSlam = slammableItems
          .filter((it) => {
            const enN = norm(it);
            const viN = norm(ITEM_VI_NAMES[it] || '');
            return compItemsNorm.some((ci) => ci && (ci.includes(enN) || enN.includes(ci) || (viN && (ci.includes(viN) || viN.includes(ci)))));
          })
          .map((it) => localizeItem(it, lang));

        const matchedCompleted = selectedCompleted.filter((it) => {
          const n = norm(it);
          return compItemsNorm.some((ci) => ci && (ci.includes(n) || n.includes(ci)));
        });

        const matchedEmblems = selectedEmblems.filter((embName) => {
          const def = SET19_EMBLEMS.find((e) => e.name === embName);
          const tNorm = norm(def?.trait || embName.replace(/^Ấn\s+/i, ''));
          const eNorm = norm(embName);
          return (
            compTraitsNorm.some((tr) => tr.includes(tNorm)) ||
            compItemsNorm.some((ci) => ci.includes(eNorm)) ||
            fullTextNorm.includes(tNorm)
          );
        });

        const matchedArtifacts = selectedArtifacts.filter((art) => {
          const n = norm(art);
          return compItemsNorm.some((ci) => ci.includes(n)) || fullTextNorm.includes(n);
        });

        const matchedRadiants = selectedRadiants.filter((radName) => {
          const def = SET19_RADIANTS.find((r) => r.name === radName);
          const rNorm = norm(radName);
          const bNorm = norm(def?.base || '');
          return (
            compItemsNorm.some((ci) => ci.includes(rNorm) || (bNorm && ci.includes(bNorm))) ||
            fullTextNorm.includes(rNorm)
          );
        });

        const matchedAugs = selectedAugments.filter((aug) => {
          const n = norm(aug);
          return compAugsNorm.some((ca) => ca.includes(n) || n.includes(ca));
        });

        const matchedChamps = ownedChamps.filter((ch) =>
          compChampsNorm.some((cc) => cc.includes(norm(ch)) || norm(ch).includes(cc))
        );

        const score =
          matchedEmblems.length * 34 +
          matchedAugs.length * 30 +
          matchedRadiants.length * 24 +
          matchedArtifacts.length * 24 +
          matchedCompleted.length * 18 +
          matchedSlam.length * 16 +
          matchedChamps.length * 22 +
          (tierWeight[comp.tier[0]] || 3) +
          (comp.avgPlace ? Math.max(0, 5 - comp.avgPlace) * 5 : 0);

        return {
          comp,
          score,
          matchedEmblems,
          matchedAugs,
          matchedRadiants,
          matchedArtifacts,
          matchedItems: [...new Set([...matchedCompleted, ...matchedSlam])],
          matchedChamps,
        };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, 30);
  }, [
    comps,
    slammableItems,
    selectedCompleted,
    selectedEmblems,
    selectedArtifacts,
    selectedRadiants,
    selectedAugments,
    ownedChamps,
    lang,
  ]);

  const q = subFilter.trim().toLowerCase();
  const totalSelected =
    selectedComponents.length +
    selectedCompleted.length +
    selectedEmblems.length +
    selectedArtifacts.length +
    selectedRadiants.length +
    selectedAugments.length +
    ownedChamps.length;

  const tabs: Array<{ key: FlexCategory; label: string; count: number }> = [
    { key: 'components', label: 'Mảnh đồ', count: selectedComponents.length },
    { key: 'completed', label: 'Đồ hoàn chỉnh', count: selectedCompleted.length },
    { key: 'emblems', label: 'Ấn tộc/hệ', count: selectedEmblems.length },
    { key: 'artifacts', label: 'Tạo Tác', count: selectedArtifacts.length },
    { key: 'radiants', label: 'Ánh Sáng', count: selectedRadiants.length },
    { key: 'augments', label: 'Lõi Công Nghệ', count: selectedAugments.length },
    { key: 'champs', label: 'Tướng', count: ownedChamps.length },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, height: '100%', overflowY: 'auto' }}>
      <div className="panel" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 16, color: '#f0e6d2' }}>{t.title}</h2>
            <div style={{ fontSize: 12, color: '#8b9bb4', marginTop: 2 }}>
              Chọn mảnh đồ, trang bị hoàn chỉnh, Ấn tộc/hệ, Tạo Tác, Ánh Sáng, Lõi Công Nghệ và Tướng để đề xuất đội hình Flex mạnh nhất.
            </div>
          </div>
          {totalSelected > 0 && (
            <button onClick={clearAll} className="btn-ghost" style={{ padding: '6px 10px', fontSize: 11.5 }}>
              <Trash2 size={13} /> {t.clearAll} ({totalSelected})
            </button>
          )}
        </div>

        {/* Category Tabs */}
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {tabs.map((tb) => {
            const active = cat === tb.key;
            return (
              <button
                key={tb.key}
                onClick={() => {
                  setCat(tb.key);
                  setSubFilter('');
                }}
                style={{
                  padding: '6px 11px',
                  borderRadius: 7,
                  border: active ? '1px solid #c8aa6e' : '1px solid rgba(255,255,255,0.09)',
                  background: active ? 'rgba(200,170,110,0.2)' : '#161e2d',
                  color: active ? '#f0e6d2' : '#8b9bb4',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                {tb.label}
                {tb.count > 0 ? ` (${tb.count})` : ''}
              </button>
            );
          })}
        </div>

        {/* Sub-search for large lists */}
        {cat !== 'components' && cat !== 'champs' && (
          <div style={{ position: 'relative', maxWidth: 320 }}>
            <Search size={13} color="#8b9bb4" style={{ position: 'absolute', left: 9, top: 9 }} />
            <input
              value={subFilter}
              onChange={(e) => setSubFilter(e.target.value)}
              placeholder="Lọc nhanh..."
              style={{
                width: '100%',
                padding: '6px 10px 6px 28px',
                borderRadius: 7,
                background: '#0e131c',
                border: '1px solid rgba(200,170,110,0.2)',
                color: '#e6edf3',
                fontSize: 12,
                outline: 'none',
              }}
            />
          </div>
        )}

        {/* Active Selector Panel */}
        <div style={{ background: '#0e131c', borderRadius: 9, padding: 10, border: '1px solid rgba(255,255,255,0.06)', maxHeight: 175, overflowY: 'auto' }}>
          {cat === 'components' && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {BASE_COMPONENTS.map((comp) => (
                <button
                  key={comp.id}
                  onClick={() => setSelectedComponents((p) => (p.length >= 10 ? p : [...p, comp.id]))}
                  style={{
                    padding: '6px 10px',
                    borderRadius: 7,
                    background: '#161e2d',
                    border: `1px solid ${comp.color}77`,
                    color: '#e6edf3',
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  + {lang === 'vi' ? comp.vi : comp.name}
                </button>
              ))}
            </div>
          )}

          {cat === 'completed' && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {COMPLETED_ITEMS_VI.filter((n) => !q || n.toLowerCase().includes(q)).map((name) => {
                const active = selectedCompleted.includes(name);
                return (
                  <button
                    key={name}
                    onClick={() => toggleUnique(setSelectedCompleted, name)}
                    style={{
                      padding: '5px 9px',
                      borderRadius: 6,
                      background: active ? 'rgba(200,170,110,0.25)' : '#161e2d',
                      border: active ? '1px solid #c8aa6e' : '1px solid rgba(255,255,255,0.08)',
                      color: active ? '#f0e6d2' : '#cbd5e1',
                      fontSize: 11.5,
                      cursor: 'pointer',
                    }}
                  >
                    {name}
                  </button>
                );
              })}
            </div>
          )}

          {cat === 'emblems' && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {SET19_EMBLEMS.filter((e) => !q || e.name.toLowerCase().includes(q)).map((e) => {
                const active = selectedEmblems.includes(e.name);
                return (
                  <button
                    key={e.name}
                    onClick={() => toggleUnique(setSelectedEmblems, e.name)}
                    style={{
                      padding: '5px 10px',
                      borderRadius: 6,
                      background: active ? 'rgba(10,200,185,0.24)' : '#161e2d',
                      border: active ? '1px solid #0ac8b9' : '1px solid rgba(255,255,255,0.08)',
                      color: active ? '#67e8f9' : '#cbd5e1',
                      fontSize: 11.5,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    {e.name}
                  </button>
                );
              })}
            </div>
          )}

          {cat === 'artifacts' && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {SET19_ARTIFACTS.filter((n) => !q || n.toLowerCase().includes(q)).map((name) => {
                const active = selectedArtifacts.includes(name);
                return (
                  <button
                    key={name}
                    onClick={() => toggleUnique(setSelectedArtifacts, name)}
                    style={{
                      padding: '5px 9px',
                      borderRadius: 6,
                      background: active ? 'rgba(245,158,11,0.24)' : '#161e2d',
                      border: active ? '1px solid #f59e0b' : '1px solid rgba(255,255,255,0.08)',
                      color: active ? '#fbbf24' : '#cbd5e1',
                      fontSize: 11.5,
                      cursor: 'pointer',
                    }}
                  >
                    {name}
                  </button>
                );
              })}
            </div>
          )}

          {cat === 'radiants' && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {SET19_RADIANTS.filter((r) => !q || r.name.toLowerCase().includes(q)).map((r) => {
                const active = selectedRadiants.includes(r.name);
                return (
                  <button
                    key={r.name}
                    onClick={() => toggleUnique(setSelectedRadiants, r.name)}
                    style={{
                      padding: '5px 9px',
                      borderRadius: 6,
                      background: active ? 'rgba(244,114,182,0.22)' : '#161e2d',
                      border: active ? '1px solid #f472b6' : '1px solid rgba(255,255,255,0.08)',
                      color: active ? '#fbcfe8' : '#cbd5e1',
                      fontSize: 11.5,
                      cursor: 'pointer',
                    }}
                  >
                    {r.name}
                  </button>
                );
              })}
            </div>
          )}

          {cat === 'augments' && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {uniqueAugmentNames
                .filter((a) => !q || a.name.toLowerCase().includes(q))
                .slice(0, 80)
                .map((a) => {
                  const active = selectedAugments.includes(a.name);
                  return (
                    <button
                      key={a.name}
                      onClick={() => toggleUnique(setSelectedAugments, a.name)}
                      style={{
                        padding: '5px 9px',
                        borderRadius: 6,
                        background: active ? 'rgba(168,85,247,0.24)' : '#161e2d',
                        border: active ? '1px solid #a855f7' : '1px solid rgba(255,255,255,0.08)',
                        color: active ? '#e9d5ff' : '#cbd5e1',
                        fontSize: 11.5,
                        cursor: 'pointer',
                      }}
                    >
                      [{a.rank}] {a.name}
                    </button>
                  );
                })}
            </div>
          )}

          {cat === 'champs' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', gap: 6, maxWidth: 360 }}>
                <input
                  value={champInput}
                  onChange={(e) => setChampInput(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && addChampion()}
                  placeholder={t.addChampPlaceholder}
                  style={{
                    flex: 1,
                    padding: '6px 10px',
                    borderRadius: 7,
                    background: '#161e2d',
                    border: '1px solid rgba(255,255,255,0.12)',
                    color: '#e6edf3',
                    fontSize: 12,
                  }}
                />
                <button
                  onClick={addChampion}
                  style={{
                    padding: '6px 12px',
                    borderRadius: 7,
                    background: '#c8aa6e',
                    border: 'none',
                    color: '#0b0e14',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  <Plus size={14} />
                </button>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                {uniqueChampPool.map((ch) => {
                  const active = ownedChamps.includes(ch);
                  return (
                    <button
                      key={ch}
                      onClick={() => toggleUnique(setOwnedChamps, ch)}
                      style={{
                        padding: '4px 8px',
                        borderRadius: 5,
                        background: active ? 'rgba(10,200,185,0.2)' : '#161e2d',
                        border: active ? '1px solid #0ac8b9' : '1px solid rgba(255,255,255,0.07)',
                        color: active ? '#67e8f9' : '#cbd5e1',
                        fontSize: 11,
                        cursor: 'pointer',
                      }}
                    >
                      {ch}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Selected Factors Summary Bar */}
        {totalSelected > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, alignItems: 'center' }}>
            {selectedComponents.map((id, idx) => {
              const def = BASE_COMPONENTS.find((b) => b.id === id);
              return (
                <span
                  key={`c-${idx}`}
                  onClick={() => setSelectedComponents((p) => p.filter((_, i) => i !== idx))}
                  style={{ padding: '2px 8px', borderRadius: 5, background: 'rgba(200,170,110,0.2)', border: '1px solid #c8aa6e', fontSize: 11, cursor: 'pointer' }}
                >
                  Mảnh: {lang === 'vi' ? def?.vi : def?.name} ×
                </span>
              );
            })}
            {selectedCompleted.map((n) => (
              <span
                key={`it-${n}`}
                onClick={() => toggleUnique(setSelectedCompleted, n)}
                style={{ padding: '2px 8px', borderRadius: 5, background: 'rgba(59,130,246,0.2)', border: '1px solid #60a5fa', fontSize: 11, cursor: 'pointer' }}
              >
                Đồ: {n} ×
              </span>
            ))}
            {selectedEmblems.map((n) => (
              <span
                key={`em-${n}`}
                onClick={() => toggleUnique(setSelectedEmblems, n)}
                style={{ padding: '2px 8px', borderRadius: 5, background: 'rgba(10,200,185,0.2)', border: '1px solid #0ac8b9', fontSize: 11, cursor: 'pointer' }}
              >
                {n} ×
              </span>
            ))}
            {selectedArtifacts.map((n) => (
              <span
                key={`ar-${n}`}
                onClick={() => toggleUnique(setSelectedArtifacts, n)}
                style={{ padding: '2px 8px', borderRadius: 5, background: 'rgba(245,158,11,0.2)', border: '1px solid #f59e0b', fontSize: 11, cursor: 'pointer' }}
              >
                Tạo tác: {n} ×
              </span>
            ))}
            {selectedRadiants.map((n) => (
              <span
                key={`rd-${n}`}
                onClick={() => toggleUnique(setSelectedRadiants, n)}
                style={{ padding: '2px 8px', borderRadius: 5, background: 'rgba(244,114,182,0.2)', border: '1px solid #f472b6', fontSize: 11, cursor: 'pointer' }}
              >
                {n} ×
              </span>
            ))}
            {selectedAugments.map((n) => (
              <span
                key={`au-${n}`}
                onClick={() => toggleUnique(setSelectedAugments, n)}
                style={{ padding: '2px 8px', borderRadius: 5, background: 'rgba(168,85,247,0.2)', border: '1px solid #a855f7', fontSize: 11, cursor: 'pointer' }}
              >
                Lõi: {n} ×
              </span>
            ))}
            {ownedChamps.map((n) => (
              <span
                key={`ch-${n}`}
                onClick={() => toggleUnique(setOwnedChamps, n)}
                style={{ padding: '2px 8px', borderRadius: 5, background: 'rgba(34,197,94,0.2)', border: '1px solid #4ade80', fontSize: 11, cursor: 'pointer' }}
              >
                Tướng: {n} ×
              </span>
            ))}
          </div>
        )}

        {slammableItems.length > 0 && (
          <div style={{ fontSize: 11.5, color: '#cbd5e1' }}>
            <strong style={{ color: '#0ac8b9' }}>{t.slammable}: </strong>
            {slammableItems.map((it) => localizeItem(it, lang)).join(' • ')}
          </div>
        )}
      </div>

      {/* Ranked Flex Comps */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))', gap: 10 }}>
        {ranked.map(({ comp, score, matchedEmblems, matchedAugs, matchedRadiants, matchedArtifacts, matchedItems, matchedChamps }) => (
          <div
            key={comp.id}
            className="comp-card"
            style={{ cursor: 'default' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                <TierBadge tier={comp.tier} />
                <span style={{ fontWeight: 700, fontSize: 13.5, color: '#f0e6d2', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {comp.name}
                </span>
              </div>
              <SourceBadge source={comp.source} />
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: '#8b9bb4' }}>
              <span style={{ color: '#0ac8b9', fontWeight: 600 }}>{comp.playstyle}</span>
              <span style={{ color: '#c8aa6e', fontWeight: 700 }}>{t.matchScore}: {score} đ</span>
            </div>

            {(matchedEmblems.length > 0 || matchedAugs.length > 0 || matchedRadiants.length > 0 || matchedArtifacts.length > 0 || matchedItems.length > 0 || matchedChamps.length > 0) && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, fontSize: 10.5, color: '#4ade80' }}>
                {matchedEmblems.map((x) => (
                  <span key={x} style={{ background: 'rgba(10,200,185,0.14)', padding: '1px 6px', borderRadius: 4 }}>✓ {x}</span>
                ))}
                {matchedAugs.map((x) => (
                  <span key={x} style={{ background: 'rgba(168,85,247,0.16)', padding: '1px 6px', borderRadius: 4 }}>✓ {x}</span>
                ))}
                {matchedRadiants.map((x) => (
                  <span key={x} style={{ background: 'rgba(244,114,182,0.16)', padding: '1px 6px', borderRadius: 4 }}>✓ {x}</span>
                ))}
                {matchedArtifacts.map((x) => (
                  <span key={x} style={{ background: 'rgba(245,158,11,0.16)', padding: '1px 6px', borderRadius: 4 }}>✓ {x}</span>
                ))}
                {matchedItems.map((x) => (
                  <span key={x} style={{ background: 'rgba(59,130,246,0.16)', padding: '1px 6px', borderRadius: 4 }}>✓ {x}</span>
                ))}
                {matchedChamps.map((x) => (
                  <span key={x} style={{ background: 'rgba(34,197,94,0.16)', padding: '1px 6px', borderRadius: 4 }}>✓ {x}</span>
                ))}
              </div>
            )}

            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
              {comp.board.slice(0, 7).map((u, idx) => (
                <div
                  key={idx}
                  onMouseEnter={(e) => onChampEnter(u.name, u.imageUrl, e)}
                  onMouseMove={onChampMove}
                  onMouseLeave={onChampLeave}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    background: 'rgba(255,255,255,0.04)',
                    borderRadius: 5,
                    padding: '2px 5px',
                    fontSize: 10,
                    color: '#cbd5e1',
                    cursor: 'pointer',
                  }}
                >
                  {u.imageUrl ? <img src={u.imageUrl} alt={u.name} style={{ width: 15, height: 15, borderRadius: 3 }} /> : null}
                  <span>{u.name}</span>
                </div>
              ))}
            </div>

            <button
              onClick={() => onPin(comp)}
              className="btn-gold"
              style={{ marginTop: 'auto', justifyContent: 'center', padding: '6px 10px', fontSize: 11.5 }}
            >
              <Pin size={12} /> Ghim lên Overlay
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};
