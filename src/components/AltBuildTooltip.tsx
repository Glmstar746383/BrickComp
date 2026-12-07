import React, { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ChampionInfo, TraitInfo, UnitTopBuild } from '../types';

interface HoveredChamp {
  name: string;
  imageUrl?: string;
  x: number;
  y: number;
}

interface HoveredTrait {
  name: string;
  count: number;
  x: number;
  y: number;
}

interface AltBuildContextValue {
  altPressed: boolean;
  requireAlt: boolean;
  onChampEnter: (name: string, imageUrl: string | undefined, e: React.MouseEvent) => void;
  onChampMove: (e: React.MouseEvent) => void;
  onChampLeave: () => void;
  onTraitEnter: (name: string, activeCount: number, e: React.MouseEvent) => void;
  onTraitMove: (e: React.MouseEvent) => void;
  onTraitLeave: () => void;
}

const AltBuildContext = createContext<AltBuildContextValue>({
  altPressed: false,
  requireAlt: true,
  onChampEnter: () => {},
  onChampMove: () => {},
  onChampLeave: () => {},
  onTraitEnter: () => {},
  onTraitMove: () => {},
  onTraitLeave: () => {},
});

export function useAltBuildHover() {
  return useContext(AltBuildContext);
}

function stripDiacritics(s: string): string {
  return String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd');
}

function normChampKey(s: string): string {
  return stripDiacritics(s)
    .toLowerCase()
    .replace(/^(da_|tft\d+_|tft_)/i, '')
    .replace(/[^a-z0-9]/g, '');
}

function normTraitKey(s: string): string {
  return stripDiacritics(s)
    .toLowerCase()
    .replace(/^(da_|tft\d+_|tft_trait_|tft_)/i, '')
    .replace(/(19|18|17)$/, '')
    .replace(/[^a-z0-9]/g, '');
}

const COST_COLORS: Record<number, string> = {
  1: '#9ca3af',
  2: '#22c55e',
  3: '#3b82f6',
  4: '#a855f7',
  5: '#f59e0b',
  7: '#f43f5e',
};

export const AltBuildProvider: React.FC<{
  unitTopBuilds?: Record<string, UnitTopBuild[]>;
  champions?: ChampionInfo[];
  traits?: TraitInfo[];
  requireAlt?: boolean;
  children: React.ReactNode;
}> = ({ unitTopBuilds, champions, traits, requireAlt = true, children }) => {
  const [altPressed, setAltPressed] = useState(false);
  const [hovered, setHovered] = useState<HoveredChamp | null>(null);
  const [hoveredTrait, setHoveredTrait] = useState<HoveredTrait | null>(null);
  const popupRef = useRef<HTMLDivElement | null>(null);
  const traitPopupRef = useRef<HTMLDivElement | null>(null);
  const [popupSize, setPopupSize] = useState({ w: 390, h: 360 });
  const [traitPopupSize, setTraitPopupSize] = useState({ w: 330, h: 280 });

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Alt') setAltPressed(true);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Alt') setAltPressed(false);
    };
    const onBlur = () => setAltPressed(false);

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  const champIndex = useMemo(() => {
    const map: Record<string, ChampionInfo> = {};
    for (const c of champions || []) {
      if (c.name) map[normChampKey(c.name)] = c;
      if (c.key) map[normChampKey(c.key)] = c;
      if (c.id) map[normChampKey(c.id)] = c;
    }
    return map;
  }, [champions]);

  const traitIndex = useMemo(() => {
    const map: Record<string, TraitInfo> = {};
    for (const tr of traits || []) {
      if (tr.name) map[normTraitKey(tr.name)] = tr;
      if (tr.key) map[normTraitKey(tr.key)] = tr;
      if (tr.id) map[normTraitKey(tr.id)] = tr;
    }
    return map;
  }, [traits]);

  const ctxValue = useMemo<AltBuildContextValue>(
    () => ({
      altPressed,
      requireAlt,
      onChampEnter: (name, imageUrl, e) => {
        if (e.altKey) setAltPressed(true);
        setHoveredTrait(null);
        setHovered({ name, imageUrl, x: e.clientX, y: e.clientY });
      },
      onChampMove: (e) => {
        if (e.altKey !== altPressed) setAltPressed(e.altKey);
        setHovered((prev) => (prev ? { ...prev, x: e.clientX, y: e.clientY } : null));
      },
      onChampLeave: () => setHovered(null),
      onTraitEnter: (name, activeCount, e) => {
        if (e.altKey) setAltPressed(true);
        setHovered(null);
        setHoveredTrait({ name, count: activeCount, x: e.clientX, y: e.clientY });
      },
      onTraitMove: (e) => {
        if (e.altKey !== altPressed) setAltPressed(e.altKey);
        setHoveredTrait((prev) => (prev ? { ...prev, x: e.clientX, y: e.clientY } : null));
      },
      onTraitLeave: () => setHoveredTrait(null),
    }),
    [altPressed, requireAlt]
  );

  const champInfo = useMemo(() => {
    if (!hovered) return null;
    const k = normChampKey(hovered.name);
    return champIndex[k] || null;
  }, [hovered, champIndex]);

  const builds = useMemo(() => {
    if (!hovered || !unitTopBuilds) return [];
    const k = normChampKey(hovered.name);
    if (unitTopBuilds[k]?.length) return unitTopBuilds[k];
    if (champInfo?.key) {
      const k2 = normChampKey(champInfo.key);
      if (unitTopBuilds[k2]?.length) return unitTopBuilds[k2];
    }
    return [];
  }, [hovered, unitTopBuilds, champInfo]);

  const triggerActive = !requireAlt || altPressed;
  const showPopup = Boolean(triggerActive && hovered);
  const traitInfo = useMemo(() => {
    if (!hoveredTrait) return null;
    return traitIndex[normTraitKey(hoveredTrait.name)] || null;
  }, [hoveredTrait, traitIndex]);
  const showTraitPopup = Boolean(triggerActive && hoveredTrait && !hovered);
  const compact = typeof window !== 'undefined' && window.innerWidth < 540;
  const popupWidth = compact ? Math.min(365, Math.max(280, window.innerWidth - 16)) : 395;
  const traitPopupWidth = compact ? Math.min(340, Math.max(250, window.innerWidth - 16)) : 335;

  useLayoutEffect(() => {
    if (showPopup && popupRef.current) {
      const rect = popupRef.current.getBoundingClientRect();
      if (rect.height > 20 && (Math.abs(rect.height - popupSize.h) > 6 || Math.abs(rect.width - popupSize.w) > 6)) {
        setPopupSize({ w: rect.width, h: rect.height });
      }
    }
  }, [showPopup, hovered?.name, compact]);

  useLayoutEffect(() => {
    if (showTraitPopup && traitPopupRef.current) {
      const rect = traitPopupRef.current.getBoundingClientRect();
      if (rect.height > 20 && (Math.abs(rect.height - traitPopupSize.h) > 6 || Math.abs(rect.width - traitPopupSize.w) > 6)) {
        setTraitPopupSize({ w: rect.width, h: rect.height });
      }
    }
  }, [showTraitPopup, hoveredTrait?.name, compact]);

  let popupLeft = 8;
  let popupTop = 8;
  if (hovered && typeof window !== 'undefined') {
    const pad = 8;
    const effW = popupWidth;
    const effH = Math.min(popupSize.h, window.innerHeight - pad * 2);
    if (compact) {
      popupLeft = Math.max(pad, Math.round((window.innerWidth - effW) / 2));
      popupTop = Math.max(pad, Math.min(window.innerHeight - effH - pad, hovered.y > window.innerHeight / 2 ? pad : window.innerHeight - effH - pad));
    } else {
      const preferRight = hovered.x + 16 + effW <= window.innerWidth - pad;
      popupLeft = preferRight
        ? hovered.x + 16
        : Math.max(pad, hovered.x - effW - 14);
      popupTop = Math.max(pad, Math.min(window.innerHeight - effH - pad, hovered.y + 14));
    }
  }

  let traitLeft = 8;
  let traitTop = 8;
  if (hoveredTrait && typeof window !== 'undefined') {
    const pad = 8;
    const effW = traitPopupWidth;
    const effH = Math.min(traitPopupSize.h, window.innerHeight - pad * 2);
    if (compact) {
      traitLeft = Math.max(pad, Math.round((window.innerWidth - effW) / 2));
      traitTop = Math.max(pad, Math.min(window.innerHeight - effH - pad, hoveredTrait.y > window.innerHeight / 2 ? pad : window.innerHeight - effH - pad));
    } else {
      const preferRight = hoveredTrait.x + 14 + effW <= window.innerWidth - pad;
      traitLeft = preferRight
        ? hoveredTrait.x + 14
        : Math.max(pad, hoveredTrait.x - effW - 14);
      traitTop = Math.max(pad, Math.min(window.innerHeight - effH - pad, hoveredTrait.y + 12));
    }
  }

  const displayImg = hovered?.imageUrl || champInfo?.imageUrl;
  const cost = champInfo?.cost || 0;
  const costColor = COST_COLORS[cost] || '#c8aa6e';
  const maxBuildsToShow = compact ? 2 : 3;

  return (
    <AltBuildContext.Provider value={ctxValue}>
      {children}
      {showPopup && hovered && (
        <div
          ref={popupRef}
          data-testid="alt-build-popup"
          style={{
            position: 'fixed',
            left: popupLeft,
            top: popupTop,
            zIndex: 9999,
            width: popupWidth,
            maxHeight: typeof window !== 'undefined' ? window.innerHeight - 16 : 640,
            overflow: 'hidden',
            background: 'rgba(11, 15, 23, 0.97)',
            border: `1px solid ${champInfo?.unlockRule ? 'rgba(245, 158, 11, 0.65)' : 'rgba(200, 170, 110, 0.58)'}`,
            borderRadius: 11,
            padding: compact ? '8px 10px' : '11px 13px',
            boxShadow: '0 16px 42px rgba(0, 0, 0, 0.78)',
            pointerEvents: 'none',
            backdropFilter: 'blur(10px)',
            display: 'flex',
            flexDirection: 'column',
            gap: compact ? 6 : 8,
          }}
        >
          {/* 1. Champion Header */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 9, paddingBottom: compact ? 5 : 7, borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
            {displayImg ? (
              <img
                src={displayImg}
                alt={hovered.name}
                style={{
                  width: compact ? 32 : 38,
                  height: compact ? 32 : 38,
                  borderRadius: 7,
                  objectFit: 'cover',
                  border: `2px solid ${costColor}`,
                  flexShrink: 0,
                }}
              />
            ) : null}
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                <strong style={{ fontSize: compact ? 13 : 14.5, color: '#f0e6d2' }}>{champInfo?.name || hovered.name}</strong>
                {cost > 0 && (
                  <span
                    style={{
                      fontSize: 10.5,
                      fontWeight: 800,
                      color: costColor,
                      background: 'rgba(255,255,255,0.06)',
                      border: `1px solid ${costColor}55`,
                      borderRadius: 4,
                      padding: '0px 5px',
                    }}
                  >
                    {cost} vàng
                  </span>
                )}
                {champInfo?.role && (
                  <span style={{ fontSize: 10, color: '#94a3b8' }}>• {champInfo.role}</span>
                )}
              </div>
              {champInfo && champInfo.traits.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 3 }}>
                  {champInfo.traits.map((tr) => (
                    <span
                      key={tr}
                      style={{
                        fontSize: 10,
                        padding: '1px 6px',
                        borderRadius: 4,
                        background: 'rgba(10, 200, 185, 0.14)',
                        border: '1px solid rgba(10, 200, 185, 0.3)',
                        color: '#67e8f9',
                        fontWeight: 600,
                      }}
                    >
                      {tr}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* 2. Unlock Condition (only for unlockable champions) */}
          {champInfo?.unlockRule?.vi && (
            <div
              data-testid="alt-unlock-box"
              style={{
                background: 'rgba(245, 158, 11, 0.13)',
                border: '1px solid rgba(245, 158, 11, 0.45)',
                borderRadius: 7,
                padding: compact ? '5px 8px' : '6px 9px',
                fontSize: compact ? 10.5 : 11.5,
                lineHeight: 1.35,
                color: '#fde68a',
              }}
            >
              <strong style={{ color: '#fbbf24' }}>🔓 Cách mở khóa: </strong>
              {champInfo.unlockRule.vi}
            </div>
          )}

          {/* 3. Champion Skill */}
          {champInfo?.skill && (champInfo.skill.name || champInfo.skill.desc) && (
            <div
              data-testid="alt-skill-box"
              style={{
                background: 'rgba(255, 255, 255, 0.035)',
                border: '1px solid rgba(200, 170, 110, 0.2)',
                borderRadius: 8,
                padding: compact ? '6px 8px' : '8px 10px',
                display: 'flex',
                flexDirection: 'column',
                gap: 5,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
                  {champInfo.skill.imageUrl ? (
                    <img
                      src={champInfo.skill.imageUrl}
                      alt={champInfo.skill.name}
                      style={{
                        width: compact ? 24 : 28,
                        height: compact ? 24 : 28,
                        borderRadius: 5,
                        border: '1px solid rgba(200, 170, 110, 0.45)',
                        objectFit: 'cover',
                        flexShrink: 0,
                      }}
                    />
                  ) : null}
                  <span style={{ fontSize: compact ? 11.5 : 12.5, fontWeight: 700, color: '#f0e6d2', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {champInfo.skill.name || 'Kỹ năng'}
                  </span>
                </div>
                {champInfo.stats.maxMana > 0 && (
                  <span
                    style={{
                      fontSize: 10.5,
                      fontWeight: 700,
                      color: '#60a5fa',
                      background: 'rgba(59, 130, 246, 0.14)',
                      border: '1px solid rgba(59, 130, 246, 0.32)',
                      borderRadius: 5,
                      padding: '1px 6px',
                      flexShrink: 0,
                    }}
                  >
                    ⚡ {champInfo.stats.startingMana}/{champInfo.stats.maxMana}
                  </span>
                )}
              </div>

              {champInfo.skill.desc && (
                <div
                  style={{
                    fontSize: compact ? 10.5 : 11,
                    color: '#cbd5e1',
                    lineHeight: 1.4,
                    whiteSpace: 'pre-line',
                    maxHeight: compact ? 92 : 165,
                    overflow: 'hidden',
                  }}
                >
                  {champInfo.skill.desc}
                </div>
              )}

              {!compact && (champInfo.stats.hp.length > 0 || champInfo.stats.range > 0) && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, fontSize: 10, color: '#8b9bb4', paddingTop: 3, borderTop: '1px solid rgba(255,255,255,0.06)' }}>
                  {champInfo.stats.hp.length > 0 && <span>Máu: {champInfo.stats.hp.join('/')}</span>}
                  {champInfo.stats.armor > 0 && <span>Giáp/KP: {champInfo.stats.armor}/{champInfo.stats.mr}</span>}
                  {champInfo.stats.attackSpeed > 0 && <span>AS: {champInfo.stats.attackSpeed}</span>}
                  {champInfo.stats.range > 0 && <span>Tầm: {champInfo.stats.range}</span>}
                </div>
              )}
            </div>
          )}

          {/* 4. Top Recommended Item Builds */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: compact ? 4 : 6 }}>
            <div style={{ fontSize: 10.5, fontWeight: 700, color: '#c8aa6e', letterSpacing: 0.2 }}>
              Top trang bị đề xuất
            </div>

            {builds.length > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: compact ? 4 : 6 }}>
                {builds.slice(0, maxBuildsToShow).map((b, idx) => (
                  <div
                    key={idx}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                      {b.items.map((it, i) =>
                        it.imageUrl ? (
                          <img
                            key={i}
                            src={it.imageUrl}
                            alt={it.name}
                            title={it.name}
                            style={{
                              width: compact ? 26 : 30,
                              height: compact ? 26 : 30,
                              borderRadius: 5,
                              border: '1px solid rgba(200, 170, 110, 0.4)',
                              objectFit: 'cover',
                            }}
                          />
                        ) : (
                          <span
                            key={i}
                            style={{
                              fontSize: 9.5,
                              padding: '3px 5px',
                              borderRadius: 4,
                              background: '#1c2536',
                              color: '#f0e6d2',
                            }}
                          >
                            {it.name}
                          </span>
                        )
                      )}
                    </div>
                    <div style={{ textAlign: 'right', flexShrink: 0 }}>
                      <div style={{ fontSize: compact ? 13 : 14.5, fontWeight: 800, color: '#f0e6d2', lineHeight: 1.05 }}>
                        {b.avg.toFixed(2)}
                      </div>
                      <div style={{ fontSize: 9.5, color: '#8b9bb4' }}>Hạng TB</div>
                    </div>
                  </div>
                ))}
              </div>
            ) : champInfo && champInfo.recommendItems.length > 0 ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                {champInfo.recommendItems.slice(0, 5).map((it, i) =>
                  it.imageUrl ? (
                    <img
                      key={i}
                      src={it.imageUrl}
                      alt={it.name}
                      title={it.name}
                      style={{
                        width: compact ? 26 : 30,
                        height: compact ? 26 : 30,
                        borderRadius: 5,
                        border: '1px solid rgba(200, 170, 110, 0.4)',
                        objectFit: 'cover',
                      }}
                    />
                  ) : (
                    <span key={i} style={{ fontSize: 10, padding: '2px 6px', borderRadius: 4, background: '#1c2536', color: '#f0e6d2' }}>
                      {it.name}
                    </span>
                  )
                )}
              </div>
            ) : (
              <div style={{ fontSize: 11, color: '#8b9bb4' }}>
                Chưa có dữ liệu 3 món thống kê cho tướng này.
              </div>
            )}
          </div>
        </div>
      )}
      {showTraitPopup && hoveredTrait && (() => {
        const activeCount = hoveredTrait.count;
        const levels = traitInfo?.levels || [];
        let activeLevelCount = -1;
        for (const lv of levels) {
          if (lv.count <= activeCount) activeLevelCount = lv.count;
        }
        return (
          <div
            ref={traitPopupRef}
            data-testid="alt-trait-popup"
            style={{
              position: 'fixed',
              left: traitLeft,
              top: traitTop,
              zIndex: 9999,
              width: traitPopupWidth,
              maxHeight: typeof window !== 'undefined' ? window.innerHeight - 16 : 560,
              overflow: 'hidden',
              background: 'rgba(17, 20, 27, 0.98)',
              border: '1px solid rgba(200, 170, 110, 0.45)',
              borderRadius: 10,
              padding: compact ? '9px 11px' : '11px 13px',
              boxShadow: '0 16px 42px rgba(0, 0, 0, 0.82)',
              pointerEvents: 'none',
              backdropFilter: 'blur(10px)',
              display: 'flex',
              flexDirection: 'column',
              gap: compact ? 6 : 8,
            }}
          >
            {/* Header */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              {traitInfo?.imageUrl ? (
                <img
                  src={traitInfo.imageUrl}
                  alt={traitInfo.name}
                  style={{ width: compact ? 18 : 20, height: compact ? 18 : 20, objectFit: 'contain', flexShrink: 0 }}
                />
              ) : null}
              <strong style={{ fontSize: compact ? 14 : 15.5, color: '#ffffff', fontWeight: 800 }}>
                {activeCount} {traitInfo?.name || hoveredTrait.name}
              </strong>
            </div>

            {/* Description */}
            {traitInfo?.desc ? (
              <div style={{ fontSize: compact ? 11 : 12, color: '#d1d5db', lineHeight: 1.45, whiteSpace: 'pre-line' }}>
                {traitInfo.desc}
              </div>
            ) : null}

            {/* Breakpoints */}
            {levels.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                {levels.map((lv, idx) => {
                  const isActive = lv.count === activeLevelCount;
                  return (
                    <div
                      key={idx}
                      style={{
                        fontSize: compact ? 11 : 12,
                        lineHeight: 1.38,
                        color: isActive ? '#ffffff' : '#8b9bb4',
                        fontWeight: isActive ? 700 : 400,
                      }}
                    >
                      ({lv.count}) {lv.desc || `Kích hoạt mốc ${lv.count}`}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Champions */}
            {traitInfo?.champions && traitInfo.champions.length > 0 && (
              <div style={{ borderTop: '1px solid rgba(255,255,255,0.1)', paddingTop: 7, display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                <span style={{ fontSize: compact ? 11 : 12, color: '#cbd5e1', fontWeight: 600 }}>Tướng:</span>
                {traitInfo.champions.map((ch, idx) => {
                  const cColor = COST_COLORS[ch.cost] || '#c8aa6e';
                  return ch.imageUrl ? (
                    <img
                      key={`${ch.name}-${idx}`}
                      src={ch.imageUrl}
                      alt={ch.name}
                      style={{
                        width: compact ? 26 : 30,
                        height: compact ? 26 : 30,
                        borderRadius: 5,
                        objectFit: 'cover',
                        border: `2px solid ${cColor}`,
                      }}
                    />
                  ) : (
                    <span
                      key={`${ch.name}-${idx}`}
                      style={{
                        fontSize: 10,
                        padding: '2px 5px',
                        borderRadius: 4,
                        border: `1px solid ${cColor}`,
                        color: '#f0e6d2',
                      }}
                    >
                      {ch.name}
                    </span>
                  );
                })}
              </div>
            )}
          </div>
        );
      })()}
    </AltBuildContext.Provider>
  );
};
