import React from 'react';

const TIER_CSS_VARS: Record<string, { bg: string; fg: string; border: string; glow?: string }> = {
  S: {
    bg: 'var(--season-tier-s-bg)',
    fg: 'var(--season-tier-s-fg)',
    border: 'var(--season-tier-s-border)',
    glow: 'var(--season-glow-s)',
  },
  A: {
    bg: 'var(--season-tier-a-bg)',
    fg: 'var(--season-tier-a-fg)',
    border: 'var(--season-tier-a-border)',
  },
  B: {
    bg: 'var(--season-tier-b-bg)',
    fg: 'var(--season-tier-b-fg)',
    border: 'var(--season-tier-b-border)',
  },
  C: {
    bg: 'var(--season-tier-c-bg)',
    fg: 'var(--season-tier-c-fg)',
    border: 'var(--season-tier-c-border)',
  },
  D: {
    bg: 'var(--season-tier-d-bg)',
    fg: 'var(--season-tier-d-fg)',
    border: 'var(--season-tier-d-border)',
  },
};

export const TierBadge: React.FC<{ tier: string }> = ({ tier }) => {
  const t = String(tier || 'B').toUpperCase().slice(0, 2);
  const st = TIER_CSS_VARS[t[0]] || TIER_CSS_VARS.B;
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        minWidth: 26,
        height: 24,
        padding: '0 6px',
        borderRadius: 6,
        fontSize: 12,
        fontWeight: 900,
        background: st.bg,
        color: st.fg,
        border: `1px solid ${st.border}`,
        boxShadow: st.glow,
      }}
    >
      {t}
    </span>
  );
};

const SOURCE_COLORS: Record<string, string> = {
  CoachingTFT: '#0ac8b9',
  MetaTFT: '#c8aa6e',
  'OP.GG': '#38bdf8',
  TFTactics: '#f97316',
  LoLChess: '#60a5fa',
};

export const SourceBadge: React.FC<{ source: string }> = ({ source }) => {
  const color = SOURCE_COLORS[source] || '#94a3b8';
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        padding: '2px 7px',
        borderRadius: 4,
        fontSize: 11,
        fontWeight: 700,
        color,
        background: `${color}1a`,
        border: `1px solid ${color}44`,
      }}
    >
      {source}
    </span>
  );
};
