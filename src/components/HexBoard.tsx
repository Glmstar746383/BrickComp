import React from 'react';
import type { BoardUnit } from '../types';
import { useAltBuildHover } from './AltBuildTooltip';

interface HexBoardProps {
  board: BoardUnit[];
  compact?: boolean;
}

const COST_COLORS: Record<number, string> = {
  1: '#64748b',
  2: '#22c55e',
  3: '#3b82f6',
  4: '#a855f7',
  5: '#f59e0b',
};

export const HexBoard: React.FC<HexBoardProps> = ({ board, compact = false }) => {
  const { requireAlt, onChampEnter, onChampMove, onChampLeave } = useAltBuildHover();
  const cellMap = new Map<string, BoardUnit>();
  for (const unit of board || []) {
    const r = Math.max(0, Math.min(3, Number(unit.row || 0)));
    const c = Math.max(0, Math.min(6, Number(unit.col || 0)));
    cellMap.set(`${r}-${c}`, unit);
  }

  const hexW = compact ? 44 : 64;
  const hexH = compact ? 50 : 72;
  const gap = compact ? 4 : 6;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: compact ? 2 : 4, userSelect: 'none' }}>
      {[0, 1, 2, 3].map((row) => {
        const offsetLeft = row % 2 === 1 ? (hexW + gap) / 2 : 0;
        return (
          <div
            key={row}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap,
              marginLeft: offsetLeft,
              marginTop: row > 0 ? -(hexH * 0.22) : 0,
            }}
          >
            {[0, 1, 2, 3, 4, 5, 6].map((col) => {
              const unit = cellMap.get(`${row}-${col}`);
              const borderColor = unit ? COST_COLORS[unit.cost] || '#c8aa6e' : 'rgba(148,163,184,0.16)';

              return (
                <div
                  key={col}
                  onMouseEnter={(e) => unit && onChampEnter(unit.name, unit.imageUrl, e)}
                  onMouseMove={(e) => unit && onChampMove(e)}
                  onMouseLeave={() => unit && onChampLeave()}
                  title={
                    unit
                      ? requireAlt
                        ? `${unit.name} (${unit.starLevel}★) — Giữ Alt để xem Top trang bị${unit.items.length ? ' • ' + unit.items.map((i) => i.name).join(', ') : ''}`
                        : undefined
                      : `Row ${row + 1}, Col ${col + 1}`
                  }
                  style={{
                    position: 'relative',
                    width: hexW,
                    height: hexH,
                    flexShrink: 0,
                    filter: unit ? `drop-shadow(0 0 6px ${borderColor}44)` : 'none',
                  }}
                >
                  <div
                    className="hex-cell"
                    style={{
                      width: '100%',
                      height: '100%',
                      background: borderColor,
                      padding: 2,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <div
                      className="hex-cell"
                      style={{
                        width: '100%',
                        height: '100%',
                        background: unit ? '#141c28' : 'rgba(15, 23, 42, 0.58)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        position: 'relative',
                        overflow: 'hidden',
                      }}
                    >
                      {unit && unit.imageUrl ? (
                        <img
                          src={unit.imageUrl}
                          alt={unit.name}
                          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                          onError={(e) => {
                            (e.currentTarget as HTMLImageElement).style.display = 'none';
                          }}
                        />
                      ) : unit ? (
                        <span
                          style={{
                            fontSize: compact ? 9 : 11,
                            fontWeight: 700,
                            color: '#f0e6d2',
                            textAlign: 'center',
                            padding: 2,
                            lineHeight: 1.05,
                          }}
                        >
                          {unit.name.slice(0, 6)}
                        </span>
                      ) : null}
                    </div>
                  </div>

                  {unit && unit.starLevel >= 3 && (
                    <div
                      style={{
                        position: 'absolute',
                        top: -3,
                        left: '50%',
                        transform: 'translateX(-50%)',
                        background: 'linear-gradient(90deg, #f59e0b, #fbbf24)',
                        color: '#0b0e14',
                        fontSize: compact ? 8 : 9,
                        fontWeight: 800,
                        padding: '0 5px',
                        borderRadius: 4,
                        lineHeight: 1.25,
                      }}
                    >
                      ★★★
                    </div>
                  )}

                  {unit && unit.items.length > 0 && (
                    <div
                      style={{
                        position: 'absolute',
                        bottom: -3,
                        left: '50%',
                        transform: 'translateX(-50%)',
                        display: 'flex',
                        gap: 1,
                        background: '#0b0e14',
                        padding: '1px 2px',
                        borderRadius: 4,
                        border: '1px solid rgba(200,170,110,0.45)',
                      }}
                    >
                      {unit.items.slice(0, 3).map((it, idx) =>
                        it.imageUrl ? (
                          <img
                            key={idx}
                            src={it.imageUrl}
                            alt={it.name}
                            title={it.name}
                            style={{ width: compact ? 10 : 14, height: compact ? 10 : 14, borderRadius: 2 }}
                          />
                        ) : (
                          <span
                            key={idx}
                            title={it.name}
                            style={{
                              width: compact ? 8 : 10,
                              height: compact ? 8 : 10,
                              borderRadius: 2,
                              background: '#c8aa6e',
                              display: 'inline-block',
                            }}
                          />
                        )
                      )}
                    </div>
                  )}

                  {unit && !compact && (
                    <div
                      style={{
                        position: 'absolute',
                        bottom: unit.items.length > 0 ? 12 : 4,
                        left: 0,
                        right: 0,
                        textAlign: 'center',
                        fontSize: 9,
                        fontWeight: 700,
                        color: '#fff',
                        textShadow: '0 1px 3px #000, 0 0 4px #000',
                        pointerEvents: 'none',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {unit.name}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        );
      })}
    </div>
  );
};
