import React, { useMemo } from 'react';
import type { BoardUnit, ChampionInfo, TraitInfo } from '../types';
import { useAltBuildHover } from './AltBuildTooltip';

export type TraitTierStyle = 'chromatic' | 'gold' | 'silver' | 'bronze' | 'unique' | 'inactive';

export interface ResolvedTraitBadge {
  name: string;
  count: number;
  imageUrl: string;
  tierStyle: TraitTierStyle;
  traitInfo: TraitInfo | null;
}

function stripDiacritics(s: string): string {
  return String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd');
}

function normTraitKey(s: string): string {
  return stripDiacritics(s)
    .toLowerCase()
    .replace(/^(da_|tft\d+_|tft_trait_|tft_)/i, '')
    .replace(/(19|18|17)$/, '')
    .replace(/[^a-z0-9]/g, '');
}

function normChampKey(s: string): string {
  return stripDiacritics(s)
    .toLowerCase()
    .replace(/^(da_|tft\d+_|tft_)/i, '')
    .replace(/[^a-z0-9]/g, '');
}

const STYLE_WEIGHT: Record<TraitTierStyle, number> = {
  chromatic: 6,
  gold: 5,
  silver: 4,
  bronze: 3,
  unique: 2,
  inactive: 0,
};

const TIER_VISUAL: Record<
  TraitTierStyle,
  { bg: string; border: string; text: string; iconFilter: string }
> = {
  chromatic: {
    bg: 'linear-gradient(135deg, rgba(168, 85, 247, 0.28), rgba(56, 189, 248, 0.28))',
    border: 'rgba(192, 132, 252, 0.72)',
    text: '#f5d0fe',
    iconFilter: 'brightness(1.1) saturate(1.2)',
  },
  gold: {
    bg: 'rgba(202, 138, 4, 0.22)',
    border: 'rgba(234, 179, 8, 0.68)',
    text: '#fde047',
    iconFilter: 'sepia(1) saturate(3) hue-rotate(8deg) brightness(1.08)',
  },
  silver: {
    bg: 'rgba(148, 163, 184, 0.2)',
    border: 'rgba(148, 163, 184, 0.58)',
    text: '#e2e8f0',
    iconFilter: 'brightness(0.95)',
  },
  bronze: {
    bg: 'rgba(154, 75, 29, 0.28)',
    border: 'rgba(180, 95, 45, 0.62)',
    text: '#d6a481',
    iconFilter: 'sepia(1) saturate(2.2) hue-rotate(340deg) brightness(0.9)',
  },
  unique: {
    bg: 'rgba(217, 119, 6, 0.24)',
    border: 'rgba(245, 158, 11, 0.65)',
    text: '#fbbf24',
    iconFilter: 'sepia(1) saturate(3.2) hue-rotate(4deg) brightness(1.05)',
  },
  inactive: {
    bg: 'rgba(30, 41, 59, 0.62)',
    border: 'rgba(100, 116, 139, 0.35)',
    text: '#94a3b8',
    iconFilter: 'brightness(0.65)',
  },
};

export function resolveTraitBadgeData(
  traitStrings: string[] | undefined,
  board: BoardUnit[] | undefined,
  traitsCatalog: TraitInfo[] | undefined,
  championsCatalog: ChampionInfo[] | undefined
): ResolvedTraitBadge[] {
  const traitMap = new Map<string, TraitInfo>();
  for (const tr of traitsCatalog || []) {
    if (tr.name) traitMap.set(normTraitKey(tr.name), tr);
    if (tr.key) traitMap.set(normTraitKey(tr.key), tr);
    if (tr.id) traitMap.set(normTraitKey(tr.id), tr);
  }

  const champTraitMap = new Map<string, string[]>();
  for (const ch of championsCatalog || []) {
    if (ch.name) champTraitMap.set(normChampKey(ch.name), ch.traits || []);
    if (ch.key) champTraitMap.set(normChampKey(ch.key), ch.traits || []);
    if (ch.id) champTraitMap.set(normChampKey(ch.id), ch.traits || []);
  }

  const boardCounts = new Map<string, number>();
  const seenChamps = new Set<string>();
  for (const u of board || []) {
    const ck = normChampKey(u.name || u.championId);
    if (!ck || seenChamps.has(ck)) continue;
    seenChamps.add(ck);
    for (const trName of champTraitMap.get(ck) || []) {
      const tk = normTraitKey(trName);
      boardCounts.set(tk, (boardCounts.get(tk) || 0) + 1);
    }
  }

  const resolved = new Map<string, ResolvedTraitBadge>();
  const addEntry = (rawName: string, rawCount: number) => {
    const tk = normTraitKey(rawName);
    const info = traitMap.get(tk) || null;
    const displayName = info?.name || rawName.trim();
    const key = normTraitKey(displayName);
    if (!displayName || resolved.has(key)) return;

    const bCount = boardCounts.get(key) || 0;
    const count = Math.max(rawCount, bCount);

    let tierStyle: TraitTierStyle = 'inactive';
    if (info) {
      if (info.isUnique && count >= 1) {
        tierStyle = 'unique';
      } else {
        for (const lv of info.levels || []) {
          if (lv.count <= count) {
            const st = String(lv.style || '').toLowerCase();
            if (st === 'chromatic' || st === 'gold' || st === 'silver' || st === 'bronze' || st === 'unique') {
              tierStyle = st;
            } else {
              tierStyle = 'bronze';
            }
          }
        }
      }
    } else if (count >= 1) {
      tierStyle = count >= 4 ? 'gold' : count >= 2 ? 'bronze' : 'inactive';
    }

    resolved.set(key, {
      name: displayName,
      count,
      imageUrl: info?.imageUrl || '',
      tierStyle,
      traitInfo: info,
    });
  };

  if (traitStrings && traitStrings.length > 0) {
    for (const raw of traitStrings) {
      const m = String(raw || '').trim().match(/^(.*?)\s+(\d+)$/);
      if (m) {
        addEntry(m[1], Number(m[2]));
      } else if (raw) {
        addEntry(raw, 1);
      }
    }
  } else {
    for (const [tk, cnt] of boardCounts.entries()) {
      const info = traitMap.get(tk);
      if (!info) continue;
      const minReq = info.isUnique ? 1 : info.levels?.[0]?.count || 2;
      if (cnt >= minReq) {
        addEntry(info.name, cnt);
      }
    }
  }

  return [...resolved.values()].sort(
    (a, b) => STYLE_WEIGHT[b.tierStyle] - STYLE_WEIGHT[a.tierStyle] || b.count - a.count
  );
}

interface TraitBadgesProps {
  traits?: string[];
  board?: BoardUnit[];
  traitsCatalog?: TraitInfo[];
  championsCatalog?: ChampionInfo[];
  compact?: boolean;
  maxCount?: number;
}

export const TraitBadges: React.FC<TraitBadgesProps> = ({
  traits,
  board,
  traitsCatalog,
  championsCatalog,
  compact = false,
  maxCount = 10,
}) => {
  const { requireAlt, onTraitEnter, onTraitMove, onTraitLeave } = useAltBuildHover();

  const badges = useMemo(
    () => resolveTraitBadgeData(traits, board, traitsCatalog, championsCatalog).slice(0, maxCount),
    [traits, board, traitsCatalog, championsCatalog, maxCount]
  );

  if (badges.length === 0) return null;

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: compact ? 4 : 5, flexWrap: 'wrap' }}>
      {badges.map((b, idx) => {
        const vis = TIER_VISUAL[b.tierStyle];
        return (
          <div
            key={`${b.name}-${idx}`}
            data-testid="trait-badge"
            onMouseEnter={(e) => onTraitEnter(b.name, b.count, e)}
            onMouseMove={onTraitMove}
            onMouseLeave={onTraitLeave}
            title={requireAlt ? `${b.count} ${b.name} — Giữ Alt để xem thông tin Tộc/Hệ` : undefined}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: compact ? 3 : 4,
              padding: compact ? '2px 5px' : '2px 6px',
              borderRadius: 5,
              background: vis.bg,
              border: `1px solid ${vis.border}`,
              color: vis.text,
              fontSize: compact ? 10.5 : 11.5,
              fontWeight: 700,
              lineHeight: 1.15,
              cursor: 'help',
              userSelect: 'none',
            }}
          >
            {b.imageUrl ? (
              <img
                src={b.imageUrl}
                alt={b.name}
                style={{
                  width: compact ? 13 : 15,
                  height: compact ? 13 : 15,
                  objectFit: 'contain',
                  filter: vis.iconFilter,
                  flexShrink: 0,
                }}
              />
            ) : (
              <span style={{ fontSize: compact ? 9.5 : 10.5, fontWeight: 700 }}>{b.name}</span>
            )}
            <span>{b.count}</span>
          </div>
        );
      })}
    </div>
  );
};
