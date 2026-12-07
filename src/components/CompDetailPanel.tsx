import React, { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Lock, RefreshCw, Search, Shield, Sparkles, Swords, Unlock } from 'lucide-react';
import type {
  BoardUnit,
  ChampionInfo,
  CompDetails,
  CompProAugmentTier,
  TraitInfo,
  UnifiedComp,
} from '../types';
import { LEVELING_CURVES } from '../data/tftStatic';
import type { Lang } from '../i18n';
import { HexBoard } from './HexBoard';
import { useAltBuildHover } from './AltBuildTooltip';
import { resolveTraitBadgeData } from './TraitBadges';
import { encodeTeamPlannerCode } from '../utils/teamCode';

export type CompDetailTab = 'options' | 'unitsItems' | 'traitsStats' | 'proTips' | 'counters';
type LevelSubTab = 'early' | '7' | '8' | '9' | '10' | 'custom';
type RightBuildSubTab = 'items' | 'unitItems' | 'fullBuilds';

const COST_BORDER: Record<number, string> = {
  1: '#64748b',
  2: '#22c55e',
  3: '#3b82f6',
  4: '#a855f7',
  5: '#f59e0b',
  7: '#f43f5e',
};

const TIER_ROW_COLORS: Record<string, string> = {
  S: '#ff7e83',
  A: '#ffbf7f',
  B: '#ffdf80',
  C: '#feff7f',
  D: '#bffe7f',
};

const STYLE_BAR_COLORS: Record<string, string> = {
  bronze: '#855130',
  silver: '#64748b',
  gold: '#b48216',
  chromatic: '#9333ea',
  unique: '#c25e00',
};

const RANK_LABELS_VI: Record<string, string> = {
  IRON: 'Sắt',
  BRONZE: 'Đồng',
  SILVER: 'Bạc',
  GOLD: 'Vàng',
  PLATINUM: 'BK',
  EMERALD: 'LB',
  DIAMOND: 'KC',
  MASTER: 'CT',
  GRANDMASTER: 'ĐCT',
  CHALLENGER: 'TĐ',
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

function avgColor(avg: number): string {
  if (!avg || avg <= 0) return 'var(--season-text-primary)';
  if (avg <= 3.7) return '#4ade80';
  if (avg <= 4.25) return '#86efac';
  if (avg <= 4.55) return '#fde047';
  return '#f87171';
}

function deltaColor(delta: number): string {
  if (delta < 0) return '#4ade80';
  if (delta > 0) return '#f87171';
  return 'var(--season-text-muted)';
}

function defaultLevelTimeline(playstyle: string): Array<{ level: number; stage: string; round: string }> {
  const p = playstyle.toLowerCase();
  if (p.includes('5') || p.includes('1-cost')) {
    return [
      { level: 4, stage: '-', round: '' },
      { level: 5, stage: '3', round: '1' },
      { level: 6, stage: '4', round: '1' },
      { level: 7, stage: '4', round: '5' },
      { level: 8, stage: '5', round: '3' },
      { level: 9, stage: '6', round: '2' },
    ];
  }
  if (p.includes('6') || p.includes('7') || p.includes('reroll')) {
    return [
      { level: 4, stage: '-', round: '' },
      { level: 5, stage: '2', round: '5' },
      { level: 6, stage: '3', round: '2' },
      { level: 7, stage: '4', round: '1' },
      { level: 8, stage: '5', round: '1' },
      { level: 9, stage: '6', round: '1' },
    ];
  }
  return [
    { level: 4, stage: '-', round: '' },
    { level: 5, stage: '2', round: '5' },
    { level: 6, stage: '3', round: '2' },
    { level: 7, stage: '3', round: '5' },
    { level: 8, stage: '4', round: '2' },
    { level: 9, stage: '5', round: '6' },
    { level: 10, stage: '7', round: '2' },
  ];
}

const ChampPortrait: React.FC<{
  name: string;
  imageUrl?: string;
  cost?: number;
  unlockable?: boolean;
  size?: number;
  showName?: boolean;
}> = ({ name, imageUrl, cost = 1, unlockable = false, size = 34, showName = false }) => {
  const { onChampEnter, onChampMove, onChampLeave } = useAltBuildHover();
  const border = COST_BORDER[cost] || '#ffd60a';
  return (
    <div
      onMouseEnter={(e) => onChampEnter(name, imageUrl, e)}
      onMouseMove={onChampMove}
      onMouseLeave={onChampLeave}
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        width: showName ? Math.max(size + 6, 40) : size,
        gap: 2,
        cursor: 'help',
        position: 'relative',
        flexShrink: 0,
      }}
    >
      <div style={{ position: 'relative', width: size, height: size }}>
        {imageUrl ? (
          <img
            src={imageUrl}
            alt={name}
            style={{
              width: size,
              height: size,
              borderRadius: 5,
              objectFit: 'cover',
              border: `2px solid ${border}`,
              display: 'block',
            }}
          />
        ) : (
          <div
            style={{
              width: size,
              height: size,
              borderRadius: 5,
              background: 'var(--season-bg-elevated)',
              border: `2px solid ${border}`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 9.5,
              fontWeight: 700,
              color: 'var(--season-text-primary)',
            }}
          >
            {name.slice(0, 3)}
          </div>
        )}
        {unlockable && (
          <span
            title="Tướng mở khóa (Mùa 19)"
            style={{
              position: 'absolute',
              top: -4,
              left: -4,
              width: 14,
              height: 14,
              borderRadius: '50%',
              background: '#1e1b4b',
              border: '1px solid #93c5fd',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Lock size={8} color="#bfdbfe" />
          </span>
        )}
      </div>
      {showName && (
        <span
          style={{
            fontSize: 9.5,
            color: 'var(--season-text-muted)',
            maxWidth: Math.max(size + 8, 44),
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            textAlign: 'center',
          }}
        >
          {name}
        </span>
      )}
    </div>
  );
};

interface CompDetailPanelProps {
  comp: UnifiedComp;
  positionedBoard: BoardUnit[];
  compDetails: CompDetails | null;
  detailLoading: boolean;
  traits?: TraitInfo[];
  champions?: ChampionInfo[];
  setName?: string;
  lang: Lang;
  playstyleGuideTitle: string;
  coreItemsTitle: string;
}

export const CompDetailPanel: React.FC<CompDetailPanelProps> = ({
  comp: c,
  positionedBoard,
  compDetails,
  detailLoading,
  traits,
  champions,
  setName,
  lang,
  playstyleGuideTitle,
  coreItemsTitle,
}) => {
  const { onTraitEnter, onTraitMove, onTraitLeave } = useAltBuildHover();
  const [tab, setTab] = useState<CompDetailTab>('options');
  const [levelSubTab, setLevelSubTab] = useState<LevelSubTab>('early');
  const [customLevel, setCustomLevel] = useState<'7' | '8' | '9' | '10'>('8');
  const [selectedCustomTrait, setSelectedCustomTrait] = useState<string>('');

  // Tab 2 state
  const [champSearch, setChampSearch] = useState('');
  const [selectedChampId, setSelectedChampId] = useState<string>('');
  const [rightBuildTab, setRightBuildTab] = useState<RightBuildSubTab>('items');
  const [itemSearch, setItemSearch] = useState('');
  const [selectedItemId, setSelectedItemId] = useState<string>('');

  // Tab 3 state
  const [traitSearch, setTraitSearch] = useState('');
  const [selectedTraitId, setSelectedTraitId] = useState<string>('');
  const [chartMode, setChartMode] = useState<'trends' | 'ranks'>('ranks');

  // Tab 5 state
  const [counterMode, setCounterMode] = useState<'favorable' | 'unfavorable'>('favorable');
  const [copiedVariantKey, setCopiedVariantKey] = useState<string>('');

  const handleCopyVariant = (key: string, units: Array<{ id?: string; name?: string }>, hint = '') => {
    const code = encodeTeamPlannerCode(units, champions, setName, `${c.name} ${hint}`);
    if (!code) return;
    navigator.clipboard?.writeText(code).then(() => {
      setCopiedVariantKey(key);
      setTimeout(() => setCopiedVariantKey((cur) => (cur === key ? '' : cur)), 1500);
    });
  };

  const unitStats = compDetails?.unitStats || [];
  const itemStats = compDetails?.itemStats || [];
  const builds = compDetails?.builds || [];
  const traitStats = compDetails?.traitStats || [];

  useEffect(() => {
    setTab('options');
    setLevelSubTab('early');
  }, [c.id]);

  useEffect(() => {
    setSelectedCustomTrait('');
    setSelectedChampId(unitStats[0]?.id || '');
    setSelectedItemId(itemStats[0]?.id || '');
    setSelectedTraitId(traitStats[0]?.id || '');
  }, [c.id, compDetails?.cluster]);

  const activeUnit = useMemo(
    () => unitStats.find((u) => u.id === selectedChampId) || unitStats[0] || null,
    [unitStats, selectedChampId]
  );

  const activeItem = useMemo(
    () => itemStats.find((it) => it.id === selectedItemId) || itemStats[0] || null,
    [itemStats, selectedItemId]
  );

  const activeTrait = useMemo(
    () => traitStats.find((tr) => tr.id === selectedTraitId) || traitStats[0] || null,
    [traitStats, selectedTraitId]
  );

  const filteredChamps = useMemo(() => {
    const q = normKey(champSearch);
    if (!q) return unitStats;
    return unitStats.filter((u) => normKey(u.name).includes(q));
  }, [unitStats, champSearch]);

  const filteredItems = useMemo(() => {
    const q = normKey(itemSearch);
    if (!q) return itemStats;
    return itemStats.filter((it) => normKey(it.name).includes(q));
  }, [itemStats, itemSearch]);

  const flatUnitItemCombos = useMemo(() => {
    const q = normKey(itemSearch);
    const list: Array<{
      champId: string;
      champName: string;
      champImg?: string;
      champCost?: number;
      champUnlock?: boolean;
      itemId: string;
      itemName: string;
      itemImg?: string;
      avg: number;
      unitPick: number;
      count: number;
    }> = [];
    for (const it of itemStats) {
      for (const h of it.units || []) {
        if (q && !normKey(`${h.name} ${it.name}`).includes(q)) continue;
        list.push({
          champId: h.id,
          champName: h.name,
          champImg: h.imageUrl,
          champCost: h.cost,
          champUnlock: h.unlockable,
          itemId: it.id,
          itemName: it.name,
          itemImg: it.imageUrl,
          avg: h.avg,
          unitPick: h.unitPick,
          count: h.count,
        });
      }
    }
    return list.sort((a, b) => b.count - a.count).slice(0, 24);
  }, [itemStats, itemSearch]);

  const filteredBuilds = useMemo(() => {
    const q = normKey(itemSearch);
    if (!q) return builds;
    return builds.filter((b) =>
      normKey(`${b.unitName} ${b.items.map((i) => i.name).join(' ')}`).includes(q)
    );
  }, [builds, itemSearch]);

  const filteredTraits = useMemo(() => {
    const q = normKey(traitSearch);
    if (!q) return traitStats;
    return traitStats.filter((t) => normKey(t.name).includes(q));
  }, [traitStats, traitSearch]);

  const customTraitOptions = useMemo(() => {
    const rows = compDetails?.levelOptions?.[customLevel] || [];
    if (!selectedCustomTrait) return rows;
    const tk = normKey(selectedCustomTrait);
    return rows.filter((r) => (r.traits || []).some((tr) => normKey(tr).includes(tk)));
  }, [compDetails?.levelOptions, customLevel, selectedCustomTrait]);

  const carouselIcons = useMemo(() => {
    if (compDetails?.firstCarousel && compDetails.firstCarousel.length > 0) {
      return compDetails.firstCarousel.map((it) => ({ ...it, count: 0 }));
    }
    if (compDetails?.carouselCounts && compDetails.carouselCounts.length > 0) {
      return compDetails.carouselCounts;
    }
    return (c.itemPriorityIcons && c.itemPriorityIcons.length > 0
      ? c.itemPriorityIcons
      : (c.itemPriorities.length ? c.itemPriorities : c.items).map((n) => ({ name: n, imageUrl: '' }))
    )
      .slice(0, 8)
      .map((it) => ({ ...it, count: 0 }));
  }, [compDetails, c]);

  const champUnlockLookup = useMemo(() => {
    const map = new Set<string>();
    for (const ch of champions || []) {
      if (ch.unlockRule?.vi) {
        if (ch.name) map.add(normKey(ch.name));
        if (ch.key) map.add(normKey(ch.key));
        if (ch.id) map.add(normKey(ch.id));
      }
    }
    return map;
  }, [champions]);

  const proAugmentGroups: CompProAugmentTier[] = useMemo(() => {
    if (compDetails?.proGuide?.augmentTiers && compDetails.proGuide.augmentTiers.length > 0) {
      return compDetails.proGuide.augmentTiers;
    }
    const tiers = ['S', 'A', 'B', 'C', 'D'];
    return tiers.map((tier) => ({
      tier,
      augments: (c.augments || [])
        .filter((a) => (a.rank || 'A').toUpperCase() === tier)
        .map((a) => ({
          id: a.id || a.name,
          name: a.name,
          imageUrl: a.imageUrl,
          desc: undefined,
        })),
    }));
  }, [compDetails?.proGuide, c.augments]);

  const activeCounters = useMemo(() => {
    if (!compDetails?.counters) return [];
    return counterMode === 'favorable'
      ? compDetails.counters.favorable || []
      : compDetails.counters.unfavorable || [];
  }, [compDetails?.counters, counterMode]);

  const tabItems: Array<[CompDetailTab, string]> = [
    ['options', 'Tùy Chọn & Bắt Đầu'],
    ['unitsItems', 'Tướng & Trang Bị'],
    ['traitsStats', 'Tộc/Hệ & Số Liệu'],
    ['proTips', 'Lõi & Mẹo Cao Thủ'],
    ['counters', 'Khắc Chế'],
  ];

  // SVG Chart helper for Tab 3
  const renderLineChart = () => {
    const points =
      chartMode === 'ranks' ? compDetails?.ranks || [] : compDetails?.trends || [];
    if (points.length === 0) {
      return (
        <div style={{ fontSize: 11.5, color: 'var(--season-text-muted)', padding: 18, textAlign: 'center' }}>
          Chưa đủ dữ liệu biểu đồ cho đội hình này.
        </div>
      );
    }
    const W = 460;
    const H = 155;
    const padL = 34;
    const padR = 36;
    const padT = 14;
    const padB = 28;
    const innerW = W - padL - padR;
    const innerH = H - padT - padB;

    const avgs = points.map((p) => p.avg);
    const picks = points.map((p) => p.pick);
    const minAvg = Math.max(1, Math.floor((Math.min(...avgs) - 0.3) * 2) / 2);
    const maxAvg = Math.min(8, Math.ceil((Math.max(...avgs) + 0.3) * 2) / 2);
    const avgSpan = Math.max(0.5, maxAvg - minAvg);
    const maxPick = Math.max(0.5, ...picks) * 1.15;

    const toX = (idx: number) =>
      points.length === 1 ? padL + innerW / 2 : padL + (idx / (points.length - 1)) * innerW;
    // Note: lower avgPlace is BETTER -> higher Y visually
    const toAvgY = (avg: number) => padT + ((avg - minAvg) / avgSpan) * innerH;
    const toPickY = (pick: number) => padT + innerH - (pick / maxPick) * innerH;

    const avgPath = points
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${toX(i).toFixed(1)} ${toAvgY(p.avg).toFixed(1)}`)
      .join(' ');
    const pickPath = points
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${toX(i).toFixed(1)} ${toPickY(p.pick).toFixed(1)}`)
      .join(' ');

    return (
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 155, display: 'block' }}>
        {/* Horizontal grid lines */}
        {[0, 0.33, 0.66, 1].map((frac, gi) => {
          const y = padT + frac * innerH;
          const avgLbl = (minAvg + frac * avgSpan).toFixed(1);
          const pickLbl = ((1 - frac) * maxPick).toFixed(1);
          return (
            <g key={gi}>
              <line x1={padL} y1={y} x2={W - padR} y2={y} stroke="rgba(255,255,255,0.08)" strokeDasharray="3 3" />
              <text x={padL - 5} y={y + 3} textAnchor="end" fontSize="9" fill="#94a3b8">
                {avgLbl}
              </text>
              <text x={W - padR + 5} y={y + 3} textAnchor="start" fontSize="9" fill="#facc15">
                {pickLbl}
              </text>
            </g>
          );
        })}

        <path d={avgPath} fill="none" stroke="#f8fafc" strokeWidth="2" />
        <path d={pickPath} fill="none" stroke="#eab308" strokeWidth="1.8" />

        {points.map((p, i) => {
          const x = toX(i);
          const rawLbl =
            chartMode === 'ranks'
              ? RANK_LABELS_VI[(p as { rank: string }).rank] || (p as { rank: string }).rank.slice(0, 3)
              : (p as { day: string }).day.slice(5);
          const showLbl = points.length <= 9 || i % Math.ceil(points.length / 7) === 0 || i === points.length - 1;
          return (
            <g key={i}>
              <circle cx={x} cy={toAvgY(p.avg)} r="2.6" fill="#f8fafc">
                <title>{`${rawLbl}: Hạng TB ${p.avg.toFixed(2)} • Tỷ lệ chọn ${p.pick.toFixed(2)}`}</title>
              </circle>
              <circle cx={x} cy={toPickY(p.pick)} r="2.3" fill="#eab308" />
              {showLbl && (
                <text x={x} y={H - 8} textAnchor="middle" fontSize="9" fill="#cbd5e1">
                  {rawLbl}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    );
  };

  return (
    <div data-testid="comp-expanded-panel" className="comp-pass-expanded">
      {/* Main 5-Tab Bar (Twitch Livestream omitted) */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          borderBottom: '1px solid var(--season-border-subtle)',
          paddingBottom: 8,
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {tabItems.map(([k, label]) => (
            <button
              key={k}
              onClick={() => setTab(k)}
              className={`season-subtab ${tab === k ? 'active' : ''}`}
            >
              {label}
            </button>
          ))}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 11, color: 'var(--season-text-muted)' }}>
          {compDetails?.overallCount ? <span>{compDetails.overallCount.toLocaleString()} trận phân tích</span> : null}
          {c.patch && <span>Patch {c.patch}</span>}
        </div>
      </div>

      {/* TAB 1: Tùy Chọn & Bắt Đầu */}
      {tab === 'options' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(350px, 1.05fr) minmax(430px, 1.15fr)', gap: 16 }}>
          {/* Left Column */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {c.source === 'MetaTFT' && (
              <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                {(
                  [
                    ['early', 'Đầu Trận', null],
                    ['7', 'Cấp 7', compDetails?.levelShares?.['7']],
                    ['8', 'Cấp 8', compDetails?.levelShares?.['8']],
                    ['9', 'Cấp 9', compDetails?.levelShares?.['9']],
                    ['10', 'Cấp 10', compDetails?.levelShares?.['10']],
                    ['custom', 'Tùy Chỉnh', null],
                  ] as Array<[LevelSubTab, string, number | null | undefined]>
                ).map(([k, lbl, pct]) => (
                  <button
                    key={k}
                    onClick={() => setLevelSubTab(k)}
                    className={`season-subtab ${levelSubTab === k ? 'active' : ''}`}
                  >
                    {lbl}
                    {pct != null && pct > 0 ? (
                      <span style={{ fontSize: 10, color: 'var(--season-text-muted)', marginLeft: 4 }}>{pct}%</span>
                    ) : null}
                  </button>
                ))}
              </div>
            )}

            {detailLoading ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: 20, color: 'var(--season-text-muted)', fontSize: 12 }}>
                <RefreshCw size={14} /> Đang tải dữ liệu đầu trận &amp; biến thể cấp độ từ MetaTFT...
              </div>
            ) : c.source === 'MetaTFT' && compDetails && levelSubTab === 'early' && compDetails.earlyOptions.length > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {compDetails.earlyOptions.map((eo) => (
                  <div
                    key={eo.level}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                      padding: '8px 10px',
                      borderRadius: 8,
                      background: 'var(--season-bg-card)',
                      border: '1px solid var(--season-border-card)',
                    }}
                  >
                    <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--season-text-secondary)', minWidth: 46 }}>
                      Cấp {eo.level}
                    </span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flex: 1, flexWrap: 'wrap' }}>
                      {eo.units.map((u, ui) => (
                        <ChampPortrait
                          key={`${u.name}-${ui}`}
                          name={u.name}
                          imageUrl={u.imageUrl}
                          cost={u.cost || 1}
                          unlockable={Boolean(u.unlockable || champUnlockLookup.has(normKey(u.name)))}
                          size={34}
                          showName
                        />
                      ))}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                      <div style={{ textAlign: 'right' }}>
                        <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--season-stat-win)' }}>{eo.winRate.toFixed(1)}%</div>
                        <div style={{ fontSize: 9.5, color: 'var(--season-text-muted)' }}>Tỷ Lệ Thắng Vòng Đấu</div>
                      </div>
                      <button
                        onClick={() => handleCopyVariant(`early-${eo.level}`, eo.units)}
                        title="Copy mã đội hình TFT (Team Planner)"
                        style={{
                          padding: '5px 7px',
                          borderRadius: 6,
                          background: copiedVariantKey === `early-${eo.level}` ? 'rgba(34,197,94,0.2)' : 'var(--season-bg-elevated)',
                          border: '1px solid var(--season-border-card)',
                          color: copiedVariantKey === `early-${eo.level}` ? '#4ade80' : '#cbd5e1',
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                        }}
                      >
                        {copiedVariantKey === `early-${eo.level}` ? <Check size={12} /> : <Copy size={12} />}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : c.source === 'MetaTFT' && compDetails && levelSubTab === 'custom' ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {/* +1 Tộc/Hệ filter bar */}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '6px 8px',
                    borderRadius: 8,
                    background: 'var(--season-bg-card)',
                    border: '1px solid var(--season-border-card)',
                  }}
                >
                  <div style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--season-text-secondary)', textAlign: 'center', minWidth: 52, flexShrink: 0 }}>
                    <div>+1 Tộc/Hệ</div>
                    <div style={{ fontSize: 9.5, color: 'var(--season-text-muted)', marginTop: 2 }}>Hạng TB</div>
                    <div style={{ fontSize: 9.5, color: 'var(--season-text-muted)' }}>Tần Suất</div>
                  </div>
                  <div style={{ display: 'flex', gap: 6, overflowX: 'auto', flex: 1, paddingBottom: 2 }}>
                    {traitStats.slice(0, 12).map((ts) => {
                      const active = selectedCustomTrait === ts.name;
                      return (
                        <button
                          key={ts.id}
                          onClick={() => setSelectedCustomTrait(active ? '' : ts.name)}
                          title={`${ts.name} — Hạng TB ${ts.avg.toFixed(2)} (${ts.pcnt}%)`}
                          style={{
                            minWidth: 48,
                            padding: '4px 6px',
                            borderRadius: 7,
                            background: active ? 'rgba(255, 214, 10, 0.18)' : 'var(--season-bg-panel-inner)',
                            border: active ? '1px solid var(--season-prism-gold)' : '1px solid var(--season-border-card)',
                            cursor: 'pointer',
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            gap: 2,
                            flexShrink: 0,
                          }}
                        >
                          {ts.imageUrl ? (
                            <img src={ts.imageUrl} alt={ts.name} style={{ width: 18, height: 18, objectFit: 'contain' }} />
                          ) : (
                            <span style={{ fontSize: 9, color: '#fff' }}>{ts.name.slice(0, 4)}</span>
                          )}
                          <span style={{ fontSize: 11, fontWeight: 800, color: avgColor(ts.avg) }}>{ts.avg.toFixed(2)}</span>
                          <span style={{ fontSize: 9.5, color: 'var(--season-text-muted)' }}>{ts.pcnt}%</span>
                        </button>
                      );
                    })}
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 3, flexShrink: 0 }}>
                    {(['7', '8', '9', '10'] as const).map((lk) => (
                      <button
                        key={lk}
                        onClick={() => setCustomLevel(lk)}
                        className={`season-subtab ${customLevel === lk ? 'active' : ''}`}
                        style={{ padding: '2px 8px', fontSize: 10 }}
                      >
                        Cấp {lk}
                      </button>
                    ))}
                  </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 360, overflowY: 'auto' }}>
                  {customTraitOptions.slice(0, 10).map((opt, idx) => (
                    <div
                      key={idx}
                      style={{
                        padding: '8px 10px',
                        borderRadius: 8,
                        background: 'var(--season-bg-card)',
                        border: '1px solid var(--season-border-card)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 6,
                      }}
                    >
                      {opt.traits && opt.traits.length > 0 && (
                        <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--season-text-primary)' }}>
                          {opt.traits.slice(0, 6).join(', ')}
                        </div>
                      )}
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                        <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', flex: 1 }}>
                          {opt.units.map((u, ui) => (
                            <ChampPortrait
                              key={`${u.name}-${ui}`}
                              name={u.name}
                              imageUrl={u.imageUrl}
                              cost={u.cost || 1}
                              unlockable={Boolean(u.unlockable || champUnlockLookup.has(normKey(u.name)))}
                              size={32}
                              showName
                            />
                          ))}
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                          <div style={{ textAlign: 'right' }}>
                            <div style={{ fontSize: 15, fontWeight: 800, color: avgColor(opt.avg) }}>{opt.avg.toFixed(2)}</div>
                            <div style={{ fontSize: 9.5, color: 'var(--season-text-muted)' }}>Hạng TB</div>
                          </div>
                          <button
                            onClick={() => handleCopyVariant(`custom-${customLevel}-${idx}`, opt.units, (opt.traits || []).join(' '))}
                            title="Copy mã đội hình TFT (Team Planner)"
                            style={{
                              padding: '5px 7px',
                              borderRadius: 6,
                              background: copiedVariantKey === `custom-${customLevel}-${idx}` ? 'rgba(34,197,94,0.2)' : 'var(--season-bg-elevated)',
                              border: '1px solid var(--season-border-card)',
                              color: copiedVariantKey === `custom-${customLevel}-${idx}` ? '#4ade80' : '#cbd5e1',
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                            }}
                          >
                            {copiedVariantKey === `custom-${customLevel}-${idx}` ? <Check size={12} /> : <Copy size={12} />}
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                  {customTraitOptions.length === 0 && (
                    <div style={{ fontSize: 12, color: 'var(--season-text-muted)', padding: 12, background: 'var(--season-bg-card)', borderRadius: 8 }}>
                      Không có biến thể khớp tộc/hệ đã chọn ở Cấp {customLevel}.
                    </div>
                  )}
                </div>
              </div>
            ) : c.source === 'MetaTFT' && compDetails && (levelSubTab === '7' || levelSubTab === '8' || levelSubTab === '9' || levelSubTab === '10') ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 420, overflowY: 'auto' }}>
                {(compDetails.levelOptions[levelSubTab] || []).slice(0, 10).map((opt, idx) => (
                  <div
                    key={idx}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 6,
                      padding: '8px 10px',
                      borderRadius: 8,
                      background: 'var(--season-bg-card)',
                      border: '1px solid var(--season-border-card)',
                    }}
                  >
                    {opt.traits && opt.traits.length > 0 && (
                      <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--season-text-primary)' }}>
                        {opt.traits.slice(0, 6).join(', ')}
                      </div>
                    )}
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 5, flex: 1, flexWrap: 'wrap' }}>
                        {opt.units.map((u, ui) => (
                          <ChampPortrait
                            key={`${u.name}-${ui}`}
                            name={u.name}
                            imageUrl={u.imageUrl}
                            cost={u.cost || 1}
                            unlockable={Boolean(u.unlockable || champUnlockLookup.has(normKey(u.name)))}
                            size={32}
                            showName
                          />
                        ))}
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                        <div style={{ textAlign: 'right' }}>
                          <div style={{ fontSize: 14, fontWeight: 800, color: avgColor(opt.avg) }}>{opt.avg.toFixed(2)}</div>
                          <div style={{ fontSize: 9.5, color: 'var(--season-text-muted)' }}>Hạng TB ({opt.playRate}%)</div>
                        </div>
                        <button
                          onClick={() => handleCopyVariant(`lvl-${levelSubTab}-${idx}`, opt.units, (opt.traits || []).join(' '))}
                          title="Copy mã đội hình TFT (Team Planner)"
                          style={{
                            padding: '5px 7px',
                            borderRadius: 6,
                            background: copiedVariantKey === `lvl-${levelSubTab}-${idx}` ? 'rgba(34,197,94,0.2)' : 'var(--season-bg-elevated)',
                            border: '1px solid var(--season-border-card)',
                            color: copiedVariantKey === `lvl-${levelSubTab}-${idx}` ? '#4ade80' : '#cbd5e1',
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                          }}
                        >
                          {copiedVariantKey === `lvl-${levelSubTab}-${idx}` ? <Check size={12} /> : <Copy size={12} />}
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
                {(!compDetails.levelOptions[levelSubTab] || compDetails.levelOptions[levelSubTab].length === 0) && (
                  <div style={{ fontSize: 12, color: 'var(--season-text-muted)', padding: 12, background: 'var(--season-bg-card)', borderRadius: 8 }}>
                    Không đủ dữ liệu biến thể ở Cấp {levelSubTab}.
                  </div>
                )}
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {(c.style || c.guide || c.conditions) && (
                  <div style={{ background: 'var(--season-bg-card)', borderRadius: 8, padding: 12, border: '1px solid var(--season-border-card)' }}>
                    <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--season-prism-gold)', marginBottom: 6, display: 'flex', alignItems: 'center', gap: 6 }}>
                      <Sparkles size={13} /> {playstyleGuideTitle}
                    </div>
                    {c.style && <p style={{ margin: '0 0 6px', fontSize: 12, lineHeight: 1.5, color: 'var(--season-text-primary)' }}>{c.style}</p>}
                    {c.guide && c.guide !== c.style && (
                      <p style={{ margin: '0 0 6px', fontSize: 11.5, lineHeight: 1.45, color: 'var(--season-text-secondary)' }}>{c.guide}</p>
                    )}
                    {c.conditions && (
                      <p style={{ margin: 0, fontSize: 11.5, color: 'var(--season-prism-gold)' }}>Điều kiện: {c.conditions}</p>
                    )}
                  </div>
                )}
                {LEVELING_CURVES[0] && (
                  <div style={{ background: 'var(--season-bg-card)', borderRadius: 8, padding: 10, border: '1px solid var(--season-border-card)' }}>
                    <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--season-prism-cyan)', marginBottom: 5 }}>Gợi ý giữ máu &amp; lên cấp</div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                      {LEVELING_CURVES[0].stages.slice(0, 4).map((st, idx) => (
                        <div key={idx} style={{ fontSize: 11, color: 'var(--season-text-secondary)' }}>
                          <strong style={{ color: 'var(--season-text-primary)' }}>{st.stage}</strong> ({lang === 'vi' ? `Cấp ${st.level}` : `Lv ${st.level}`}):{' '}
                          {lang === 'vi' ? st.note : st.noteEn}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Right Column */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', gap: 10, alignItems: 'stretch' }}>
              <div
                style={{
                  flex: 1,
                  background: 'var(--season-bg-board)',
                  borderRadius: 9,
                  padding: 12,
                  border: '1px solid var(--season-border-card)',
                  overflowX: 'auto',
                }}
              >
                <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--season-prism-gold)', marginBottom: 8 }}>
                  Bài Trí Đội Hình (4×7)
                </div>
                <HexBoard board={positionedBoard} compact />
              </div>

              {c.augments.length > 0 && (
                <div
                  style={{
                    width: 112,
                    background: 'var(--season-bg-card)',
                    borderRadius: 9,
                    padding: '10px 8px',
                    border: '1px solid var(--season-border-card)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6,
                  }}
                >
                  <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--season-prism-pink)', textAlign: 'center' }}>Nâng Cấp</div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, alignItems: 'center' }}>
                    {c.augments.slice(0, 4).map((aug, ai) => (
                      <div
                        key={ai}
                        title={`[${aug.rank || 'A'}] ${aug.name}`}
                        style={{ display: 'flex', alignItems: 'center', gap: 5, width: '100%' }}
                      >
                        {aug.imageUrl ? (
                          <img
                            src={aug.imageUrl}
                            alt={aug.name}
                            style={{ width: 24, height: 24, borderRadius: 5, border: '1px solid rgba(255, 214, 10, 0.45)', flexShrink: 0 }}
                          />
                        ) : (
                          <span style={{ fontSize: 10, fontWeight: 800, color: 'var(--season-prism-gold)', minWidth: 16 }}>
                            {aug.rank || 'A'}
                          </span>
                        )}
                        <span style={{ fontSize: 10, color: 'var(--season-text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {aug.name}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Leveling Timeline + Rerolls */}
            <div style={{ background: 'var(--season-bg-card)', borderRadius: 8, padding: '8px 12px', border: '1px solid var(--season-border-card)' }}>
              <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--season-prism-gold)', marginBottom: 6 }}>
                Lên Cấp: {c.playstyle}
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                {(compDetails?.levels && compDetails.levels.length > 0
                  ? compDetails.levels
                  : defaultLevelTimeline(c.playstyle)
                ).map((lv) => (
                  <div key={lv.level} style={{ textAlign: 'center', minWidth: 44 }}>
                    <div style={{ fontSize: 10.5, color: 'var(--season-text-muted)' }}>Cấp {lv.level}</div>
                    <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--season-prism-cyan)', marginTop: 2 }}>
                      {lv.stage && lv.round ? `${lv.stage}-${lv.round}` : lv.stage || '-'}
                    </div>
                  </div>
                ))}
              </div>
              {compDetails?.rerolls && Object.keys(compDetails.rerolls).length > 0 && (
                <div style={{ display: 'flex', justifyContent: 'center', gap: 12, marginTop: 6, paddingTop: 5, borderTop: '1px solid rgba(255,255,255,0.06)', fontSize: 11, color: '#cbd5e1' }}>
                  {Object.entries(compDetails.rerolls).slice(0, 4).map(([st, val]) => (
                    <span key={st} title={`Số lần roll trung bình ở Vòng ${st}`}>
                      <RefreshCw size={10} color="#ffd60a" style={{ verticalAlign: 'middle', marginRight: 3 }} />
                      <strong style={{ color: '#f8fafc' }}>{val}</strong>
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* Carousel Priority */}
            {carouselIcons.length > 0 && (
              <div style={{ background: 'var(--season-bg-card)', borderRadius: 8, padding: '8px 12px', border: '1px solid var(--season-border-card)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--season-prism-gold)' }}>Ưu Tiên Vòng Đi Chợ</span>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                  {carouselIcons.slice(0, 9).map((it, idx) => (
                    <div key={idx} title={it.name} style={{ position: 'relative', display: 'inline-flex', alignItems: 'center' }}>
                      {it.imageUrl ? (
                        <img
                          src={it.imageUrl}
                          alt={it.name}
                          style={{ width: 26, height: 26, borderRadius: 5, border: '1px solid rgba(255, 214, 10, 0.42)' }}
                        />
                      ) : (
                        <span style={{ fontSize: 10.5, padding: '2px 6px', borderRadius: 4, background: 'var(--season-bg-elevated)', color: 'var(--season-text-primary)' }}>
                          {it.name}
                        </span>
                      )}
                      {it.count > 1 && (
                        <span
                          style={{
                            position: 'absolute',
                            bottom: -4,
                            right: -4,
                            padding: '0 3px',
                            borderRadius: 3,
                            background: '#0d0b14',
                            border: '1px solid rgba(255,214,10,0.55)',
                            color: '#f8fafc',
                            fontSize: 9,
                            fontWeight: 800,
                          }}
                        >
                          x{it.count}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: Tướng & Trang Bị */}
      {tab === 'unitsItems' && (
        unitStats.length > 0 || itemStats.length > 0 ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(200px, 0.9fr) minmax(220px, 1fr) minmax(380px, 1.8fr)', gap: 12 }}>
            {/* Column 1: Tỷ Lệ Sử Dụng Tướng */}
            <div style={{ background: 'var(--season-bg-card)', borderRadius: 8, padding: 10, border: '1px solid var(--season-border-card)', display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--season-prism-gold)', textAlign: 'center' }}>
                Tỷ Lệ Sử Dụng Tướng
              </div>
              <div style={{ position: 'relative' }}>
                <Search size={12} color="#8b9bb4" style={{ position: 'absolute', left: 8, top: 8 }} />
                <input
                  value={champSearch}
                  onChange={(e) => setChampSearch(e.target.value)}
                  placeholder="Tìm kiếm tướng..."
                  style={{ width: '100%', padding: '5px 8px 5px 24px', borderRadius: 6, background: 'var(--season-bg-panel-inner)', border: '1px solid rgba(255,255,255,0.1)', color: 'var(--season-text-primary)', fontSize: 11 }}
                />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 340, overflowY: 'auto' }}>
                {filteredChamps.map((u) => {
                  const selected = activeUnit?.id === u.id;
                  return (
                    <div
                      key={u.id}
                      onClick={() => setSelectedChampId(u.id)}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 6,
                        padding: '3px 5px',
                        borderRadius: 6,
                        cursor: 'pointer',
                        background: selected ? 'rgba(255, 214, 10, 0.14)' : 'transparent',
                        border: selected ? '1px solid rgba(255, 214, 10, 0.45)' : '1px solid transparent',
                      }}
                    >
                      <ChampPortrait
                        name={u.name}
                        imageUrl={u.imageUrl}
                        cost={u.cost || 1}
                        unlockable={Boolean(u.unlockable)}
                        size={28}
                      />
                      <div style={{ flex: 1, height: 22, background: 'rgba(255,255,255,0.05)', borderRadius: 4, overflow: 'hidden', position: 'relative' }}>
                        <div style={{ width: `${Math.min(100, u.pcnt)}%`, height: '100%', background: 'rgba(148, 163, 184, 0.25)' }} />
                        <span style={{ position: 'absolute', left: 6, top: 3, fontSize: 10.5, color: '#e2e8f0', fontWeight: 600 }}>
                          {u.name}
                        </span>
                      </div>
                      <div style={{ textAlign: 'right', minWidth: 38 }}>
                        <div style={{ fontSize: 11, fontWeight: 800, color: avgColor(u.avg) }}>{u.avg.toFixed(2)}</div>
                        <div style={{ fontSize: 9.5, color: 'var(--season-text-muted)' }}>{u.pcnt}%</div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Column 2: Selected Champion Star & Item Count Breakdown */}
            <div style={{ background: 'var(--season-bg-card)', borderRadius: 8, padding: 12, border: '1px solid var(--season-border-card)', display: 'flex', flexDirection: 'column', gap: 12 }}>
              {activeUnit ? (
                <>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <ChampPortrait
                        name={activeUnit.name}
                        imageUrl={activeUnit.imageUrl}
                        cost={activeUnit.cost || 1}
                        unlockable={Boolean(activeUnit.unlockable)}
                        size={42}
                      />
                      <div>
                        <div style={{ fontSize: 14, fontWeight: 800, color: '#ffffff' }}>{activeUnit.name}</div>
                        <div style={{ fontSize: 10.5, color: 'var(--season-text-muted)' }}>{activeUnit.pcnt}% xuất hiện</div>
                      </div>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <div style={{ fontSize: 18, fontWeight: 800, color: avgColor(activeUnit.avg) }}>{activeUnit.avg.toFixed(2)}</div>
                      <div style={{ fontSize: 10, color: 'var(--season-text-muted)' }}>Hạng TB</div>
                    </div>
                  </div>

                  <div>
                    <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--season-prism-gold)', textAlign: 'center', marginBottom: 6 }}>
                      Cấp Sao Tướng
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                      {activeUnit.tiers.map((t) => (
                        <div key={t.tier} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span style={{ minWidth: 34, fontSize: 11, color: '#facc15', textAlign: 'right' }}>
                            {'★'.repeat(Math.min(4, Math.max(1, t.tier)))}
                          </span>
                          <div style={{ flex: 1, height: 22, background: 'rgba(255,255,255,0.05)', borderRadius: 4, overflow: 'hidden', position: 'relative' }}>
                            <div style={{ width: `${Math.min(100, t.pcnt)}%`, height: '100%', background: 'rgba(148, 163, 184, 0.28)' }} />
                          </div>
                          <div style={{ textAlign: 'right', minWidth: 42 }}>
                            <div style={{ fontSize: 11, fontWeight: 800, color: avgColor(t.avg) }}>{t.avg.toFixed(2)}</div>
                            <div style={{ fontSize: 9.5, color: 'var(--season-text-muted)' }}>{t.pcnt}%</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--season-prism-gold)', textAlign: 'center', marginBottom: 6 }}>
                      Số Lượng Trang Bị
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                      {activeUnit.numItems.map((ni) => (
                        <div key={ni.numItems} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span style={{ minWidth: 56, fontSize: 10.5, color: '#cbd5e1', textAlign: 'right' }}>
                            {ni.numItems} Trang bị
                          </span>
                          <div style={{ flex: 1, height: 20, background: 'rgba(255,255,255,0.05)', borderRadius: 4, overflow: 'hidden' }}>
                            <div style={{ width: `${Math.min(100, ni.pcnt)}%`, height: '100%', background: 'rgba(148, 163, 184, 0.28)' }} />
                          </div>
                          <div style={{ textAlign: 'right', minWidth: 42 }}>
                            <div style={{ fontSize: 11, fontWeight: 800, color: avgColor(ni.avg) }}>{ni.avg.toFixed(2)}</div>
                            <div style={{ fontSize: 9.5, color: 'var(--season-text-muted)' }}>{ni.pcnt}%</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              ) : null}
            </div>

            {/* Column 3: Trang Bị / Tướng + Đồ / Full Builds */}
            <div style={{ background: 'var(--season-bg-card)', borderRadius: 8, padding: 10, border: '1px solid var(--season-border-card)', display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', gap: 4 }}>
                  {(
                    [
                      ['items', 'Trang Bị'],
                      ['unitItems', 'Tướng + Đồ'],
                      ['fullBuilds', 'Full Builds'],
                    ] as Array<[RightBuildSubTab, string]>
                  ).map(([k, lbl]) => (
                    <button
                      key={k}
                      onClick={() => setRightBuildTab(k)}
                      className={`season-subtab ${rightBuildTab === k ? 'active' : ''}`}
                      style={{ fontSize: 11, padding: '4px 9px' }}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
                <div style={{ position: 'relative', flex: 1, minWidth: 140 }}>
                  <Search size={12} color="#8b9bb4" style={{ position: 'absolute', left: 8, top: 7 }} />
                  <input
                    value={itemSearch}
                    onChange={(e) => setItemSearch(e.target.value)}
                    placeholder="Tìm trang bị..."
                    style={{ width: '100%', padding: '4px 8px 4px 24px', borderRadius: 6, background: 'var(--season-bg-panel-inner)', border: '1px solid rgba(255,255,255,0.1)', color: 'var(--season-text-primary)', fontSize: 11 }}
                  />
                </div>
              </div>

              {rightBuildTab === 'items' && (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 0.95fr', gap: 10 }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 315, overflowY: 'auto' }}>
                    {filteredItems.map((it) => {
                      const sel = activeItem?.id === it.id;
                      const barW = Math.min(100, (it.pcnt / Math.max(100, filteredItems[0]?.pcnt || 100)) * 100);
                      return (
                        <div
                          key={it.id}
                          onClick={() => setSelectedItemId(it.id)}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 6,
                            padding: '3px 5px',
                            borderRadius: 6,
                            cursor: 'pointer',
                            background: sel ? 'rgba(255, 214, 10, 0.14)' : 'transparent',
                            border: sel ? '1px solid rgba(255, 214, 10, 0.45)' : '1px solid transparent',
                          }}
                        >
                          {it.imageUrl ? (
                            <img src={it.imageUrl} alt={it.name} style={{ width: 26, height: 26, borderRadius: 4, flexShrink: 0 }} />
                          ) : (
                            <div style={{ width: 26, height: 26, borderRadius: 4, background: 'var(--season-bg-elevated)', flexShrink: 0 }} />
                          )}
                          <div style={{ flex: 1, height: 20, background: 'rgba(255,255,255,0.05)', borderRadius: 4, overflow: 'hidden', position: 'relative' }}>
                            <div style={{ width: `${barW}%`, height: '100%', background: 'rgba(148, 163, 184, 0.25)' }} />
                            <span style={{ position: 'absolute', left: 5, top: 2, fontSize: 10, color: '#e2e8f0', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '92%' }}>
                              {it.name}
                            </span>
                          </div>
                          <div style={{ textAlign: 'right', minWidth: 42 }}>
                            <div style={{ fontSize: 10.5, fontWeight: 800, color: avgColor(it.avg) }}>{it.avg.toFixed(2)}</div>
                            <div style={{ fontSize: 9, color: 'var(--season-text-muted)' }}>{it.pcnt}%</div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Selected Item Detail + Tướng Tối Ưu Nhất */}
                  <div style={{ background: 'var(--season-bg-panel-inner)', borderRadius: 8, padding: 10, display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {activeItem ? (
                      <>
                        <div style={{ textAlign: 'center' }}>
                          <div style={{ fontSize: 12, fontWeight: 700, color: '#f8fafc', marginBottom: 6 }}>{activeItem.name}</div>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 14 }}>
                            {activeItem.imageUrl ? (
                              <img src={activeItem.imageUrl} alt={activeItem.name} style={{ width: 40, height: 40, borderRadius: 6, border: '1px solid rgba(255,214,10,0.45)' }} />
                            ) : null}
                            <div>
                              <div style={{ fontSize: 16, fontWeight: 800, color: avgColor(activeItem.avg) }}>{activeItem.avg.toFixed(2)}</div>
                              <div style={{ fontSize: 10, color: 'var(--season-text-muted)' }}>Hạng TB</div>
                            </div>
                          </div>
                        </div>

                        <div>
                          <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--season-prism-gold)', textAlign: 'center', marginBottom: 6 }}>
                            Tướng Tối Ưu Nhất
                          </div>
                          <div style={{ display: 'grid', gridTemplateColumns: '42px 1fr 48px', fontSize: 10, color: 'var(--season-text-muted)', paddingBottom: 4 }}>
                            <span>Tướng</span>
                            <span>Hạng TB</span>
                            <span style={{ textAlign: 'right' }}>Tần Suất</span>
                          </div>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 5, maxHeight: 190, overflowY: 'auto' }}>
                            {activeItem.units.map((h) => (
                              <div key={h.id} style={{ display: 'grid', gridTemplateColumns: '42px 1fr 48px', alignItems: 'center', gap: 4 }}>
                                <ChampPortrait
                                  name={h.name}
                                  imageUrl={h.imageUrl}
                                  cost={h.cost || 1}
                                  unlockable={Boolean(h.unlockable)}
                                  size={28}
                                />
                                <div style={{ fontSize: 11.5, fontWeight: 700, color: avgColor(h.avg) }}>
                                  {h.avg.toFixed(2)}{' '}
                                  <span style={{ fontSize: 10, color: deltaColor(h.placeChange) }}>
                                    ({h.placeChange > 0 ? `+${h.placeChange.toFixed(2)}` : h.placeChange.toFixed(2)})
                                  </span>
                                </div>
                                <div style={{ textAlign: 'right', fontSize: 11, fontWeight: 700, color: '#f8fafc' }}>
                                  {h.itemPick}%
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      </>
                    ) : null}
                  </div>
                </div>
              )}

              {rightBuildTab === 'unitItems' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 5, maxHeight: 315, overflowY: 'auto' }}>
                  {flatUnitItemCombos.map((row, idx) => (
                    <div key={idx} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '4px 6px', borderRadius: 6, background: 'var(--season-bg-panel-inner)' }}>
                      <ChampPortrait name={row.champName} imageUrl={row.champImg} cost={row.champCost || 1} unlockable={Boolean(row.champUnlock)} size={28} />
                      {row.itemImg ? <img src={row.itemImg} alt={row.itemName} style={{ width: 26, height: 26, borderRadius: 4 }} /> : null}
                      <div style={{ flex: 1, fontSize: 11, color: '#e2e8f0' }}>
                        <strong>{row.champName}</strong> + {row.itemName}
                      </div>
                      <div style={{ textAlign: 'right', minWidth: 50 }}>
                        <div style={{ fontSize: 11.5, fontWeight: 800, color: avgColor(row.avg) }}>{row.avg.toFixed(2)}</div>
                        <div style={{ fontSize: 9.5, color: 'var(--season-text-muted)' }}>{row.unitPick}%</div>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {rightBuildTab === 'fullBuilds' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 5, maxHeight: 315, overflowY: 'auto' }}>
                  {filteredBuilds.map((b, idx) => {
                    const maxPr = filteredBuilds[0]?.playRate || 10;
                    const w = Math.min(100, (b.playRate / Math.max(1, maxPr)) * 100);
                    return (
                      <div key={idx} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '4px 6px', borderRadius: 6, background: 'var(--season-bg-panel-inner)' }}>
                        <ChampPortrait
                          name={b.unitName}
                          imageUrl={b.unitImageUrl}
                          cost={b.unitCost || 1}
                          unlockable={Boolean(b.unitUnlockable)}
                          size={30}
                        />
                        <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
                          {b.items.map((it, ii) =>
                            it.imageUrl ? (
                              <img key={ii} src={it.imageUrl} alt={it.name} title={it.name} style={{ width: 26, height: 26, borderRadius: 4, border: '1px solid rgba(255,214,10,0.4)' }} />
                            ) : (
                              <span key={ii} style={{ fontSize: 9.5, padding: '2px 4px', borderRadius: 3, background: 'var(--season-bg-elevated)' }}>{it.name}</span>
                            )
                          )}
                        </div>
                        <div style={{ flex: 1, height: 20, background: 'rgba(255,255,255,0.05)', borderRadius: 4, overflow: 'hidden' }}>
                          <div style={{ width: `${w}%`, height: '100%', background: 'rgba(148, 163, 184, 0.3)' }} />
                        </div>
                        <div style={{ textAlign: 'right', minWidth: 46 }}>
                          <div style={{ fontSize: 11.5, fontWeight: 800, color: avgColor(b.avg) }}>{b.avg.toFixed(2)}</div>
                          <div style={{ fontSize: 9.5, color: 'var(--season-text-muted)' }}>{b.playRate}%</div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        ) : (
          /* Fallback for non-MetaTFT comps */
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {c.carryBuilds && c.carryBuilds.length > 0 && (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 8 }}>
                {c.carryBuilds.map((cb, idx) => {
                  const icons = cb.itemIcons && cb.itemIcons.length > 0
                    ? cb.itemIcons
                    : cb.items.map((n) => ({ name: n, imageUrl: '' }));
                  return (
                    <div
                      key={idx}
                      style={{
                        background: 'var(--season-bg-card)',
                        borderRadius: 8,
                        padding: '8px 10px',
                        border: '1px solid var(--season-border-card)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                        <ChampPortrait
                          name={cb.champion}
                          imageUrl={cb.championImageUrl}
                          cost={cb.championCost || 1}
                          unlockable={champUnlockLookup.has(normKey(cb.champion))}
                          size={36}
                        />
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--season-text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {cb.champion}
                          </div>
                          {cb.role && (
                            <div style={{ fontSize: 10, color: 'var(--season-prism-cyan)', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                              <Shield size={10} /> {cb.role}
                            </div>
                          )}
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexShrink: 0 }}>
                        {icons.slice(0, 3).map((it, i) =>
                          it.imageUrl ? (
                            <img key={i} src={it.imageUrl} alt={it.name} title={it.name} style={{ width: 28, height: 28, borderRadius: 5, border: '1px solid rgba(255, 214, 10, 0.4)' }} />
                          ) : (
                            <span key={i} style={{ fontSize: 10, padding: '2px 5px', borderRadius: 4, background: 'var(--season-bg-elevated)', color: 'var(--season-text-secondary)' }}>
                              {it.name}
                            </span>
                          )
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            <div style={{ background: 'var(--season-bg-card)', borderRadius: 8, padding: 10, border: '1px solid var(--season-border-card)' }}>
              <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--season-prism-gold)', marginBottom: 6, display: 'flex', alignItems: 'center', gap: 5 }}>
                <Swords size={13} /> {coreItemsTitle}
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {(c.itemPriorityIcons && c.itemPriorityIcons.length > 0
                  ? c.itemPriorityIcons
                  : (c.itemPriorities.length ? c.itemPriorities : c.items).map((n) => ({ name: n, imageUrl: '' }))
                )
                  .slice(0, 12)
                  .map((it, idx) => (
                    <span
                      key={idx}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                        fontSize: 11,
                        padding: '3px 7px',
                        borderRadius: 6,
                        background: 'var(--season-bg-panel-inner)',
                        color: 'var(--season-text-primary)',
                        border: '1px solid var(--season-border-card)',
                      }}
                    >
                      {it.imageUrl ? <img src={it.imageUrl} alt={it.name} style={{ width: 18, height: 18, borderRadius: 3 }} /> : null}
                      {it.name}
                    </span>
                  ))}
              </div>
            </div>
          </div>
        )
      )}

      {/* TAB 3: Tộc/Hệ & Số Liệu */}
      {tab === 'traitsStats' && (
        traitStats.length > 0 ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(220px, 0.9fr) minmax(200px, 0.9fr) minmax(380px, 1.6fr)', gap: 12 }}>
            {/* Col 1: Tỷ Lệ Sử Dụng Tộc/Hệ */}
            <div style={{ background: 'var(--season-bg-card)', borderRadius: 8, padding: 10, border: '1px solid var(--season-border-card)', display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--season-prism-gold)', textAlign: 'center' }}>
                Tỷ Lệ Sử Dụng Tộc/Hệ
              </div>
              <div style={{ position: 'relative' }}>
                <Search size={12} color="#8b9bb4" style={{ position: 'absolute', left: 8, top: 8 }} />
                <input
                  value={traitSearch}
                  onChange={(e) => setTraitSearch(e.target.value)}
                  placeholder="Tìm kiếm..."
                  style={{ width: '100%', padding: '5px 8px 5px 24px', borderRadius: 6, background: 'var(--season-bg-panel-inner)', border: '1px solid rgba(255,255,255,0.1)', color: 'var(--season-text-primary)', fontSize: 11 }}
                />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5, maxHeight: 330, overflowY: 'auto' }}>
                {filteredTraits.map((tr) => {
                  const sel = activeTrait?.id === tr.id;
                  return (
                    <div
                      key={tr.id}
                      onClick={() => setSelectedTraitId(tr.id)}
                      onMouseEnter={(e) => onTraitEnter(tr.name, tr.levels[0]?.unitCount || 1, e)}
                      onMouseMove={onTraitMove}
                      onMouseLeave={onTraitLeave}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 6,
                        padding: '3px 5px',
                        borderRadius: 6,
                        cursor: 'pointer',
                        background: sel ? 'rgba(255, 214, 10, 0.14)' : 'transparent',
                        border: sel ? '1px solid rgba(255, 214, 10, 0.45)' : '1px solid transparent',
                      }}
                    >
                      {tr.imageUrl ? (
                        <img src={tr.imageUrl} alt={tr.name} style={{ width: 22, height: 22, objectFit: 'contain', flexShrink: 0 }} />
                      ) : (
                        <span style={{ fontSize: 9, minWidth: 22 }}>{tr.name.slice(0, 3)}</span>
                      )}
                      <div style={{ flex: 1, height: 22, background: 'rgba(255,255,255,0.05)', borderRadius: 4, overflow: 'hidden', display: 'flex' }}>
                        {tr.levels.map((lv, li) => (
                          <div
                            key={li}
                            title={`${tr.name} (${lv.unitCount || lv.level}): ${lv.pcnt}% • Hạng TB ${lv.avg.toFixed(2)}`}
                            style={{
                              width: `${Math.max(8, lv.pcnt)}%`,
                              background: STYLE_BAR_COLORS[lv.style || 'bronze'] || '#855130',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              fontSize: 9.5,
                              fontWeight: 700,
                              color: '#f8fafc',
                              borderRight: '1px solid rgba(0,0,0,0.25)',
                            }}
                          >
                            {lv.pcnt >= 12 ? lv.unitCount || lv.level : ''}
                          </div>
                        ))}
                      </div>
                      <div style={{ textAlign: 'right', minWidth: 40 }}>
                        <div style={{ fontSize: 10.5, fontWeight: 800, color: avgColor(tr.avg) }}>{tr.avg.toFixed(2)}</div>
                        <div style={{ fontSize: 9.5, color: 'var(--season-text-muted)' }}>{tr.pcnt}%</div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Col 2: Selected Trait Mốc Tộc/Hệ */}
            <div style={{ background: 'var(--season-bg-card)', borderRadius: 8, padding: 12, border: '1px solid var(--season-border-card)', display: 'flex', flexDirection: 'column', gap: 12 }}>
              {activeTrait ? (
                <>
                  <div style={{ textAlign: 'center', fontSize: 14, fontWeight: 800, color: '#ffffff' }}>{activeTrait.name}</div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-around' }}>
                    {activeTrait.imageUrl ? (
                      <img src={activeTrait.imageUrl} alt={activeTrait.name} style={{ width: 34, height: 34, objectFit: 'contain' }} />
                    ) : null}
                    <div style={{ textAlign: 'center' }}>
                      <div style={{ fontSize: 17, fontWeight: 800, color: avgColor(activeTrait.avg) }}>{activeTrait.avg.toFixed(2)}</div>
                      <div style={{ fontSize: 10, color: 'var(--season-text-muted)' }}>Hạng TB</div>
                    </div>
                    <div style={{ textAlign: 'center' }}>
                      <div style={{ fontSize: 17, fontWeight: 800, color: '#ffffff' }}>{activeTrait.pcnt}%</div>
                      <div style={{ fontSize: 10, color: 'var(--season-text-muted)' }}>Tỷ Lệ Sử Dụng</div>
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--season-prism-gold)', textAlign: 'center', marginBottom: 6 }}>
                      Mốc Tộc/Hệ
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '50px 1fr 56px', fontSize: 10.5, color: 'var(--season-text-muted)', paddingBottom: 4 }}>
                      <span>Mốc</span>
                      <span style={{ textAlign: 'center' }}>Hạng TB</span>
                      <span style={{ textAlign: 'right' }}>Tần Suất</span>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                      {activeTrait.levels.map((lv, idx) => (
                        <div key={idx} style={{ display: 'grid', gridTemplateColumns: '50px 1fr 56px', alignItems: 'center', fontSize: 12 }}>
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                              padding: '2px 6px',
                              borderRadius: 4,
                              background: STYLE_BAR_COLORS[lv.style || 'bronze'] || '#855130',
                              color: '#fff',
                              fontWeight: 700,
                              fontSize: 11,
                              width: 'fit-content',
                            }}
                          >
                            {lv.unitCount || lv.level}
                          </span>
                          <span style={{ textAlign: 'center', fontWeight: 800, color: avgColor(lv.avg) }}>{lv.avg.toFixed(2)}</span>
                          <span style={{ textAlign: 'right', fontWeight: 700, color: '#f8fafc' }}>{lv.pcnt}%</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              ) : null}
            </div>

            {/* Col 3: Histograms + Line Chart */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 0.85fr', gap: 10 }}>
                {/* Placement Distribution */}
                <div style={{ background: 'var(--season-bg-card)', borderRadius: 8, padding: 10, border: '1px solid var(--season-border-card)' }}>
                  <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--season-prism-gold)', textAlign: 'center', marginBottom: 8 }}>
                    Phân Bố Thứ Hạng
                  </div>
                  {c.placementDist && c.placementDist.length === 8 ? (
                    <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 4, height: 95, paddingTop: 14 }}>
                      {c.placementDist.map((pct, pi) => {
                        const maxP = Math.max(1, ...(c.placementDist || [1]));
                        const barH = Math.max(6, (pct / maxP) * 66);
                        return (
                          <div key={pi} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3 }}>
                            <span style={{ fontSize: 9, color: '#f8fafc', fontWeight: 700 }}>{pct}%</span>
                            <div
                              style={{
                                width: '100%',
                                height: barH,
                                borderRadius: '3px 3px 0 0',
                                background: pi < 4 ? 'rgba(148, 163, 184, 0.72)' : 'rgba(100, 116, 139, 0.45)',
                              }}
                            />
                            <span style={{ fontSize: 10, color: 'var(--season-text-muted)' }}>{pi + 1}</span>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div style={{ fontSize: 11, color: 'var(--season-text-muted)', textAlign: 'center', padding: 20 }}>Chưa có dữ liệu</div>
                  )}
                </div>

                {/* Players per game */}
                <div style={{ background: 'var(--season-bg-card)', borderRadius: 8, padding: 10, border: '1px solid var(--season-border-card)' }}>
                  <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--season-prism-gold)', textAlign: 'center', marginBottom: 8 }}>
                    Số Người Chơi Mỗi Trận
                  </div>
                  {(compDetails?.playerCounts || []).length > 0 ? (
                    <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 6, height: 95, paddingTop: 14 }}>
                      {(compDetails?.playerCounts || []).map((pc) => {
                        const maxP = Math.max(1, ...(compDetails?.playerCounts || []).map((x) => x.pcnt));
                        const barH = Math.max(4, (pc.pcnt / maxP) * 66);
                        return (
                          <div key={pc.players} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3 }}>
                            <span style={{ fontSize: 9, color: '#f8fafc', fontWeight: 700 }}>{pc.pcnt}%</span>
                            <div style={{ width: '100%', height: barH, borderRadius: '3px 3px 0 0', background: 'rgba(148, 163, 184, 0.65)' }} />
                            <span style={{ fontSize: 10, color: 'var(--season-text-muted)' }}>{pc.players}</span>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div style={{ fontSize: 11, color: 'var(--season-text-muted)', textAlign: 'center', padding: 20 }}>Chưa có dữ liệu</div>
                  )}
                </div>
              </div>

              {/* Dual-axis SVG Chart */}
              <div style={{ background: 'var(--season-bg-card)', borderRadius: 8, padding: 10, border: '1px solid var(--season-border-card)' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, marginBottom: 4, fontSize: 11.5 }}>
                  <span style={{ fontWeight: 700, color: 'var(--season-prism-gold)' }}>Thứ Hạng TB và Tỷ Lệ Chọn theo</span>
                  <button
                    onClick={() => setChartMode('trends')}
                    className={`season-subtab ${chartMode === 'trends' ? 'active' : ''}`}
                    style={{ fontSize: 10.5, padding: '2px 8px' }}
                  >
                    Thời Gian
                  </button>
                  <button
                    onClick={() => setChartMode('ranks')}
                    className={`season-subtab ${chartMode === 'ranks' ? 'active' : ''}`}
                    style={{ fontSize: 10.5, padding: '2px 8px' }}
                  >
                    Xếp Hạng
                  </button>
                </div>
                {renderLineChart()}
              </div>
            </div>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: 8 }}>
            <div style={{ fontSize: 12, color: 'var(--season-text-muted)' }}>
              Số liệu tộc/hệ chi tiết theo meta khả dụng cho đội hình MetaTFT. Tộc/hệ hiện có của đội hình:
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {resolveTraitBadgeData(c.traits, c.board, traits, champions).map((tb, idx) => (
                <div
                  key={idx}
                  onMouseEnter={(e) => onTraitEnter(tb.name, tb.count, e)}
                  onMouseMove={onTraitMove}
                  onMouseLeave={onTraitLeave}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '6px 10px',
                    borderRadius: 8,
                    background: 'var(--season-bg-card)',
                    border: '1px solid var(--season-border-card)',
                  }}
                >
                  {tb.imageUrl && <img src={tb.imageUrl} alt={tb.name} style={{ width: 18, height: 18 }} />}
                  <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--season-text-primary)' }}>
                    {tb.count} {tb.name}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )
      )}

      {/* TAB 4: Lõi & Mẹo Cao Thủ */}
      {tab === 'proTips' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {compDetails?.proGuide?.title && (
            <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--season-prism-cyan)' }}>
              {compDetails.proGuide.title}
              {compDetails.proGuide.author ? ` — ${compDetails.proGuide.author}` : ''}
            </div>
          )}
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(320px, 1fr) minmax(300px, 1fr)', gap: 14 }}>
            {/* Left: Pro Augments S/A/B/C/D */}
            <div style={{ background: 'var(--season-bg-card)', borderRadius: 8, padding: 10, border: '1px solid var(--season-border-card)', display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--season-prism-gold)', textAlign: 'center', marginBottom: 4 }}>
                Lõi Công Nghệ Đề Xuất
              </div>
              {proAugmentGroups.map((tg) => (
                <div
                  key={tg.tier}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    background: 'var(--season-bg-panel-inner)',
                    borderRadius: 6,
                    overflow: 'hidden',
                    minHeight: 54,
                  }}
                >
                  <div
                    style={{
                      width: 44,
                      alignSelf: 'stretch',
                      background: TIER_ROW_COLORS[tg.tier] || '#94a3b8',
                      color: '#0f172a',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontWeight: 900,
                      fontSize: 15,
                      flexShrink: 0,
                    }}
                  >
                    {tg.tier}
                  </div>
                  <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', padding: '6px 8px', flex: 1 }}>
                    {tg.augments.length > 0 ? (
                      tg.augments.map((aug, ai) => (
                        <div
                          key={ai}
                          title={aug.desc ? `${aug.name}\n${aug.desc}` : aug.name}
                          style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: 60, gap: 3 }}
                        >
                          {aug.imageUrl ? (
                            <img src={aug.imageUrl} alt={aug.name} style={{ width: 34, height: 34, borderRadius: 6, border: '1px solid rgba(255,214,10,0.4)' }} />
                          ) : (
                            <div style={{ width: 34, height: 34, borderRadius: 6, background: 'var(--season-bg-elevated)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 10, fontWeight: 800 }}>
                              {tg.tier}
                            </div>
                          )}
                          <span style={{ fontSize: 9.5, color: '#cbd5e1', maxWidth: 60, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', textAlign: 'center' }}>
                            {aug.name}
                          </span>
                        </div>
                      ))
                    ) : (
                      <span style={{ fontSize: 11.5, color: 'var(--season-text-muted)' }}>Trống</span>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* Right: Pro Tips + Set 19 Unlock Rules */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ background: 'var(--season-bg-card)', borderRadius: 8, padding: 12, border: '1px solid var(--season-border-card)' }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--season-prism-gold)', textAlign: 'center', marginBottom: 8 }}>
                  Mẹo Cao Thủ &amp; Cách Vận Hành
                </div>
                {compDetails?.proGuide?.notes && compDetails.proGuide.notes.length > 0 ? (
                  <ul style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12, color: '#e2e8f0', lineHeight: 1.5 }}>
                    {compDetails.proGuide.notes.map((line, i) => (
                      <li key={i}>{line}</li>
                    ))}
                  </ul>
                ) : (
                  <div style={{ fontSize: 12, color: '#cbd5e1', lineHeight: 1.5 }}>
                    {c.style && <p style={{ margin: '0 0 6px' }}>{c.style}</p>}
                    {c.guide && <p style={{ margin: 0 }}>{c.guide}</p>}
                  </div>
                )}
              </div>

              {c.unlockRules && c.unlockRules.length > 0 && (
                <div style={{ background: 'rgba(255, 42, 133, 0.08)', borderRadius: 8, padding: 10, border: '1px solid rgba(255, 214, 10, 0.34)' }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--season-prism-gold)', marginBottom: 6, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Unlock size={13} color="var(--season-prism-gold)" /> Cách Mở Khóa Tướng (Mùa 19)
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {c.unlockRules.map((ur, idx) => (
                      <div key={idx} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 11.5 }}>
                        <ChampPortrait name={ur.champion} imageUrl={ur.imageUrl} cost={ur.cost || 1} unlockable size={28} />
                        <div>
                          <strong style={{ color: 'var(--season-prism-gold)' }}>{ur.champion}: </strong>
                          <span style={{ color: 'var(--season-text-primary)' }}>{ur.vi}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: Khắc Chế (Hiệu Quả Với / Bất Lợi Trước — NO Twitch) */}
      {tab === 'counters' && (
        compDetails?.counters && (compDetails.counters.favorable.length > 0 || compDetails.counters.unfavorable.length > 0) ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'center', gap: 10 }}>
              <button
                onClick={() => setCounterMode('favorable')}
                className={`season-subtab ${counterMode === 'favorable' ? 'active' : ''}`}
                style={{ borderRadius: 99, padding: '6px 16px' }}
              >
                Hiệu Quả Với ({compDetails.counters.favorable.length})
              </button>
              <button
                onClick={() => setCounterMode('unfavorable')}
                className={`season-subtab ${counterMode === 'unfavorable' ? 'active' : ''}`}
                style={{ borderRadius: 99, padding: '6px 16px' }}
              >
                Bất Lợi Trước ({compDetails.counters.unfavorable.length})
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 400, overflowY: 'auto' }}>
              {activeCounters.map((row, idx) => (
                <div
                  key={`${row.clusterId}-${idx}`}
                  style={{
                    background: 'var(--season-bg-card)',
                    borderRadius: 8,
                    padding: '10px 14px',
                    border: '1px solid var(--season-border-card)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 14,
                    flexWrap: 'wrap',
                  }}
                >
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, flex: 1 }}>
                    <div style={{ fontSize: 13, fontWeight: 700, color: '#f8fafc' }}>{row.compName}</div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {row.units.map((u, ui) => (
                        <ChampPortrait
                          key={`${u.name}-${ui}`}
                          name={u.name}
                          imageUrl={u.imageUrl}
                          cost={u.cost || 1}
                          unlockable={Boolean(u.unlockable || champUnlockLookup.has(normKey(u.name)))}
                          size={34}
                        />
                      ))}
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 22, flexShrink: 0 }}>
                    <div style={{ textAlign: 'center' }}>
                      <div style={{ fontSize: 16, fontWeight: 800, color: '#f8fafc' }}>{row.similarity}%</div>
                      <div style={{ fontSize: 10, color: 'var(--season-text-muted)' }}>Độ Tương Đồng</div>
                    </div>
                    <div style={{ textAlign: 'center', minWidth: 64 }}>
                      <div style={{ fontSize: 16, fontWeight: 800, color: deltaColor(row.placeChange) }}>
                        {row.placeChange > 0 ? `+${row.placeChange.toFixed(2)}` : row.placeChange.toFixed(2)}
                      </div>
                      <div style={{ fontSize: 10, color: 'var(--season-text-muted)' }}>Hạng TB</div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div style={{ fontSize: 12, color: 'var(--season-text-muted)', padding: 16 }}>
            Dữ liệu đối đầu (Hiệu Quả Với / Bất Lợi Trước) khả dụng cho các đội hình MetaTFT.
          </div>
        )
      )}
    </div>
  );
};
