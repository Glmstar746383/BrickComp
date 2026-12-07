import React, { useEffect, useMemo, useRef, useState } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import {
  Lock,
  Unlock,
  ShieldCheck,
  X,
  Eye,
  Search,
  Minus,
  Plus,
  RefreshCw,
  Pin,
  PinOff,
  ExternalLink,
  Sparkles,
} from 'lucide-react';
import { api } from '../api';
import { BAG_SIZES, SHOP_ODDS } from '../data/tftStatic';
import type { MetaSnapshot, OverlayState, SourceName, UnifiedComp } from '../types';
import { HexBoard } from './HexBoard';
import { SourceBadge, TierBadge } from './Badges';
import { TraitBadges } from './TraitBadges';
import { useAltBuildHover } from './AltBuildTooltip';

type OverlayTab = 'board' | 'items' | 'unlock' | 'guide' | 'odds';
type ResizeDir = 'East' | 'South' | 'SouthEast';

const DEFAULT_W = 450;
const DEFAULT_H = 415;

export const OverlayApp: React.FC = () => {
  const { onChampEnter, onChampMove, onChampLeave } = useAltBuildHover();
  const [comp, setComp] = useState<UnifiedComp | null>(null);
  const [meta, setMeta] = useState<MetaSnapshot | null>(null);
  const [state, setState] = useState<OverlayState>({ visible: true, clickThrough: false, opacity: 0.94 });
  const [collapsed, setCollapsed] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [tab, setTab] = useState<OverlayTab>('board');
  const [query, setQuery] = useState('');
  const [sourceFilter, setSourceFilter] = useState<'ALL' | SourceName>('ALL');
  const [winSize, setWinSize] = useState(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : DEFAULT_W,
    h: typeof window !== 'undefined' ? window.innerHeight : DEFAULT_H,
  }));
  const expandedSizeRef = useRef({ w: DEFAULT_W, h: DEFAULT_H });
  const prevViewModeRef = useRef<'collapsed' | 'picker' | 'empty' | 'comp' | null>(null);

  useEffect(() => {
    document.documentElement.classList.add('overlay-html');
    document.body.classList.add('overlay-body');
    api.getPinnedComp().then(setComp).catch(() => {});
    api.getOverlayState().then(setState).catch(() => {});
    api.getOverlayMeta().then(setMeta).catch(() => {});
    const unsub1 = api.onPinnedUpdated((pinned) => {
      setComp(pinned);
      if (pinned) {
        setPickerOpen(false);
        setCollapsed(false);
      }
    });
    const unsub2 = api.onOverlayStateChanged(setState);
    const unsub3 = api.onMetaUpdated(setMeta);
    const onWinResize = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      setWinSize({ w, h });
      if (h >= 180) {
        expandedSizeRef.current = { w, h };
      }
    };
    window.addEventListener('resize', onWinResize);
    return () => {
      document.documentElement.classList.remove('overlay-html');
      document.body.classList.remove('overlay-body');
      window.removeEventListener('resize', onWinResize);
      unsub1();
      unsub2();
      unsub3();
    };
  }, []);

  const baseW = 450;
  const baseH = collapsed ? 44 : pickerOpen ? 455 : !comp ? 155 : 415;

  const scale = useMemo(() => {
    if (collapsed) {
      return Math.max(0.58, Math.min(2.4, winSize.w / baseW));
    }
    return Math.max(0.58, Math.min(2.4, Math.min(winSize.w / baseW, winSize.h / baseH)));
  }, [collapsed, winSize.w, winSize.h, baseW, baseH]);

  useEffect(() => {
    const mode: 'collapsed' | 'picker' | 'empty' | 'comp' = collapsed
      ? 'collapsed'
      : pickerOpen
      ? 'picker'
      : !comp
      ? 'empty'
      : 'comp';
    const prev = prevViewModeRef.current;
    prevViewModeRef.current = mode;

    if (mode === 'collapsed') {
      api.resizeOverlay(expandedSizeRef.current.w, Math.round(44 * Math.max(0.65, scale))).catch(() => {});
    } else if (prev === 'collapsed') {
      api.resizeOverlay(expandedSizeRef.current.w, expandedSizeRef.current.h).catch(() => {});
    } else if (mode === 'picker' && winSize.h < 340) {
      api.resizeOverlay(Math.max(expandedSizeRef.current.w, 450), 455).catch(() => {});
    } else if (mode === 'comp' && (prev === 'empty' || prev === null) && winSize.h < 220) {
      const targetH = Math.max(expandedSizeRef.current.h, 415);
      api.resizeOverlay(Math.max(expandedSizeRef.current.w, 450), targetH).catch(() => {});
    }
  }, [collapsed, pickerOpen, comp]);

  const startResize = (dir: ResizeDir, e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();

    if (typeof window !== 'undefined' && window.__TAURI_INTERNALS__) {
      getCurrentWindow()
        .startResizeDragging(dir)
        .catch(() => startJsResize(dir, e.screenX, e.screenY));
      return;
    }
    startJsResize(dir, e.screenX, e.screenY);
  };

  const startJsResize = (dir: ResizeDir, startX: number, startY: number) => {
    const startW = window.innerWidth;
    const startH = window.innerHeight;
    let rafId = 0;

    const onMove = (ev: PointerEvent) => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        const dx = ev.screenX - startX;
        const dy = ev.screenY - startY;
        const nextW = dir === 'South' ? startW : Math.max(260, Math.min(1400, Math.round(startW + dx)));
        const nextH = dir === 'East' ? startH : Math.max(44, Math.min(1200, Math.round(startH + dy)));
        if (nextH >= 180) {
          expandedSizeRef.current = { w: nextW, h: nextH };
        }
        api.resizeOverlay(nextW, nextH).catch(() => {});
      });
    };

    const onUp = () => {
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const resetSize = (e: React.MouseEvent) => {
    e.stopPropagation();
    expandedSizeRef.current = { w: DEFAULT_W, h: DEFAULT_H };
    setCollapsed(false);
    api.resizeOverlay(DEFAULT_W, DEFAULT_H).catch(() => {});
  };

  const allComps = meta?.comps || [];

  const topQuickComps = useMemo(() => {
    return allComps.filter((c) => c.tier.startsWith('S')).slice(0, 3);
  }, [allComps]);

  const filteredComps = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allComps
      .filter((c) => {
        if (sourceFilter !== 'ALL' && c.source !== sourceFilter) return false;
        if (!q) return true;
        const hay = `${c.name} ${c.champions.join(' ')} ${c.traits.join(' ')} ${c.playstyle}`.toLowerCase();
        return hay.includes(q);
      })
      .slice(0, 50);
  }, [allComps, query, sourceFilter]);

  const poolSummary = useMemo(() => {
    const countsByCost: Record<number, number> = {};
    for (const ch of meta?.champions || []) {
      const c = Number(ch.cost || 0);
      if (c >= 1 && c <= 5) {
        countsByCost[c] = (countsByCost[c] || 0) + 1;
      }
    }
    return BAG_SIZES.map((b) => {
      const unitCount = countsByCost[b.cost] && countsByCost[b.cost] > 5 ? countsByCost[b.cost] : b.uniqueUnits;
      return {
        ...b,
        unitCount,
        totalPool: unitCount * b.copies,
      };
    });
  }, [meta?.champions]);

  const handlePin = async (target: UnifiedComp) => {
    const saved = await api.pinComp(target);
    setComp(saved);
    setPickerOpen(false);
    setCollapsed(false);
  };

  const handleUnpin = async () => {
    await api.pinComp(null);
    setComp(null);
  };

  const unlockCount = comp?.unlockRules?.length || 0;

  return (
    <div
      data-testid="overlay-root"
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        opacity: state.opacity,
        background: 'rgba(11, 14, 20, 0.9)',
        border: state.clickThrough
          ? '1px solid rgba(245, 158, 11, 0.65)'
          : '1px solid rgba(200, 170, 110, 0.48)',
        borderRadius: 10,
        backdropFilter: 'blur(10px)',
        color: '#e6edf3',
        overflow: 'hidden',
      }}
    >
      {/* Scaled content container so resizing scales everything proportionally */}
      <div
        style={{
          width: '100%',
          height: '100%',
          padding: '7px 9px',
          display: 'flex',
          flexDirection: 'column',
          gap: 6,
          zoom: scale,
          overflow: 'hidden',
        }}
      >
        {/* Top Drag Bar */}
        <div
          className="drag-region"
          data-tauri-drag-region
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 5,
            paddingBottom: collapsed ? 0 : 5,
            borderBottom: collapsed ? 'none' : '1px solid rgba(200, 170, 110, 0.18)',
            cursor: 'move',
            flexShrink: 0,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
            <ShieldCheck size={14} color="#22c55e" style={{ flexShrink: 0 }} />
            {comp ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 5, minWidth: 0 }}>
                <TierBadge tier={comp.tier} />
                <span
                  style={{
                    fontSize: 12,
                    fontWeight: 700,
                    color: '#f0e6d2',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {comp.name}
                </span>
              </div>
            ) : (
              <span style={{ fontSize: 12, fontWeight: 700, color: '#c8aa6e', whiteSpace: 'nowrap' }}>
                Chọn đội hình để chốt
              </span>
            )}
          </div>

          <div className="no-drag" style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
            <button
              onClick={() => api.scanAugments()}
              title="Quét 3 Lõi Công Nghệ trên màn hình (Alt+A)"
              style={{
                background: 'rgba(10, 200, 185, 0.16)',
                border: '1px solid rgba(10, 200, 185, 0.45)',
                color: '#67e8f9',
                borderRadius: 5,
                padding: '2px 6px',
                fontSize: 10,
                fontWeight: 700,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 3,
              }}
            >
              <Sparkles size={10} /> Lõi
            </button>

            <button
              data-testid="overlay-picker-btn"
              onClick={() => {
                setCollapsed(false);
                setPickerOpen((p) => !p);
              }}
              style={{
                background: pickerOpen ? '#c8aa6e' : 'rgba(200,170,110,0.2)',
                border: '1px solid rgba(200,170,110,0.55)',
                color: pickerOpen ? '#0b0e14' : '#f0e6d2',
                borderRadius: 5,
                padding: '2px 7px',
                fontSize: 10.5,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              {comp ? (pickerOpen ? 'Đóng' : 'Đổi') : 'Tra bài'}
            </button>

            {comp && (
              <button
                onClick={handleUnpin}
                title="Bỏ chốt"
                style={{
                  background: 'rgba(255,255,255,0.06)',
                  border: '1px solid rgba(255,255,255,0.14)',
                  color: '#cbd5e1',
                  borderRadius: 5,
                  padding: '2px 5px',
                  fontSize: 10,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                }}
              >
                <PinOff size={11} />
              </button>
            )}

            <Eye size={11} color="#8b9bb4" style={{ marginLeft: 1 }} />
            <input
              data-testid="overlay-opacity-slider"
              type="range"
              min={0.3}
              max={1}
              step={0.05}
              value={state.opacity}
              onChange={(e) => {
                const val = Number(e.target.value);
                setState((prev) => ({ ...prev, opacity: val }));
                api.setOverlayOpacity(val).catch(() => {});
              }}
              style={{ width: 42, accentColor: '#c8aa6e', cursor: 'pointer' }}
              title={`Độ mờ: ${Math.round(state.opacity * 100)}%`}
            />

            <button
              onClick={() => api.setOverlayClickThrough(!state.clickThrough)}
              title="Alt+L: Khóa click xuyên game"
              style={{
                background: state.clickThrough ? 'rgba(245,158,11,0.28)' : 'rgba(255,255,255,0.06)',
                border: '1px solid rgba(200,170,110,0.35)',
                color: state.clickThrough ? '#fbbf24' : '#f0e6d2',
                borderRadius: 5,
                padding: '2px 5px',
                fontSize: 10,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 2,
              }}
            >
              {state.clickThrough ? <Lock size={10} /> : <Unlock size={10} />}
              Alt+L
            </button>

            <button
              onClick={() => setCollapsed((c) => !c)}
              title={collapsed ? 'Mở rộng' : 'Thu gọn'}
              style={{
                background: 'rgba(255,255,255,0.06)',
                border: 'none',
                color: '#cbd5e1',
                borderRadius: 4,
                cursor: 'pointer',
                padding: '2px 4px',
                display: 'inline-flex',
              }}
            >
              {collapsed ? <Plus size={12} /> : <Minus size={12} />}
            </button>

            <button
              onClick={() => api.toggleOverlay()}
              title="Ẩn Overlay (Alt+P)"
              style={{
                background: 'transparent',
                border: 'none',
                color: '#8b9bb4',
                cursor: 'pointer',
                padding: 2,
                display: 'inline-flex',
              }}
            >
              <X size={13} />
            </button>
          </div>
        </div>

        {state.clickThrough && !collapsed && (
          <div
            style={{
              fontSize: 10,
              color: '#fbbf24',
              background: 'rgba(245, 158, 11, 0.14)',
              border: '1px solid rgba(245, 158, 11, 0.35)',
              borderRadius: 5,
              padding: '2px 7px',
              textAlign: 'center',
              flexShrink: 0,
            }}
          >
            Đang khóa chuột xuyên qua game — Nhấn <strong>Alt+L</strong> để mở khóa
          </div>
        )}

        {!collapsed && pickerOpen && (
          <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={{ display: 'flex', gap: 5 }}>
              <div style={{ flex: 1, position: 'relative' }}>
                <Search size={12} color="#8b9bb4" style={{ position: 'absolute', left: 8, top: 8 }} />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Tìm đội hình, tướng, tộc hệ..."
                  autoFocus
                  style={{
                    width: '100%',
                    padding: '6px 8px 6px 26px',
                    borderRadius: 6,
                    background: '#0e131c',
                    border: '1px solid rgba(200,170,110,0.28)',
                    color: '#e6edf3',
                    fontSize: 11.5,
                    outline: 'none',
                  }}
                />
              </div>
              <button
                onClick={() => api.showMainWindow()}
                title="Mở cửa sổ chính (Alt+D)"
                style={{
                  background: '#161e2d',
                  border: '1px solid rgba(255,255,255,0.12)',
                  color: '#cbd5e1',
                  borderRadius: 6,
                  padding: '0 8px',
                  fontSize: 11,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                }}
              >
                <ExternalLink size={11} /> App
              </button>
            </div>

            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
              {(['ALL', 'CoachingTFT', 'MetaTFT', 'OP.GG', 'TFTactics', 'LoLChess'] as const).map((s) => (
                <button
                  key={s}
                  onClick={() => setSourceFilter(s)}
                  style={{
                    padding: '3px 7px',
                    borderRadius: 5,
                    border: sourceFilter === s ? '1px solid #c8aa6e' : '1px solid rgba(255,255,255,0.08)',
                    background: sourceFilter === s ? 'rgba(200,170,110,0.2)' : '#121824',
                    color: sourceFilter === s ? '#f0e6d2' : '#8b9bb4',
                    fontSize: 10.5,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  {s === 'ALL' ? `Tất cả (${allComps.length})` : s}
                </button>
              ))}
            </div>

            <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 5, paddingRight: 2 }}>
              {filteredComps.map((c) => (
                <div
                  key={c.id}
                  onClick={() => handlePin(c)}
                  style={{
                    padding: '7px 9px',
                    borderRadius: 7,
                    background: comp?.id === c.id ? 'rgba(200,170,110,0.18)' : 'rgba(22, 30, 45, 0.9)',
                    border: comp?.id === c.id ? '1px solid #c8aa6e' : '1px solid rgba(255,255,255,0.07)',
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 3,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                      <TierBadge tier={c.tier} />
                      <span style={{ fontSize: 12, fontWeight: 700, color: '#f0e6d2', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {c.name}
                      </span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexShrink: 0 }}>
                      <SourceBadge source={c.source} />
                      <Pin size={12} color="#c8aa6e" />
                    </div>
                  </div>
                  <div style={{ fontSize: 10.5, color: '#8b9bb4', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    <span style={{ color: '#0ac8b9', fontWeight: 600 }}>{c.playstyle}</span> • {c.champions.slice(0, 6).join(', ')}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {!collapsed && !pickerOpen && !comp && (
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <button
                onClick={() => setPickerOpen(true)}
                style={{
                  padding: '7px 14px',
                  borderRadius: 7,
                  background: 'linear-gradient(135deg, #f59e0b, #c8aa6e)',
                  border: 'none',
                  color: '#0b0e14',
                  fontWeight: 800,
                  fontSize: 12,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  flexShrink: 0,
                }}
              >
                <Search size={13} /> Tra đội hình ({allComps.length})
              </button>
              <span style={{ fontSize: 11, color: '#94a3b8', lineHeight: 1.35 }}>
                Chốt nhanh bài hoặc bấm <strong style={{ color: '#67e8f9' }}>Alt+A</strong> để xem Tier vòng chọn Lõi.
              </span>
            </div>

            <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
              {topQuickComps.length > 0 ? (
                topQuickComps.map((qc) => (
                  <button
                    key={qc.id}
                    onClick={() => handlePin(qc)}
                    style={{
                      padding: '4px 8px',
                      borderRadius: 6,
                      background: '#161e2d',
                      border: '1px solid rgba(200,170,110,0.32)',
                      color: '#f0e6d2',
                      fontSize: 10.5,
                      fontWeight: 600,
                      cursor: 'pointer',
                      maxWidth: 135,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                    title={qc.name}
                  >
                    [S] {qc.name}
                  </button>
                ))
              ) : (
                <span style={{ fontSize: 10.5, color: '#8b9bb4', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <RefreshCw size={11} /> Đang tải dữ liệu đội hình sống...
                </span>
              )}
            </div>
          </div>
        )}

        {!collapsed && !pickerOpen && comp && (
          <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, flexShrink: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11, color: '#0ac8b9', fontWeight: 600 }}>
                <SourceBadge source={comp.source} />
                <span>{comp.playstyle}</span>
                {comp.levelPlan ? <span>• {comp.levelPlan}</span> : null}
              </div>
              <span style={{ fontSize: 9.5, color: '#8b9bb4' }}>Giữ Alt + rê tướng / tộc hệ</span>
            </div>

            <div style={{ display: 'flex', gap: 3, flexShrink: 0 }}>
              {(
                [
                  ['board', 'Bàn cờ'],
                  ['items', 'Trang bị'],
                  ['unlock', unlockCount > 0 ? `Mở khóa (${unlockCount})` : 'Mở khóa'],
                  ['guide', 'Lối chơi'],
                  ['odds', 'Shop'],
                ] as Array<[OverlayTab, string]>
              ).map(([k, label]) => (
                <button
                  key={k}
                  onClick={() => setTab(k)}
                  style={{
                    flex: 1,
                    padding: '4px 5px',
                    borderRadius: 6,
                    border: tab === k ? '1px solid #c8aa6e' : '1px solid rgba(255,255,255,0.08)',
                    background: tab === k ? 'rgba(200,170,110,0.2)' : '#121824',
                    color: tab === k ? '#f0e6d2' : '#8b9bb4',
                    fontSize: 10.5,
                    fontWeight: 700,
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {label}
                </button>
              ))}
            </div>

            <div style={{ flex: 1, overflowY: 'auto', minHeight: 0, paddingRight: 2 }}>
              {tab === 'board' && (
                <div data-testid="overlay-board" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div style={{ background: 'rgba(13, 18, 27, 0.85)', borderRadius: 8, padding: '8px 6px', border: '1px solid rgba(200,170,110,0.16)', overflowX: 'auto' }}>
                    <HexBoard board={comp.board} compact />
                  </div>
                  <TraitBadges
                    traits={comp.traits}
                    board={comp.board}
                    traitsCatalog={meta?.traits}
                    championsCatalog={meta?.champions}
                    compact
                    maxCount={10}
                  />
                </div>
              )}

              {tab === 'items' && (
                <div data-testid="overlay-items-tab" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {(comp.carryBuilds || []).map((cb, idx) => {
                    const boardFallback = (comp.board || []).find(
                      (u) => u.name.toLowerCase() === cb.champion.toLowerCase()
                    );
                    const champImg = cb.championImageUrl || boardFallback?.imageUrl || '';
                    const icons = cb.itemIcons && cb.itemIcons.length > 0
                      ? cb.itemIcons
                      : cb.items.map((n) => {
                          const fromBoard = boardFallback?.items?.find((bi) => bi.name === n);
                          return { name: n, imageUrl: fromBoard?.imageUrl || '' };
                        });
                    return (
                      <div
                        key={idx}
                        style={{
                          background: '#121824',
                          borderRadius: 7,
                          padding: '6px 8px',
                          border: '1px solid rgba(200,170,110,0.18)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 8,
                        }}
                      >
                        <div
                          onMouseEnter={(e) => onChampEnter(cb.champion, champImg, e)}
                          onMouseMove={onChampMove}
                          onMouseLeave={onChampLeave}
                          style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0, cursor: 'help' }}
                        >
                          {champImg ? (
                            <img
                              src={champImg}
                              alt={cb.champion}
                              style={{ width: 32, height: 32, borderRadius: 6, objectFit: 'cover', border: '1px solid #c8aa6e', flexShrink: 0 }}
                            />
                          ) : null}
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontSize: 11.5, fontWeight: 700, color: '#f0e6d2', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {cb.champion}
                            </div>
                            {cb.role && <div style={{ fontSize: 9.5, color: '#0ac8b9' }}>{cb.role}</div>}
                          </div>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexShrink: 0 }}>
                          {icons.slice(0, 3).map((it, i) =>
                            it.imageUrl ? (
                              <img
                                key={i}
                                src={it.imageUrl}
                                alt={it.name}
                                title={it.name}
                                style={{ width: 28, height: 28, borderRadius: 5, border: '1px solid rgba(200,170,110,0.45)', objectFit: 'cover' }}
                              />
                            ) : (
                              <span key={i} style={{ fontSize: 9.5, padding: '2px 5px', borderRadius: 4, background: '#1a2334', color: '#cbd5e1' }}>
                                {it.name}
                              </span>
                            )
                          )}
                        </div>
                      </div>
                    );
                  })}
                  {(comp.itemPriorityIcons?.length || comp.itemPriorities.length > 0) && (
                    <div style={{ background: '#121824', padding: '7px 8px', borderRadius: 7, border: '1px solid rgba(255,255,255,0.06)' }}>
                      <div style={{ fontSize: 10.5, fontWeight: 700, color: '#c8aa6e', marginBottom: 5 }}>Ưu tiên đồ:</div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                        {(comp.itemPriorityIcons && comp.itemPriorityIcons.length > 0
                          ? comp.itemPriorityIcons
                          : comp.itemPriorities.map((n) => ({ name: n, imageUrl: '' }))
                        )
                          .slice(0, 8)
                          .map((it, idx) =>
                            it.imageUrl ? (
                              <img
                                key={idx}
                                src={it.imageUrl}
                                alt={it.name}
                                title={it.name}
                                style={{ width: 24, height: 24, borderRadius: 5, border: '1px solid rgba(200,170,110,0.38)', objectFit: 'cover' }}
                              />
                            ) : (
                              <span key={idx} style={{ fontSize: 10, padding: '2px 5px', borderRadius: 4, background: '#1a2334', color: '#cbd5e1' }}>
                                {it.name}
                              </span>
                            )
                          )}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {tab === 'unlock' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {!comp.unlockRules || comp.unlockRules.length === 0 ? (
                    <div style={{ background: '#121824', padding: 10, borderRadius: 7, fontSize: 11.5, color: '#8b9bb4' }}>
                      Đội hình này không có tướng yêu cầu mở khóa đặc biệt trong Mùa 19.
                    </div>
                  ) : (
                    comp.unlockRules.map((ur, idx) => (
                      <div
                        key={idx}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 8,
                          background: '#121824',
                          padding: '6px 8px',
                          borderRadius: 7,
                          border: '1px solid rgba(200,170,110,0.2)',
                        }}
                      >
                        {ur.imageUrl ? (
                          <img
                            src={ur.imageUrl}
                            alt={ur.champion}
                            onMouseEnter={(e) => onChampEnter(ur.champion, ur.imageUrl, e)}
                            onMouseMove={onChampMove}
                            onMouseLeave={onChampLeave}
                            style={{ width: 28, height: 28, borderRadius: 6, objectFit: 'cover', border: '1px solid #c8aa6e', flexShrink: 0 }}
                          />
                        ) : null}
                        <div style={{ fontSize: 11, lineHeight: 1.35 }}>
                          <strong style={{ color: '#c8aa6e' }}>{ur.champion}: </strong>
                          <span style={{ color: '#e2e8f0' }}>{ur.vi}</span>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {tab === 'guide' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 11.5, lineHeight: 1.45 }}>
                  {comp.style && (
                    <div style={{ background: '#121824', padding: 8, borderRadius: 7, color: '#e2e8f0' }}>
                      {comp.style}
                    </div>
                  )}
                  {comp.guide && comp.guide !== comp.style && (
                    <div style={{ background: '#121824', padding: 8, borderRadius: 7, color: '#94a3b8' }}>
                      {comp.guide}
                    </div>
                  )}
                  {comp.conditions && (
                    <div style={{ background: 'rgba(245,158,11,0.12)', padding: 7, borderRadius: 7, color: '#fbbf24' }}>
                      Điều kiện chơi: {comp.conditions}
                    </div>
                  )}
                  {comp.augments.length > 0 && (
                    <div style={{ background: '#121824', padding: 8, borderRadius: 7 }}>
                      <div style={{ fontSize: 10.5, fontWeight: 700, color: '#c8aa6e', marginBottom: 4 }}>
                        Lõi đề xuất (Riot-safe — ẩn winrate):
                      </div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                        {comp.augments.slice(0, 6).map((a, i) => (
                          <span key={i} style={{ fontSize: 10.5, padding: '2px 6px', borderRadius: 4, background: '#1a2334', color: '#f0e6d2' }}>
                            [{a.rank || 'A'}] {a.name}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {tab === 'odds' && (
                <div data-testid="overlay-shop-tab" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {/* Bể Tướng Mùa 19 */}
                  <div
                    style={{
                      background: '#121824',
                      borderRadius: 7,
                      padding: '6px 7px',
                      border: '1px solid rgba(200,170,110,0.2)',
                    }}
                  >
                    <div style={{ fontSize: 10, fontWeight: 700, color: '#c8aa6e', marginBottom: 4, display: 'flex', justifyContent: 'space-between' }}>
                      <span>Bể Tướng Mùa 19 (Số con / tướng)</span>
                      <span style={{ color: '#8b9bb4', fontWeight: 500 }}>Tổng 1.615 con</span>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 4 }}>
                      {poolSummary.map((p) => (
                        <div
                          key={p.cost}
                          style={{
                            background: '#0e131c',
                            borderRadius: 5,
                            padding: '4px 3px',
                            textAlign: 'center',
                            border: `1px solid ${p.color}55`,
                          }}
                        >
                          <div style={{ fontSize: 9.5, fontWeight: 700, color: p.color }}>{p.cost} vàng</div>
                          <div style={{ fontSize: 12.5, fontWeight: 800, color: '#f0e6d2', lineHeight: 1.15 }}>{p.copies} con</div>
                          <div style={{ fontSize: 8.5, color: '#8b9bb4' }}>{p.unitCount} tướng • {p.totalPool}</div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Tỉ lệ ra tướng theo cấp */}
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 10, textAlign: 'center', background: '#121824', borderRadius: 7 }}>
                    <thead>
                      <tr style={{ color: '#c8aa6e' }}>
                        <th style={{ padding: 4 }}>Cấp</th>
                        {poolSummary.map((p) => (
                          <th key={p.cost} style={{ padding: 4, color: p.color }}>
                            {p.cost}g ({p.copies})
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {SHOP_ODDS.filter((r) => r.level >= 4).map((r) => (
                        <tr key={r.level} style={{ borderTop: '1px solid rgba(255,255,255,0.06)' }}>
                          <td style={{ padding: 3.5, fontWeight: 700, color: '#f0e6d2' }}>Lv {r.level}</td>
                          {r.odds.map((p, idx) => (
                            <td key={idx} style={{ padding: 3.5, color: p > 0 ? '#cbd5e1' : '#475569' }}>
                              {p}%
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Edge & Corner Resize Handles */}
      {!state.clickThrough && !collapsed && (
        <>
          <div
            className="no-drag"
            onPointerDown={(e) => startResize('East', e)}
            style={{
              position: 'absolute',
              top: 32,
              right: 0,
              bottom: 14,
              width: 5,
              cursor: 'ew-resize',
            }}
          />
          <div
            className="no-drag"
            onPointerDown={(e) => startResize('South', e)}
            style={{
              position: 'absolute',
              left: 12,
              right: 14,
              bottom: 0,
              height: 5,
              cursor: 'ns-resize',
            }}
          />
          <div
            data-testid="overlay-resize-handle"
            className="no-drag"
            onPointerDown={(e) => startResize('SouthEast', e)}
            onDoubleClick={resetSize}
            title="Kéo để phóng to / thu nhỏ Overlay (Nhấp đúp để đặt lại kích thước)"
            style={{
              position: 'absolute',
              right: 2,
              bottom: 2,
              width: 14,
              height: 14,
              cursor: 'nwse-resize',
              display: 'flex',
              alignItems: 'flex-end',
              justifyContent: 'flex-end',
              padding: 2,
              opacity: 0.75,
            }}
          >
            <svg width="9" height="9" viewBox="0 0 9 9" fill="none">
              <path d="M8 1L1 8M8 4.5L4.5 8" stroke="#c8aa6e" strokeWidth="1.4" strokeLinecap="round" />
            </svg>
          </div>
        </>
      )}
    </div>
  );
};
