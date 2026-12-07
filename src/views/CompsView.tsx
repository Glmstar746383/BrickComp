import React, { useMemo, useRef, useState } from 'react';
import {
  Pin,
  Copy,
  Check,
  Search,
  ChevronDown,
  ChevronUp,
  Flame,
} from 'lucide-react';
import { api } from '../api';
import type {
  BoardUnit,
  ChampionInfo,
  CompDetails,
  SourceName,
  TraitInfo,
  UnifiedComp,
} from '../types';
import { SourceBadge, TierBadge } from '../components/Badges';
import { TraitBadges } from '../components/TraitBadges';
import { useAltBuildHover } from '../components/AltBuildTooltip';
import { CompDetailPanel } from '../components/CompDetailPanel';
import { TRANSLATIONS, type Lang } from '../i18n';
import { encodeTeamPlannerCode } from '../utils/teamCode';

interface CompsViewProps {
  comps: UnifiedComp[];
  traits?: TraitInfo[];
  champions?: ChampionInfo[];
  setName?: string;
  loading?: boolean;
  pinnedComp: UnifiedComp | null;
  onPin: (comp: UnifiedComp) => void;
  lang: Lang;
}

const SOURCES: Array<'ALL' | SourceName> = ['ALL', 'CoachingTFT', 'MetaTFT', 'OP.GG', 'TFTactics', 'LoLChess'];
const TIERS = ['ALL', 'S', 'A', 'B', 'C', 'D'];
const COST_BORDER: Record<number, string> = {
  1: '#64748b',
  2: '#22c55e',
  3: '#3b82f6',
  4: '#a855f7',
  5: '#f59e0b',
  7: '#f43f5e',
};

function normKey(s: string): string {
  return String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/^(da_|tft\d+_|tft_)/i, '')
    .replace(/[^a-z0-9]/g, '');
}

export const CompsView: React.FC<CompsViewProps> = ({
  comps,
  traits,
  champions,
  setName,
  loading = false,
  pinnedComp,
  onPin,
  lang,
}) => {
  const t = TRANSLATIONS[lang].comps;
  const { onChampEnter, onChampMove, onChampLeave } = useAltBuildHover();
  const [source, setSource] = useState<'ALL' | SourceName>('ALL');
  const [tier, setTier] = useState('ALL');
  const [styleFilter, setStyleFilter] = useState('ALL');
  const [sortBy, setSortBy] = useState<'default' | 'avg' | 'pick'>('default');
  const [query, setQuery] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string>('');
  const [detailsMap, setDetailsMap] = useState<Record<string, CompDetails | 'loading' | 'error'>>({});
  const inflightRef = useRef<Set<string>>(new Set());

  const champMap = useMemo(() => {
    const m = new Map<string, ChampionInfo>();
    for (const c of champions || []) {
      if (c.name) m.set(normKey(c.name), c);
      if (c.key) m.set(normKey(c.key), c);
      if (c.id) m.set(normKey(c.id), c);
    }
    return m;
  }, [champions]);

  const playstyles = useMemo(() => {
    const set = new Set<string>();
    for (const c of comps) {
      const p = c.playstyle.toLowerCase();
      if (p.includes('fast')) set.add('Fast');
      else if (p.includes('reroll') || p.includes('slow')) set.add('Reroll');
      else if (c.playstyle) set.add('Standard');
    }
    return ['ALL', ...Array.from(set)];
  }, [comps]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = comps.filter((c) => {
      if (source !== 'ALL' && c.source !== source) return false;
      if (tier !== 'ALL' && !c.tier.toUpperCase().startsWith(tier)) return false;
      if (styleFilter !== 'ALL') {
        const p = c.playstyle.toLowerCase();
        if (styleFilter === 'Fast' && !p.includes('fast')) return false;
        if (styleFilter === 'Reroll' && !p.includes('reroll') && !p.includes('slow')) return false;
        if (styleFilter === 'Standard' && (p.includes('fast') || p.includes('reroll') || p.includes('slow'))) return false;
      }
      if (q) {
        const hay = `${c.name} ${c.champions.join(' ')} ${c.traits.join(' ')} ${c.items.join(' ')} ${c.playstyle}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (sortBy === 'avg') {
      return [...list].sort((a, b) => (a.avgPlace || 9) - (b.avgPlace || 9));
    }
    if (sortBy === 'pick') {
      return [...list].sort((a, b) => (b.pickRate || 0) - (a.pickRate || 0));
    }
    const tierOrder: Record<string, number> = { S: 0, A: 1, B: 2, C: 3, D: 4 };
    return [...list].sort((a, b) => {
      const td = (tierOrder[a.tier[0]] ?? 5) - (tierOrder[b.tier[0]] ?? 5);
      if (td !== 0) return td;
      return (a.avgPlace || 9) - (b.avgPlace || 9);
    });
  }, [comps, source, tier, styleFilter, sortBy, query]);

  const handleToggleExpand = (c: UnifiedComp) => {
    if (expandedId === c.id) {
      setExpandedId(null);
      return;
    }
    setExpandedId(c.id);

    if (c.source === 'MetaTFT' && c.clusterId && !detailsMap[c.id] && !inflightRef.current.has(c.id)) {
      inflightRef.current.add(c.id);
      setDetailsMap((prev) => ({ ...prev, [c.id]: 'loading' }));
      api
        .getCompDetails(c.clusterId, c.metaClusterGroup)
        .then((res) => {
          setDetailsMap((prev) => ({ ...prev, [c.id]: res }));
        })
        .catch(() => {
          setDetailsMap((prev) => ({ ...prev, [c.id]: 'error' }));
        })
        .finally(() => {
          inflightRef.current.delete(c.id);
        });
    }
  };

  const copyTeamCode = (c: UnifiedComp, e: React.MouseEvent) => {
    e.stopPropagation();
    const hint = `${c.name} ${(c.traits || []).join(' ')}`;
    const units = c.board && c.board.length > 0 ? c.board : c.champions;
    const code = c.teamCode || encodeTeamPlannerCode(units, champions, setName, hint);
    if (!code) return;
    navigator.clipboard.writeText(code).then(() => {
      setCopiedId(c.id);
      setTimeout(() => setCopiedId((cur) => (cur === c.id ? '' : cur)), 1800);
    });
  };

  const buildPositionedBoard = (c: UnifiedComp, details: CompDetails | null): BoardUnit[] => {
    if (!details || !details.positioning || details.positioning.length === 0) {
      return c.board;
    }
    const posMap = new Map<string, { row: number; col: number }>();
    for (const p of details.positioning) {
      posMap.set(normKey(p.unit), { row: p.row, col: p.col });
    }
    const occupied = new Set<string>();
    const updated = c.board.map((u) => {
      const hit = posMap.get(normKey(u.name)) || posMap.get(normKey(u.championId));
      if (hit && !occupied.has(`${hit.row}-${hit.col}`)) {
        occupied.add(`${hit.row}-${hit.col}`);
        return { ...u, row: hit.row, col: hit.col };
      }
      return { ...u };
    });
    for (const u of updated) {
      const k = `${u.row}-${u.col}`;
      if (occupied.has(k) && !posMap.has(normKey(u.name))) {
        let r = u.row;
        let col = u.col;
        while (occupied.has(`${r}-${col}`)) {
          col = (col + 1) % 7;
          if (col === 0) r = (r + 1) % 4;
        }
        occupied.add(`${r}-${col}`);
        u.row = r;
        u.col = col;
      } else {
        occupied.add(k);
      }
    }
    return updated;
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, height: '100%', minHeight: 0 }}>
      {/* Top Filter Bar */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          flexWrap: 'wrap',
          flexShrink: 0,
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {SOURCES.map((s) => {
            const count = s === 'ALL' ? comps.length : comps.filter((c) => c.source === s).length;
            const active = source === s;
            return (
              <button
                key={s}
                onClick={() => setSource(s)}
                className={`season-filter-pill ${active ? 'active' : ''}`}
              >
                {s === 'ALL' ? t.allSources : s} ({count})
              </button>
            );
          })}
        </div>

        <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap', alignItems: 'center' }}>
          <div style={{ minWidth: 230, position: 'relative' }}>
            <Search size={14} color="var(--season-text-muted)" style={{ position: 'absolute', left: 10, top: 9 }} />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.searchPlaceholder}
              className="season-input"
              style={{ width: '100%', padding: '7px 10px 7px 30px' }}
            />
          </div>

          <select
            value={tier}
            onChange={(e) => setTier(e.target.value)}
            className="season-select"
            style={{ padding: '7px 9px' }}
          >
            {TIERS.map((tr) => (
              <option key={tr} value={tr}>
                {tr === 'ALL' ? t.allTiers : `Tier ${tr}`}
              </option>
            ))}
          </select>

          <select
            value={styleFilter}
            onChange={(e) => setStyleFilter(e.target.value)}
            className="season-select"
            style={{ padding: '7px 9px' }}
          >
            {playstyles.map((ps) => (
              <option key={ps} value={ps}>
                {ps === 'ALL' ? t.allStyles : ps}
              </option>
            ))}
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'default' | 'avg' | 'pick')}
            className="season-select"
            style={{ padding: '7px 9px' }}
          >
            <option value="default">Sort: Tier</option>
            <option value="avg">Sort: Hạng TB</option>
            <option value="pick">Sort: Tỷ Lệ Chọn</option>
          </select>
        </div>
      </div>

      {/* Stage Hint Bar */}
      <div
        style={{
          fontSize: 11,
          color: 'var(--season-text-muted)',
          display: 'flex',
          justifyContent: 'space-between',
          flexShrink: 0,
          padding: '0 2px',
          gap: 10,
          flexWrap: 'wrap',
        }}
      >
        <span>
          <strong style={{ color: 'var(--season-prism-gold)' }}>VIP Backstage Pass</strong> • Bấm vào vé đội hình để xổ xuống bài trí &amp; cách xoay bài.
        </span>
        <span>
          Rê chuột vào <strong style={{ color: 'var(--season-prism-cyan)' }}>Tướng</strong> hoặc{' '}
          <strong style={{ color: 'var(--season-prism-cyan)' }}>Icon Tộc/Hệ</strong> để xem chi tiết (trong Overlay: giữ{' '}
          <strong style={{ color: 'var(--season-prism-pink)' }}>Alt</strong>)
        </span>
      </div>

      {/* Data-Dense VIP Accordion List */}
      <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8, paddingRight: 4 }}>
        {loading && comps.length === 0 ? (
          [0, 1, 2, 3, 4, 5].map((i) => <div key={i} className="skeleton-pulse" style={{ height: 92 }} />)
        ) : filtered.length === 0 ? (
          <div style={{ padding: 32, textAlign: 'center', color: 'var(--season-text-muted)', fontSize: 13 }}>{t.noComps}</div>
        ) : (
          filtered.slice(0, 140).map((c) => {
            const isExpanded = expandedId === c.id;
            const isPinned = pinnedComp?.id === c.id;
            const isCopied = copiedId === c.id;
            const tierKey = (c.tier || 'B').toUpperCase()[0] || 'B';
            const rawDetail = detailsMap[c.id];
            const compDetails = rawDetail && rawDetail !== 'loading' && rawDetail !== 'error' ? rawDetail : null;
            const detailLoading = rawDetail === 'loading';
            const positionedBoard = isExpanded ? buildPositionedBoard(c, compDetails) : c.board;

            return (
              <div
                key={c.id}
                className={`comp-pass-card ${isExpanded ? 'is-expanded' : ''} ${isPinned ? 'is-pinned' : ''}`}
              >
                {/* Left Prismatic Vertical Tier Rail */}
                <div className="comp-pass-rail" data-tier={tierKey} />

                {/* Collapsed Row Header */}
                <div
                  data-testid="comp-card"
                  onClick={() => handleToggleExpand(c)}
                  className="comp-pass-header"
                >
                  {/* Ticket Stub Left Column (separated by dashed perforation) */}
                  <div className="comp-pass-stub">
                    <TierBadge tier={c.tier} />
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                        {tierKey === 'S' && <Flame size={13} color="var(--season-prism-pink)" style={{ flexShrink: 0 }} />}
                        <span
                          style={{
                            fontSize: 13.5,
                            fontWeight: 800,
                            color: 'var(--season-text-primary)',
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                          }}
                          title={c.name}
                        >
                          {c.name}
                        </span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginTop: 4, flexWrap: 'wrap' }}>
                        <span
                          style={{
                            fontSize: 10,
                            fontWeight: 700,
                            padding: '1px 7px',
                            borderRadius: 99,
                            background: 'rgba(0, 245, 212, 0.12)',
                            border: '1px solid rgba(0, 245, 212, 0.36)',
                            color: 'var(--season-prism-cyan)',
                          }}
                        >
                          {c.playstyle}
                        </span>
                        {c.difficulty && (
                          <span
                            style={{
                              fontSize: 10,
                              fontWeight: 600,
                              padding: '1px 7px',
                              borderRadius: 99,
                              background: 'rgba(255, 214, 10, 0.12)',
                              border: '1px solid rgba(255, 214, 10, 0.34)',
                              color: 'var(--season-prism-gold)',
                            }}
                          >
                            {c.difficulty}
                          </span>
                        )}
                        <SourceBadge source={c.source} />
                      </div>
                    </div>
                  </div>

                  {/* Center Column: Trait Icon Badges + Dense Champion Portraits */}
                  <div style={{ flex: 1, minWidth: 310, display: 'flex', flexDirection: 'column', gap: 6, justifyContent: 'center' }}>
                    <TraitBadges
                      traits={c.traits}
                      board={c.board}
                      traitsCatalog={traits}
                      championsCatalog={champions}
                      maxCount={9}
                    />
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 6, flexWrap: 'wrap' }}>
                      {c.board.slice(0, 9).map((u, idx) => {
                        const costColor = COST_BORDER[u.cost || champMap.get(normKey(u.name))?.cost || 0] || '#ffd60a';
                        const isUnlockable = Boolean(champMap.get(normKey(u.name))?.unlockRule);
                        return (
                          <div
                            key={`${u.name}-${idx}`}
                            onMouseEnter={(e) => onChampEnter(u.name, u.imageUrl, e)}
                            onMouseMove={onChampMove}
                            onMouseLeave={onChampLeave}
                            style={{
                              display: 'flex',
                              flexDirection: 'column',
                              alignItems: 'center',
                              width: 44,
                              gap: 2,
                              cursor: 'help',
                            }}
                          >
                            <div style={{ position: 'relative', width: 40, height: 40 }}>
                              {u.imageUrl ? (
                                <img
                                  src={u.imageUrl}
                                  alt={u.name}
                                  style={{
                                    width: 40,
                                    height: 40,
                                    borderRadius: 6,
                                    objectFit: 'cover',
                                    border: `2px solid ${costColor}`,
                                    display: 'block',
                                  }}
                                />
                              ) : (
                                <div
                                  style={{
                                    width: 40,
                                    height: 40,
                                    borderRadius: 6,
                                    background: 'var(--season-bg-elevated)',
                                    border: `2px solid ${costColor}`,
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    fontSize: 10,
                                    fontWeight: 700,
                                    color: 'var(--season-text-primary)',
                                  }}
                                >
                                  {u.name.slice(0, 3)}
                                </div>
                              )}
                              {u.starLevel >= 3 && (
                                <span
                                  style={{
                                    position: 'absolute',
                                    top: -5,
                                    left: '50%',
                                    transform: 'translateX(-50%)',
                                    fontSize: 8.5,
                                    fontWeight: 900,
                                    background: 'var(--season-prism-gold)',
                                    color: '#0d0b14',
                                    padding: '0 4px',
                                    borderRadius: 4,
                                    lineHeight: 1.2,
                                  }}
                                >
                                  ★★★
                                </span>
                              )}
                              {isUnlockable && (
                                <span
                                  style={{
                                    position: 'absolute',
                                    top: -4,
                                    right: -4,
                                    fontSize: 8.5,
                                    background: 'var(--season-bg-canvas)',
                                    borderRadius: 99,
                                    padding: '0 2px',
                                  }}
                                >
                                  🔓
                                </span>
                              )}
                              {u.items.length > 0 && (
                                <div
                                  style={{
                                    position: 'absolute',
                                    bottom: -3,
                                    left: '50%',
                                    transform: 'translateX(-50%)',
                                    display: 'flex',
                                    gap: 1,
                                    background: 'var(--season-bg-canvas)',
                                    padding: '1px',
                                    borderRadius: 3,
                                    border: '1px solid rgba(255, 214, 10, 0.45)',
                                  }}
                                >
                                  {u.items.slice(0, 3).map((it, i) =>
                                    it.imageUrl ? (
                                      <img
                                        key={i}
                                        src={it.imageUrl}
                                        alt={it.name}
                                        title={it.name}
                                        style={{ width: 11, height: 11, borderRadius: 2, objectFit: 'cover' }}
                                      />
                                    ) : null
                                  )}
                                </div>
                              )}
                            </div>
                            <span
                              style={{
                                fontSize: 9.5,
                                color: 'var(--season-text-secondary)',
                                maxWidth: 44,
                                whiteSpace: 'nowrap',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                textAlign: 'center',
                              }}
                            >
                              {u.name}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Right Column: Esports Stats + Holographic Copy Team Code + Pin + Chevron */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexShrink: 0, marginLeft: 'auto' }}>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(52px, auto))', gap: 11, textAlign: 'center' }}>
                      <div>
                        <div
                          style={{
                            fontSize: 14,
                            fontWeight: 800,
                            color: c.avgPlace && c.avgPlace < 4.25 ? 'var(--season-stat-good)' : 'var(--season-text-primary)',
                          }}
                        >
                          {c.avgPlace ? c.avgPlace.toFixed(2) : '—'}
                        </div>
                        <div style={{ fontSize: 10, color: 'var(--season-text-muted)' }}>Hạng TB</div>
                      </div>
                      <div>
                        <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--season-text-secondary)' }}>
                          {c.pickRate != null ? c.pickRate.toFixed(2) : '—'}
                        </div>
                        <div style={{ fontSize: 10, color: 'var(--season-text-muted)' }}>Tỷ Lệ Chọn</div>
                      </div>
                      <div>
                        <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--season-stat-win)' }}>
                          {c.winRate != null ? `${c.winRate.toFixed(1)}%` : '—'}
                        </div>
                        <div style={{ fontSize: 10, color: 'var(--season-text-muted)' }}>Tỷ Lệ Thắng</div>
                      </div>
                      <div>
                        <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--season-stat-top4)' }}>
                          {c.top4Rate != null ? `${c.top4Rate.toFixed(1)}%` : '—'}
                        </div>
                        <div style={{ fontSize: 10, color: 'var(--season-text-muted)' }}>Tỷ Lệ Top 4</div>
                      </div>
                    </div>

                    <div
                      onClick={(e) => e.stopPropagation()}
                      style={{ display: 'flex', alignItems: 'center', gap: 6 }}
                    >
                      <button
                        onClick={(e) => copyTeamCode(c, e)}
                        className={`btn-holo-copy ${isCopied ? 'copied' : ''}`}
                        title={
                          c.teamCode
                            ? `Copy mã đội hình TFT (${c.teamCode}) để dán vào Team Planner`
                            : 'Copy mã đội hình TFT để dán vào Team Planner'
                        }
                      >
                        {isCopied ? <Check size={12} /> : <Copy size={12} />}
                        {isCopied ? 'Đã Copy!' : 'Copy Team Code'}
                      </button>
                      <button
                        onClick={() => onPin(c)}
                        className={`btn-pass-pin ${isPinned ? 'active' : ''}`}
                        title={t.pinOverlay}
                      >
                        <Pin size={12} />
                        {isPinned ? t.pinned : 'Ghim'}
                      </button>
                    </div>

                    <div style={{ color: isExpanded ? 'var(--season-prism-gold)' : 'var(--season-text-muted)', display: 'flex', alignItems: 'center' }}>
                      {isExpanded ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                    </div>
                  </div>
                </div>

                {/* Expanded Backstage Dropdown Content */}
                {isExpanded && (
                  <CompDetailPanel
                    comp={c}
                    positionedBoard={positionedBoard}
                    compDetails={compDetails}
                    detailLoading={detailLoading}
                    traits={traits}
                    champions={champions}
                    setName={setName}
                    lang={lang}
                    playstyleGuideTitle={t.playstyleGuide}
                    coreItemsTitle={t.coreItems}
                  />
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
