import React, { useEffect, useState } from 'react';
import { api } from '../api';
import type { AugmentScanSlot } from '../types';

const TIER_COLORS: Record<string, { bg: string; fg: string; border: string }> = {
  S: { bg: '#f59e0b', fg: '#0b0e14', border: '#fbbf24' },
  A: { bg: '#10b981', fg: '#0b0e14', border: '#34d399' },
  B: { bg: '#3b82f6', fg: '#ffffff', border: '#60a5fa' },
  C: { bg: '#64748b', fg: '#ffffff', border: '#94a3b8' },
  D: { bg: '#475569', fg: '#e2e8f0', border: '#64748b' },
};

export const AugmentOverlayApp: React.FC = () => {
  const [slots, setSlots] = useState<AugmentScanSlot[]>([]);

  useEffect(() => {
    document.documentElement.classList.add('overlay-html');
    document.body.classList.add('overlay-body');
    api.getAugmentResults().then(setSlots).catch(() => {});
    const unsub = api.onAugmentResults(setSlots);
    return () => {
      document.documentElement.classList.remove('overlay-html');
      document.body.classList.remove('overlay-body');
      unsub();
    };
  }, []);

  const anyMatched = slots.some((s) => Boolean(s?.rank));

  return (
    <div
      data-testid="augment-overlay-root"
      style={{
        height: '100%',
        display: 'grid',
        gridTemplateColumns: '1fr 1fr 1fr',
        gap: 24,
        alignItems: 'center',
        padding: '4px 10px',
        background: 'transparent',
        pointerEvents: 'none',
      }}
    >
      {[0, 1, 2].map((idx) => {
        const s = slots.find((x) => x.slot === idx);
        const rank = s?.rank ? s.rank[0].toUpperCase() : null;
        const style = rank ? TIER_COLORS[rank] || TIER_COLORS.B : null;

        return (
          <div key={idx} style={{ display: 'flex', justifyContent: 'center' }}>
            {s && rank && style ? (
              <div
                style={{
                  display: 'inline-flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 3,
                  background: 'rgba(11, 14, 20, 0.92)',
                  border: `1px solid ${style.border}`,
                  borderRadius: 10,
                  padding: '6px 14px',
                  boxShadow: '0 8px 24px rgba(0,0,0,0.65)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      width: 22,
                      height: 22,
                      borderRadius: 5,
                      background: style.bg,
                      color: style.fg,
                      fontWeight: 900,
                      fontSize: 13,
                    }}
                  >
                    {rank}
                  </span>
                  <span style={{ fontSize: 14, fontWeight: 800, color: '#f0e6d2' }}>Tier</span>
                </div>
                <span style={{ fontSize: 10.5, color: '#cbd5e1', maxWidth: 210, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {s.matchedName}
                </span>
              </div>
            ) : !anyMatched && idx === 1 ? (
              <div
                style={{
                  background: 'rgba(11, 14, 20, 0.85)',
                  border: '1px solid rgba(200, 170, 110, 0.35)',
                  borderRadius: 8,
                  padding: '5px 12px',
                  fontSize: 11,
                  color: '#cbd5e1',
                }}
              >
                Chưa thấy 3 thẻ Lõi — Nhấn Alt+A khi mở vòng chọn Lõi
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
};
