import React, { useEffect, useMemo, useState } from 'react';
import { ShieldCheck, Search, ScanSearch } from 'lucide-react';
import { api } from '../api';
import type { UnifiedAugment } from '../types';
import { SourceBadge, TierBadge } from '../components/Badges';
import { TRANSLATIONS, type Lang } from '../i18n';

interface AugmentsViewProps {
  augments: UnifiedAugment[];
  lang: Lang;
}

export const AugmentsView: React.FC<AugmentsViewProps> = ({ augments, lang }) => {
  const t = TRANSLATIONS[lang].augments;
  const [query, setQuery] = useState('');
  const [rank, setRank] = useState('ALL');
  const [tierType, setTierType] = useState('ALL');
  const [autoScan, setAutoScan] = useState(false);

  useEffect(() => {
    api.getAutoAugmentScan().then((r) => setAutoScan(Boolean(r?.enabled))).catch(() => {});
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return augments.filter((a) => {
      if (rank !== 'ALL' && a.rank !== rank) return false;
      if (tierType !== 'ALL' && a.augmentTier !== tierType) return false;
      if (q) {
        const hay = `${a.name} ${a.enName || ''} ${(a.aliases || []).join(' ')} ${a.desc || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [augments, query, rank, tierType]);

  const formatAugTierLabel = (tp: string) => {
    if (tp === 'ALL') return lang === 'vi' ? 'Tất cả bậc nâng cấp' : 'All Rarity';
    if (lang === 'vi') {
      if (tp === 'silver') return 'Bạc';
      if (tp === 'gold') return 'Vàng';
      if (tp === 'prismatic') return 'Kim Cương';
      return 'Chung / Khác';
    }
    return tp.toUpperCase();
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, height: '100%' }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          flexWrap: 'wrap',
          padding: '10px 14px',
          borderRadius: 10,
          background: 'rgba(34, 197, 94, 0.1)',
          border: '1px solid rgba(34, 197, 94, 0.35)',
          color: '#86efac',
          fontSize: 12,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <ShieldCheck size={16} />
          <span>{t.notice}</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11.5, color: '#e6edf3', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={autoScan}
              onChange={(e) => {
                const v = e.target.checked;
                setAutoScan(v);
                api.setAutoAugmentScan(v).catch(() => {});
              }}
            />
            Tự quét lõi trong trận
          </label>
          <button
            onClick={() => api.scanAugments()}
            className="btn-teal"
            style={{ padding: '5px 10px', fontSize: 11.5 }}
          >
            <ScanSearch size={13} /> Quét Lõi ngay (Alt+A)
          </button>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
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
          value={rank}
          onChange={(e) => setRank(e.target.value)}
          style={{ padding: '7px 10px', borderRadius: 8, background: '#131822', border: '1px solid rgba(200,170,110,0.2)', color: '#e6edf3', fontSize: 12 }}
        >
          {['ALL', 'S', 'A', 'B', 'C', 'D'].map((r) => (
            <option key={r} value={r}>
              {r === 'ALL' ? t.allRanks : `Tier ${r}`}
            </option>
          ))}
        </select>

        <select
          value={tierType}
          onChange={(e) => setTierType(e.target.value)}
          style={{ padding: '7px 10px', borderRadius: 8, background: '#131822', border: '1px solid rgba(200,170,110,0.2)', color: '#e6edf3', fontSize: 12 }}
        >
          {['ALL', 'silver', 'gold', 'prismatic', 'all'].map((tp) => (
            <option key={tp} value={tp}>
              {formatAugTierLabel(tp)}
            </option>
          ))}
        </select>
      </div>

      <div style={{ flex: 1, overflowY: 'auto', display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 8, alignContent: 'start' }}>
        {filtered.slice(0, 180).map((aug, i) => (
          <div
            key={`${aug.source}-${aug.id}-${i}`}
            style={{
              background: '#131822',
              borderRadius: 9,
              padding: 10,
              border: '1px solid rgba(255,255,255,0.08)',
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
                <TierBadge tier={aug.rank} />
                {aug.imageUrl ? <img src={aug.imageUrl} alt={aug.name} style={{ width: 24, height: 24, borderRadius: 5, flexShrink: 0 }} /> : null}
                <span title={aug.name} style={{ fontSize: 12.5, fontWeight: 700, color: '#f0e6d2', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {aug.name}
                </span>
              </div>
              <SourceBadge source={aug.source} />
            </div>
            {aug.desc && (
              <div style={{ fontSize: 11, color: '#94a3b8', lineHeight: 1.4 }}>
                {aug.desc}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};
