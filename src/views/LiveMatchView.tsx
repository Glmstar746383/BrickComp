import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Award,
  Coins,
  Flame,
  LogIn,
  LogOut,
  PlusCircle,
  RefreshCw,
  Search,
  Skull,
  Sparkles,
  Ticket,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { api } from '../api';
import type {
  AnalyzedMatch,
  ChampionInfo,
  JournalEntry,
  LiveGameState,
  MetaTftProfileData,
  SavedRiotAccount,
  TraitInfo,
} from '../types';
import type { Lang } from '../i18n';
import { parseRiotIdInput } from '../utils/riotAccount';
import { analyzePlayerProfile, formatTierShort } from '../utils/playerAnalytics';
import { BackstageReportCard } from '../components/BackstageReportCard';
import { useAltBuildHover } from '../components/AltBuildTooltip';
import viDict from '../data/titles/vi.json';
import enDict from '../data/titles/en.json';

interface LiveMatchViewProps {
  lang: Lang;
  champions?: ChampionInfo[];
  traits?: TraitInfo[];
  itemsCatalog?: Record<string, { name: string; icon: string; composition: string[] }>;
  account: SavedRiotAccount | null;
  profile: MetaTftProfileData | null;
  loadingProfile: boolean;
  profileErr: string;
  onLoginAccount: (acc: SavedRiotAccount) => Promise<void>;
  onRefreshProfile: () => Promise<void>;
  onLogoutAccount: () => void;
}

const REGIONS = ['VN2', 'KR', 'NA1', 'EUW1', 'EUN1', 'JP1', 'OC1', 'SG2', 'TW2'];

const COST_BORDER: Record<number, string> = {
  1: '#64748b',
  2: '#22c55e',
  3: '#3b82f6',
  4: '#a855f7',
  5: '#f59e0b',
  7: '#f43f5e',
};

function placeColors(p: number): { bg: string; text: string; border: string } {
  if (p === 1) return { bg: 'rgba(255, 214, 10, 0.24)', text: '#ffd60a', border: '#ffd60a' };
  if (p <= 3) return { bg: 'rgba(180, 120, 60, 0.25)', text: '#fbbf24', border: '#d97706' };
  if (p === 4) return { bg: 'rgba(148, 163, 184, 0.22)', text: '#e2e8f0', border: '#64748b' };
  return { bg: 'rgba(30, 41, 59, 0.72)', text: '#94a3b8', border: '#334155' };
}

function normSearch(s: string): string {
  return String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase();
}

export const LiveMatchView: React.FC<LiveMatchViewProps> = ({
  lang,
  champions = [],
  traits = [],
  itemsCatalog = {},
  account,
  profile,
  loadingProfile,
  profileErr,
  onLoginAccount,
  onRefreshProfile,
  onLogoutAccount,
}) => {
  const { onChampEnter, onChampMove, onChampLeave, onTraitEnter, onTraitMove, onTraitLeave } = useAltBuildHover();

  const [regionInput, setRegionInput] = useState(account?.region || 'VN2');
  const [riotIdInput, setRiotIdInput] = useState(
    account ? `${account.gameName}#${account.tagLine}` : ''
  );
  const [inputErr, setInputErr] = useState('');

  const [queueFilter, setQueueFilter] = useState<'all' | '1090' | '1100' | '1160'>('all');
  const [subTab, setSubTab] = useState<'overview' | 'report' | 'liveJournal'>('overview');
  const [matchSearch, setMatchSearch] = useState('');
  const [selectedMatchId, setSelectedMatchId] = useState<string>('');

  const [live, setLive] = useState<LiveGameState | null>(null);
  const [journal, setJournal] = useState<JournalEntry[]>([]);
  const [placement, setPlacement] = useState(1);
  const [compName, setCompName] = useState('');
  const [lpDelta, setLpDelta] = useState(35);
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (account) {
      setRegionInput(account.region);
      setRiotIdInput(`${account.gameName}#${account.tagLine}`);
    }
  }, [account?.region, account?.gameName, account?.tagLine]);

  useEffect(() => {
    const poll = () => api.getLiveGame().then(setLive).catch(() => {});
    poll();
    const timer = setInterval(poll, 5000);
    api.getJournal().then(setJournal).catch(() => {});
    return () => clearInterval(timer);
  }, []);

  const summary = useMemo(() => {
    if (!profile) return null;
    return analyzePlayerProfile(profile, {
      region: account?.region || regionInput,
      queueFilter,
      lang,
      champions,
      traits,
      itemsCatalog,
    });
  }, [profile, account?.region, regionInput, queueFilter, lang, champions, traits, itemsCatalog]);

  const filteredMatches = useMemo(() => {
    if (!summary) return [];
    const q = normSearch(matchSearch.trim());
    if (!q) return summary.matches;
    return summary.matches.filter((m) => {
      const hay = normSearch(
        [
          ...m.units.map((u) => `${u.name} ${u.items.map((i) => i.name).join(' ')}`),
          ...m.traits.map((t) => t.name),
          ...m.matchTitles.map((t) => t.name),
        ].join(' ')
      );
      return hay.includes(q);
    });
  }, [summary, matchSearch]);

  const focusMatch: AnalyzedMatch | null = useMemo(() => {
    if (!summary || !selectedMatchId) return null;
    return summary.matches.find((m) => m.id === selectedMatchId) || null;
  }, [summary, selectedMatchId]);

  const journalStats = useMemo(() => {
    if (journal.length === 0) return { avg: '-', top4: '-', wins: 0 };
    const avg = (journal.reduce((s, e) => s + e.placement, 0) / journal.length).toFixed(2);
    const top4Count = journal.filter((e) => e.placement <= 4).length;
    const top4 = `${Math.round((top4Count / journal.length) * 100)}%`;
    const wins = journal.filter((e) => e.placement === 1).length;
    return { avg, top4, wins };
  }, [journal]);

  const handleSubmitLogin = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setInputErr('');
    const parsed = parseRiotIdInput(riotIdInput);
    if (!parsed) {
      setInputErr(
        lang === 'vi'
          ? 'Nhập đúng định dạng Riot ID có dấu # (ví dụ: You See You See#1601)'
          : 'Enter full Riot ID with # (e.g. You See You See#1601)'
      );
      return;
    }
    await onLoginAccount({
      region: regionInput,
      gameName: parsed.gameName,
      tagLine: parsed.tagLine,
    });
    setSubTab('overview');
  };

  const handleUseClientRiotId = async () => {
    if (!live?.clientRiotId) return;
    const parsed = parseRiotIdInput(live.clientRiotId);
    if (!parsed) return;
    setRiotIdInput(live.clientRiotId);
    await onLoginAccount({
      region: regionInput,
      gameName: parsed.gameName,
      tagLine: parsed.tagLine,
    });
    setSubTab('overview');
  };

  const handleAddJournal = async (e: React.FormEvent) => {
    e.preventDefault();
    const updated = await api.addJournal({
      placement,
      compName: compName || 'Flex Comp',
      patch: 'Live',
      lpDelta,
      notes,
    });
    setJournal(updated);
    setCompName('');
    setNotes('');
  };

  const renderLpChart = () => {
    if (!summary || summary.lpHistory.length === 0) {
      return (
        <div style={{ height: 150, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#64748b', fontSize: 12 }}>
          {lang === 'vi' ? 'Chưa có đủ dữ liệu lịch sử LP Xếp Hạng.' : 'Not enough Ranked LP history yet.'}
        </div>
      );
    }
    const pts = summary.lpHistory;
    const W = 620;
    const H = 165;
    const padL = 46;
    const padR = 18;
    const padT = 16;
    const padB = 26;
    const innerW = W - padL - padR;
    const innerH = H - padT - padB;
    const vals = pts.map((p) => p.ratingNumeric);
    const minV = Math.floor((Math.min(...vals) - 40) / 100) * 100;
    const maxV = Math.max(minV + 200, Math.ceil((Math.max(...vals) + 40) / 100) * 100);
    const span = Math.max(100, maxV - minV);

    const toX = (i: number) => (pts.length === 1 ? padL + innerW / 2 : padL + (i / (pts.length - 1)) * innerW);
    const toY = (v: number) => padT + innerH - ((v - minV) / span) * innerH;
    const lineD = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${toX(i).toFixed(1)} ${toY(p.ratingNumeric).toFixed(1)}`).join(' ');
    const areaD = `${lineD} L ${toX(pts.length - 1).toFixed(1)} ${padT + innerH} L ${toX(0).toFixed(1)} ${padT + innerH} Z`;

    const tiers = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(minV + span * f));
    const lpToLabel = (lp: number) => {
      const names = ['FE', 'B', 'S', 'G', 'P', 'E', 'D', 'M', 'GM', 'C'];
      const divs = ['IV', 'III', 'II', 'I'];
      const divIdx = Math.max(0, Math.floor(lp / 100));
      const tier = names[Math.min(names.length - 1, Math.floor(divIdx / 4))];
      return divIdx >= 28 ? tier : `${tier} ${divs[divIdx % 4]}`;
    };

    return (
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 165, display: 'block' }}>
        <defs>
          <linearGradient id="brickLpGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#00F5D4" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#0D0B14" stopOpacity="0.02" />
          </linearGradient>
        </defs>
        {tiers.map((v, idx) => {
          const y = toY(v);
          return (
            <g key={idx}>
              <line x1={padL} y1={y} x2={W - padR} y2={y} stroke="rgba(255,255,255,0.08)" strokeDasharray="3 3" />
              <text x={padL - 8} y={y + 3} textAnchor="end" fontSize="9.5" fill="#d97706" fontWeight="700">
                {lpToLabel(v)}
              </text>
            </g>
          );
        })}
        <path d={areaD} fill="url(#brickLpGrad)" />
        <path d={lineD} fill="none" stroke="#93c5fd" strokeWidth="2.2" strokeLinejoin="round" />
        {pts.map((p, i) => (
          <circle key={i} cx={toX(i)} cy={toY(p.ratingNumeric)} r={3} fill="#FFD60A">
            <title>{`${p.label}: ${p.ratingText} (${p.ratingNumeric})`}</title>
          </circle>
        ))}
        {[0, Math.floor((pts.length - 1) / 2), pts.length - 1]
          .filter((v, i, arr) => v >= 0 && arr.indexOf(v) === i)
          .map((idx) => (
            <text key={idx} x={toX(idx)} y={H - 6} textAnchor="middle" fontSize="9.5" fill="#94a3b8">
              {pts[idx]?.label}
            </text>
          ))}
      </svg>
    );
  };

  const dict = lang === 'vi' ? viDict : enDict;
  const allCatalogTitles = Object.values(dict.brickTitles);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, height: '100%', overflowY: 'auto', paddingRight: 4 }}>
      {/* Top Riot Account Login / Search Bar */}
      <form
        onSubmit={handleSubmitLogin}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          flexWrap: 'wrap',
          background: 'var(--season-bg-card)',
          padding: '10px 12px',
          borderRadius: 10,
          border: '1px solid var(--season-border-card)',
        }}
      >
        <select
          value={regionInput}
          onChange={(e) => setRegionInput(e.target.value)}
          style={{
            padding: '7px 10px',
            borderRadius: 7,
            background: '#0D0B14',
            border: '1px solid rgba(255,255,255,0.14)',
            color: '#f0e6d2',
            fontSize: 12.5,
            fontWeight: 700,
          }}
        >
          {REGIONS.map((r) => (
            <option key={r} value={r}>
              {r === 'VN2' ? 'VN (VN2)' : r}
            </option>
          ))}
        </select>

        <div style={{ position: 'relative', flex: 1, minWidth: 220 }}>
          <Search size={14} color="#94a3b8" style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)' }} />
          <input
            value={riotIdInput}
            onChange={(e) => setRiotIdInput(e.target.value)}
            placeholder={
              lang === 'vi'
                ? 'Đăng nhập bằng Riot ID (vd: You See You See#1601)...'
                : 'Login / Search RiotID#Tag (e.g. You See You See#1601)...'
            }
            style={{
              width: '100%',
              boxSizing: 'border-box',
              padding: '7px 10px 7px 32px',
              borderRadius: 7,
              background: '#0D0B14',
              border: '1px solid rgba(255,255,255,0.14)',
              color: '#f8fafc',
              fontSize: 12.5,
            }}
          />
        </div>

        <button
          type="submit"
          disabled={loadingProfile}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            padding: '7px 14px',
            borderRadius: 7,
            border: 'none',
            background: 'linear-gradient(135deg, #FF2A85, #FFD60A)',
            color: '#0D0B14',
            fontSize: 12,
            fontWeight: 800,
            cursor: 'pointer',
          }}
        >
          <LogIn size={13} /> {loadingProfile ? (lang === 'vi' ? 'Đang tải...' : 'Loading...') : lang === 'vi' ? 'Đăng nhập Riot' : 'Login Riot ID'}
        </button>

        {live?.clientRiotId && live.clientRiotId !== `${account?.gameName}#${account?.tagLine}` && (
          <button
            type="button"
            onClick={handleUseClientRiotId}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '7px 11px',
              borderRadius: 7,
              border: '1px solid rgba(0, 245, 212, 0.45)',
              background: 'rgba(0, 245, 212, 0.14)',
              color: '#00F5D4',
              fontSize: 12,
              fontWeight: 700,
              cursor: 'pointer',
            }}
            title={lang === 'vi' ? 'Lấy trực tiếp Riot ID từ Client LMHT đang mở' : 'Use signed-in League Client Riot ID'}
          >
            <UserCheck size={13} /> {live.clientRiotId}
          </button>
        )}

        {account && (
          <>
            <button
              type="button"
              onClick={() => void onRefreshProfile()}
              disabled={loadingProfile}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                padding: '7px 11px',
                borderRadius: 7,
                border: '1px solid rgba(255,255,255,0.16)',
                background: '#1E1A31',
                color: '#e2e8f0',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              <RefreshCw size={13} /> {lang === 'vi' ? 'Làm mới' : 'Refresh'}
            </button>
            <button
              type="button"
              onClick={onLogoutAccount}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                padding: '7px 10px',
                borderRadius: 7,
                border: '1px solid rgba(239,68,68,0.4)',
                background: 'rgba(239,68,68,0.12)',
                color: '#fca5a5',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              <LogOut size={13} /> {lang === 'vi' ? 'Đăng xuất' : 'Logout'}
            </button>
          </>
        )}
      </form>

      {(inputErr || profileErr) && (
        <div style={{ padding: '8px 12px', borderRadius: 8, background: 'rgba(239,68,68,0.14)', border: '1px solid rgba(239,68,68,0.4)', color: '#fca5a5', fontSize: 12 }}>
          {inputErr || profileErr}
        </div>
      )}

      {/* Sub-tabs & Queue Filters */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <div style={{ display: 'flex', gap: 6 }}>
          {(
            [
              ['overview', lang === 'vi' ? 'Hồ Sơ & Lịch Sử' : 'Profile & History', <Activity size={13} />],
              ['report', lang === 'vi' ? 'Cuống Vé & Danh Hiệu (Share)' : 'Backstage Pass & Titles', <Ticket size={13} />],
              ['liveJournal', lang === 'vi' ? 'Live Client & Nhật Ký' : 'Live Client & Journal', <Coins size={13} />],
            ] as const
          ).map(([key, label, icon]) => (
            <button
              key={key}
              onClick={() => setSubTab(key)}
              className={`season-subtab ${subTab === key ? 'active' : ''}`}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, padding: '6px 12px' }}
            >
              {icon} {label}
            </button>
          ))}
        </div>

        {summary && subTab !== 'liveJournal' && (
          <div style={{ display: 'flex', gap: 4, background: 'var(--season-bg-card)', padding: 3, borderRadius: 8, border: '1px solid var(--season-border-card)' }}>
            {(
              [
                ['all', lang === 'vi' ? 'Tất Cả' : 'All Queues'],
                ['1090', lang === 'vi' ? 'Thường' : 'Normal'],
                ['1100', lang === 'vi' ? 'Xếp Hạng' : 'Ranked'],
                ['1160', lang === 'vi' ? 'Cặp Đôi' : 'Double Up'],
              ] as const
            ).map(([qk, qlbl]) => (
              <button
                key={qk}
                onClick={() => setQueueFilter(qk)}
                style={{
                  padding: '4px 10px',
                  borderRadius: 6,
                  border: 'none',
                  background: queueFilter === qk ? 'rgba(255, 214, 10, 0.18)' : 'transparent',
                  color: queueFilter === qk ? '#FFD60A' : '#94a3b8',
                  fontSize: 11.5,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                {qlbl}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Empty prompt if not logged in yet */}
      {!summary && subTab !== 'liveJournal' && (
        <div
          style={{
            background: 'var(--season-bg-card)',
            borderRadius: 12,
            padding: 28,
            border: '1px dashed rgba(255, 214, 10, 0.35)',
            textAlign: 'center',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 10,
          }}
        >
          <Sparkles size={26} color="#FFD60A" />
          <div style={{ fontSize: 15, fontWeight: 800, color: '#fff' }}>
            {lang === 'vi' ? 'Đăng nhập tài khoản Riot để xem Hồ Sơ & Danh Hiệu BrickComp' : 'Sign in with Riot ID to unlock Profile & BrickComp Titles'}
          </div>
          <div style={{ fontSize: 12.5, color: '#94a3b8', maxWidth: 520, lineHeight: 1.5 }}>
            {lang === 'vi'
              ? 'Nhập Riot ID dạng Tên#Tag ở thanh trên (ví dụ You See You See#1601) — dữ liệu rank, lịch sử LP, 20 trận gần nhất, Player Tags MetaTFT và Cuống Vé Danh Hiệu + Chỉ Số Độ Gạch sẽ tự động đồng bộ.'
              : 'Enter Name#Tag above to sync Ranked LP graph, last 20 games, MetaTFT player tags, Brick Meter & shareable PNG evaluation cards.'}
          </div>
        </div>
      )}

      {/* TAB 1: Profile Overview + Recent Games */}
      {summary && subTab === 'overview' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '270px minmax(0, 1fr)', gap: 14 }}>
            {/* Left Profile Column */}
            <div
              style={{
                background: 'var(--season-bg-card)',
                borderRadius: 12,
                padding: 14,
                border: '1px solid var(--season-border-card)',
                display: 'flex',
                flexDirection: 'column',
                gap: 12,
                alignItems: 'center',
              }}
            >
              <img
                src={`https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/default/v1/profile-icons/${summary.profileIconId}.jpg`}
                alt={summary.riotId}
                style={{ width: 68, height: 68, borderRadius: '50%', border: '2px solid #FFD60A', objectFit: 'cover' }}
                onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }}
              />
              <div style={{ textAlign: 'center' }}>
                <div style={{ fontSize: 16, fontWeight: 800, color: '#fff' }}>{summary.riotId}</div>
                <div style={{ fontSize: 12.5, fontWeight: 700, color: '#00F5D4', marginTop: 2 }}>{summary.rankText}</div>
                <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 2 }}>
                  Region: <strong>{summary.region}</strong>
                  {summary.peakRankText ? ` • Peak: ${formatTierShort(summary.peakRankText)}` : ''}
                </div>
              </div>

              {/* 3 Stat Boxes */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6, width: '100%' }}>
                <div style={{ background: '#0D0B14', borderRadius: 8, padding: '8px 6px', textAlign: 'center' }}>
                  <div style={{ fontSize: 15, fontWeight: 800, color: '#4ade80' }}>{summary.avgPlace.toFixed(2)}</div>
                  <div style={{ fontSize: 10, color: '#94a3b8' }}>Hạng TB</div>
                </div>
                <div style={{ background: '#0D0B14', borderRadius: 8, padding: '8px 6px', textAlign: 'center' }}>
                  <div style={{ fontSize: 15, fontWeight: 800, color: '#38bdf8' }}>{summary.top4Rate}%</div>
                  <div style={{ fontSize: 10, color: '#94a3b8' }}>Top 4</div>
                </div>
                <div style={{ background: '#0D0B14', borderRadius: 8, padding: '8px 6px', textAlign: 'center' }}>
                  <div style={{ fontSize: 15, fontWeight: 800, color: '#FFD60A' }}>{summary.winRate}%</div>
                  <div style={{ fontSize: 10, color: '#94a3b8' }}>Thắng</div>
                </div>
              </div>

              {/* Compact Brick Meter */}
              <div
                onClick={() => { setSelectedMatchId(''); setSubTab('report'); }}
                style={{
                  width: '100%',
                  background: '#0D0B14',
                  borderRadius: 9,
                  padding: '9px 10px',
                  border: '1px solid rgba(255,42,133,0.3)',
                  cursor: 'pointer',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11.5, fontWeight: 700, marginBottom: 4 }}>
                  <span style={{ color: '#e2e8f0', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <Flame size={13} color="#FF2A85" /> Độ Gạch
                  </span>
                  <span style={{ color: summary.brickScore >= 70 ? '#FF2A85' : '#FFD60A', fontWeight: 900 }}>
                    {summary.brickScore}%
                  </span>
                </div>
                <div style={{ height: 6, borderRadius: 99, background: '#1E1A31', overflow: 'hidden' }}>
                  <div
                    style={{
                      width: `${summary.brickScore}%`,
                      height: '100%',
                      background: 'linear-gradient(90deg, #00F5D4, #FFD60A, #FF2A85)',
                    }}
                  />
                </div>
                <div style={{ fontSize: 10.5, color: '#94a3b8', marginTop: 4 }}>{summary.brickTier.label} • Bấm để share</div>
              </div>

              {/* Player Tags + BrickComp Titles */}
              <div style={{ width: '100%' }}>
                <div style={{ fontSize: 11.5, fontWeight: 700, color: '#cbd5e1', textAlign: 'center', marginBottom: 6 }}>
                  {lang === 'vi' ? `Danh Hiệu & Player Tags (${summary.totalGames} trận)` : `Player Tags (${summary.totalGames} Games)`}
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, justifyContent: 'center' }}>
                  {summary.brickTitles.slice(0, 4).map((bt) => (
                    <span
                      key={bt.id}
                      title={`${bt.quote} (${bt.hint})`}
                      style={{
                        fontSize: 10.5,
                        fontWeight: 800,
                        padding: '3px 8px',
                        borderRadius: 99,
                        background: 'rgba(255, 42, 133, 0.16)',
                        border: '1px solid rgba(255, 214, 10, 0.5)',
                        color: '#FFD60A',
                      }}
                    >
                      {bt.name}{bt.count > 1 ? ` ×${bt.count}` : ''}
                    </span>
                  ))}
                  {summary.metaTags.map((tg) => (
                    <span
                      key={tg.id}
                      title={tg.desc}
                      style={{
                        fontSize: 10.5,
                        fontWeight: 700,
                        padding: '3px 8px',
                        borderRadius: 99,
                        background: tg.tone === 'red' ? 'rgba(239,68,68,0.14)' : 'rgba(0, 245, 212, 0.12)',
                        border: tg.tone === 'red' ? '1px solid rgba(239,68,68,0.45)' : '1px solid rgba(0, 245, 212, 0.4)',
                        color: tg.tone === 'red' ? '#fca5a5' : '#00F5D4',
                      }}
                    >
                      {tg.name}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            {/* Right Column: LP History + Last 20 Games + Playstyle */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ background: 'var(--season-bg-card)', borderRadius: 12, padding: 14, border: '1px solid var(--season-border-card)' }}>
                <div style={{ fontSize: 13.5, fontWeight: 700, color: '#fff', marginBottom: 6 }}>
                  {lang === 'vi' ? 'Biểu Đồ LP Xếp Hạng' : 'LP History Ranked'}
                </div>
                {renderLpChart()}
              </div>

              <div
                style={{
                  background: 'var(--season-bg-card)',
                  borderRadius: 12,
                  padding: 14,
                  border: '1px solid var(--season-border-card)',
                  display: 'grid',
                  gridTemplateColumns: 'minmax(240px, 1.3fr) minmax(180px, 0.9fr)',
                  gap: 16,
                }}
              >
                {/* Last 20 boxes + 1..8 histogram */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ fontSize: 12.5, fontWeight: 700, color: '#e2e8f0' }}>
                    {lang === 'vi' ? `${summary.totalGames} Trận Gần Nhất` : `Last ${summary.totalGames} Games`}
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                    {summary.last20Placements.map((p, idx) => {
                      const col = placeColors(p);
                      return (
                        <span
                          key={idx}
                          style={{
                            width: 24,
                            height: 24,
                            borderRadius: 5,
                            background: col.bg,
                            border: `1px solid ${col.border}`,
                            color: col.text,
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: 11.5,
                            fontWeight: 800,
                          }}
                        >
                          {p}
                        </span>
                      );
                    })}
                  </div>

                  {/* 1st-8th Histogram */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(8, 1fr)', gap: 6, alignItems: 'end', height: 92, paddingTop: 14 }}>
                    {summary.placementHist.map((cnt, idx) => {
                      const maxH = Math.max(1, ...summary.placementHist);
                      const barH = Math.round((cnt / maxH) * 58);
                      const col = placeColors(idx + 1);
                      return (
                        <div key={idx} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3 }}>
                          <span style={{ fontSize: 10, color: '#94a3b8' }}>{cnt || ''}</span>
                          <div
                            style={{
                              width: '100%',
                              maxWidth: 22,
                              height: Math.max(2, barH),
                              borderRadius: '4px 4px 0 0',
                              background: cnt > 0 ? col.border : 'rgba(255,255,255,0.06)',
                            }}
                          />
                          <span style={{ fontSize: 10, color: '#94a3b8' }}>{idx + 1}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Playstyle 3 Sliders */}
                <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 12 }}>
                  <div style={{ fontSize: 12.5, fontWeight: 700, color: '#e2e8f0', textAlign: 'center' }}>
                    {lang === 'vi' ? 'Phong Cách Chơi (Playstyle)' : 'Playstyle'}
                  </div>
                  {(
                    [
                      [lang === 'vi' ? 'Linh Hoạt' : 'Flexible', lang === 'vi' ? 'Đóng Đinh' : 'Forcer', summary.playstyle.flexVsForcer, '#FFD60A'],
                      [lang === 'vi' ? 'Đỡ Đòn' : 'Tank', lang === 'vi' ? 'Sát Thương' : 'Damage', summary.playstyle.tankVsDamage, '#fbbf24'],
                      ['AD', 'AP', summary.playstyle.adVsAp, '#38bdf8'],
                    ] as const
                  ).map(([leftLbl, rightLbl, val, dotColor], idx) => (
                    <div key={idx} style={{ display: 'grid', gridTemplateColumns: '74px 1fr 74px', alignItems: 'center', gap: 8 }}>
                      <span style={{ fontSize: 11, color: '#cbd5e1', textAlign: 'right' }}>{leftLbl}</span>
                      <div style={{ height: 4, borderRadius: 99, background: '#26213e', position: 'relative' }}>
                        <div
                          style={{
                            position: 'absolute',
                            top: '50%',
                            left: `${val}%`,
                            transform: 'translate(-50%, -50%)',
                            width: 10,
                            height: 10,
                            borderRadius: '50%',
                            background: dotColor,
                            boxShadow: `0 0 6px ${dotColor}`,
                          }}
                        />
                      </div>
                      <span style={{ fontSize: 11, color: '#cbd5e1' }}>{rightLbl}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Recent Games Detailed List */}
          <div style={{ background: 'var(--season-bg-card)', borderRadius: 12, padding: 14, border: '1px solid var(--season-border-card)', display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <div style={{ fontSize: 14, fontWeight: 800, color: '#fff' }}>
                {lang === 'vi' ? `Lịch Sử Trận Đấu (${filteredMatches.length})` : `Recent Games (${filteredMatches.length})`}
              </div>
              <input
                value={matchSearch}
                onChange={(e) => setMatchSearch(e.target.value)}
                placeholder={lang === 'vi' ? 'Tìm tướng, trang bị, tộc/hệ hoặc danh hiệu...' : 'Search units, items, traits...'}
                style={{
                  width: 260,
                  padding: '6px 10px',
                  borderRadius: 7,
                  background: '#0D0B14',
                  border: '1px solid rgba(255,255,255,0.12)',
                  color: '#f8fafc',
                  fontSize: 12,
                }}
              />
            </div>

            {filteredMatches.map((m) => {
              const pCol = placeColors(m.placement);
              return (
                <div
                  key={m.id}
                  style={{
                    background: '#110F1D',
                    borderRadius: 10,
                    padding: '10px 12px',
                    border: '1px solid rgba(255,255,255,0.08)',
                    borderLeft: `4px solid ${pCol.border}`,
                    display: 'grid',
                    gridTemplateColumns: '132px 115px minmax(0, 1fr) auto',
                    alignItems: 'center',
                    gap: 12,
                  }}
                >
                  {/* Col 1: Place, Queue, Time, Stage */}
                  <div>
                    <div style={{ fontSize: 20, fontWeight: 900, color: pCol.text, lineHeight: 1.1 }}>{m.placement}</div>
                    <div style={{ fontSize: 12, fontWeight: 700, color: '#f8fafc', marginTop: 2 }}>{m.queueLabel}</div>
                    <div style={{ fontSize: 10.5, color: '#94a3b8' }}>{m.relativeTime}</div>
                    <div style={{ fontSize: 10.5, color: '#cbd5e1' }}>
                      {m.durationLabel} • {m.stageLabel}
                    </div>
                  </div>

                  {/* Col 2: Level, Gold left, Eliminations, LP */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 11.5 }}>
                    <div style={{ color: '#e2e8f0', fontWeight: 700 }}>Cấp {m.level}</div>
                    <div style={{ color: '#FFD60A', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <Coins size={11} /> {m.goldLeft !== null ? `${m.goldLeft}g` : '—'}
                    </div>
                    <div style={{ color: '#94a3b8', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <Skull size={11} /> {m.playersEliminated} hạ gục
                    </div>
                    {m.lpDelta !== null && (
                      <div style={{ fontWeight: 800, color: m.lpDelta >= 0 ? '#4ade80' : '#f87171' }}>
                        {m.lpDelta >= 0 ? `+${m.lpDelta}` : m.lpDelta} LP
                      </div>
                    )}
                  </div>

                  {/* Col 3: Traits + Champions + Match Titles */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}>
                    {/* Traits */}
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                      {m.traits.slice(0, 8).map((tr, ti) => (
                        <span
                          key={ti}
                          onMouseEnter={(e) => onTraitEnter(tr.name, tr.count, e)}
                          onMouseMove={onTraitMove}
                          onMouseLeave={onTraitLeave}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                            padding: '2px 6px',
                            borderRadius: 5,
                            background: 'rgba(255,255,255,0.06)',
                            border: '1px solid rgba(255,255,255,0.1)',
                            fontSize: 10.5,
                            fontWeight: 700,
                            color: tr.style === 'gold' || tr.style === 'chromatic' ? '#FFD60A' : '#cbd5e1',
                          }}
                        >
                          {tr.imageUrl && <img src={tr.imageUrl} alt={tr.name} style={{ width: 13, height: 13 }} />}
                          {tr.count}
                        </span>
                      ))}
                    </div>

                    {/* Champions */}
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      {m.units.map((u, ui) => {
                        const bc = COST_BORDER[u.cost] || '#64748b';
                        return (
                          <div
                            key={ui}
                            onMouseEnter={(e) => onChampEnter(u.name, u.imageUrl, e)}
                            onMouseMove={onChampMove}
                            onMouseLeave={onChampLeave}
                            style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: 38 }}
                          >
                            <div style={{ fontSize: 9, lineHeight: '10px', height: 10, color: u.star >= 3 ? '#FFD60A' : '#94a3b8' }}>
                              {'★'.repeat(Math.min(3, u.star))}
                            </div>
                            <div
                              style={{
                                width: 36,
                                height: 36,
                                borderRadius: 6,
                                overflow: 'hidden',
                                border: `2px solid ${bc}`,
                                background: '#0D0B14',
                              }}
                            >
                              {u.imageUrl ? (
                                <img src={u.imageUrl} alt={u.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                              ) : (
                                <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 9, color: '#94a3b8' }}>
                                  {u.name.slice(0, 3)}
                                </div>
                              )}
                            </div>
                            <div style={{ display: 'flex', gap: 1, marginTop: 2, minHeight: 11 }}>
                              {u.items.slice(0, 3).map((it, ii) =>
                                it.imageUrl ? (
                                  <img key={ii} src={it.imageUrl} alt={it.name} title={it.name} style={{ width: 11, height: 11, borderRadius: 2 }} />
                                ) : null
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Match Brick Titles */}
                    {m.matchTitles.length > 0 && (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                        {m.matchTitles.map((bt) => (
                          <span
                            key={bt.id}
                            title={bt.quote}
                            style={{
                              fontSize: 10.5,
                              fontWeight: 700,
                              padding: '2px 7px',
                              borderRadius: 99,
                              background: 'rgba(255, 42, 133, 0.14)',
                              border: '1px solid rgba(255, 214, 10, 0.45)',
                              color: '#FFD60A',
                            }}
                          >
                            {bt.name}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Col 4: Brick Score + Open Receipt Share */}
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 6 }}>
                    <div
                      style={{
                        fontSize: 12,
                        fontWeight: 900,
                        color: m.brickScore >= 70 ? '#FF2A85' : m.brickScore >= 45 ? '#FFD60A' : '#00F5D4',
                      }}
                    >
                      {m.brickScore}% Gạch
                    </div>
                    <button
                      onClick={() => {
                        setSelectedMatchId(m.id);
                        setSubTab('report');
                      }}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                        padding: '5px 8px',
                        borderRadius: 6,
                        border: '1px solid rgba(255, 214, 10, 0.4)',
                        background: 'rgba(255, 214, 10, 0.1)',
                        color: '#FFD60A',
                        fontSize: 11,
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      <Ticket size={12} /> {lang === 'vi' ? 'Share Vé' : 'Share'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 2: VIP Backstage Report & Full 12 BrickComp Title Showcase */}
      {summary && subTab === 'report' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {focusMatch && (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: 'var(--season-bg-card)', padding: '8px 12px', borderRadius: 8, border: '1px solid rgba(255,214,10,0.3)' }}>
              <span style={{ fontSize: 12, color: '#FFD60A', fontWeight: 700 }}>
                {lang === 'vi'
                  ? `Đang xem Cuống Vé riêng của trận #${focusMatch.placement} (${focusMatch.queueLabel} • ${focusMatch.stageLabel})`
                  : `Viewing single match report #${focusMatch.placement}`}
              </span>
              <button
                onClick={() => setSelectedMatchId('')}
                style={{ padding: '4px 10px', borderRadius: 6, border: '1px solid rgba(255,255,255,0.2)', background: '#0D0B14', color: '#e2e8f0', fontSize: 11.5, cursor: 'pointer' }}
              >
                {lang === 'vi' ? 'Quay về Tổng Kết Toàn Bộ' : 'Back to Overall Summary'}
              </button>
            </div>
          )}

          <BackstageReportCard summary={summary} focusMatch={focusMatch} lang={lang} />

          {/* 12 Titles Catalog */}
          <div style={{ background: 'var(--season-bg-card)', borderRadius: 12, padding: 14, border: '1px solid var(--season-border-card)' }}>
            <div style={{ fontSize: 13.5, fontWeight: 800, color: '#fff', marginBottom: 10, display: 'flex', alignItems: 'center', gap: 6 }}>
              <Award size={15} color="#FFD60A" />
              {lang === 'vi' ? 'Bộ Sưu Tập 12 Danh Hiệu Độc Quyền BrickComp' : '12 Exclusive BrickComp Titles Collection'}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 8 }}>
              {allCatalogTitles.map((item) => {
                const earned = summary.brickTitles.find((e) => e.id === item.id);
                return (
                  <div
                    key={item.id}
                    style={{
                      padding: '9px 11px',
                      borderRadius: 8,
                      background: earned ? 'rgba(255, 214, 10, 0.1)' : '#110F1D',
                      border: earned ? '1px solid rgba(255, 214, 10, 0.45)' : '1px solid rgba(255,255,255,0.06)',
                      opacity: earned ? 1 : 0.65,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                      <strong style={{ fontSize: 12, color: earned ? '#FFD60A' : '#cbd5e1' }}>{item.name}</strong>
                      <span style={{ fontSize: 10, color: earned ? '#4ade80' : '#64748b', fontWeight: 700 }}>
                        {earned ? `ĐÃ ĐẠT ×${earned.count}` : item.badge}
                      </span>
                    </div>
                    <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 3 }}>{item.hint}</div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: Live Client Monitor & Local Journal */}
      {subTab === 'liveJournal' && (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.2fr', gap: 14 }}>
          <div style={{ background: 'var(--season-bg-card)', borderRadius: 12, padding: 14, border: '1px solid var(--season-border-card)' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
              <h3 style={{ margin: 0, fontSize: 14.5, color: '#f0e6d2', display: 'flex', alignItems: 'center', gap: 7 }}>
                <Activity size={16} color="#00F5D4" /> Riot Live Client (Localhost Read-Only)
              </h3>
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  padding: '2px 8px',
                  borderRadius: 5,
                  background: live?.inGame ? 'rgba(34,197,94,0.18)' : 'rgba(148,163,184,0.15)',
                  color: live?.inGame ? '#4ade80' : '#94a3b8',
                }}
              >
                {live?.inGame ? 'IN MATCH' : live?.clientRunning ? 'CLIENT OPEN' : 'WAITING FOR GAME'}
              </span>
            </div>
            <div style={{ fontSize: 12, color: '#94a3b8', lineHeight: 1.6 }}>
              <div>Loopback: <code>https://127.0.0.1:2999/liveclientdata/allgamedata</code></div>
              {live?.clientRiotId && (
                <div>
                  Riot ID Client: <strong style={{ color: '#00F5D4' }}>{live.clientRiotId}</strong>
                </div>
              )}
              {live?.inGame ? (
                <div style={{ marginTop: 6, color: '#e6edf3' }}>
                  Player: <strong>{live.activePlayerName}</strong> • Mode: {live.gameMode} • {Math.floor(live.gameTime / 60)}m {live.gameTime % 60}s
                </div>
              ) : (
                <div style={{ marginTop: 6 }}>
                  {lang === 'vi'
                    ? 'Tự động đọc trận đấu khi bạn vào game ĐTCL (chỉ đọc, 100% tuân thủ Riot).'
                    : 'Polls Riot official read-only local API automatically every 5s.'}
                </div>
              )}
            </div>
          </div>

          <div style={{ background: 'var(--season-bg-card)', borderRadius: 12, padding: 14, border: '1px solid var(--season-border-card)', display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0, fontSize: 14.5, color: '#f0e6d2' }}>
                {lang === 'vi' ? 'Nhật Ký Ghi Chép Trận Đấu' : 'Manual Match Journal'}
              </h3>
              <div style={{ display: 'flex', gap: 12, fontSize: 12 }}>
                <span style={{ color: '#FFD60A' }}>Avg: <strong>{journalStats.avg}</strong></span>
                <span style={{ color: '#34d399' }}>Top 4: <strong>{journalStats.top4}</strong></span>
                <span style={{ color: '#00F5D4' }}>Wins: <strong>{journalStats.wins}</strong></span>
              </div>
            </div>

            <form onSubmit={handleAddJournal} style={{ display: 'grid', gridTemplateColumns: '76px 1fr 76px auto', gap: 8 }}>
              <select
                value={placement}
                onChange={(e) => setPlacement(Number(e.target.value))}
                style={{ padding: 7, borderRadius: 7, background: '#0D0B14', border: '1px solid rgba(255,255,255,0.12)', color: '#e6edf3', fontSize: 12 }}
              >
                {[1, 2, 3, 4, 5, 6, 7, 8].map((p) => (
                  <option key={p} value={p}>#{p}</option>
                ))}
              </select>
              <input
                value={compName}
                onChange={(e) => setCompName(e.target.value)}
                placeholder={lang === 'vi' ? 'Tên bài đã chơi...' : 'Comp played...'}
                style={{ padding: '7px 10px', borderRadius: 7, background: '#0D0B14', border: '1px solid rgba(255,255,255,0.12)', color: '#e6edf3', fontSize: 12 }}
              />
              <input
                type="number"
                value={lpDelta}
                onChange={(e) => setLpDelta(Number(e.target.value))}
                placeholder="LP"
                style={{ padding: '7px 8px', borderRadius: 7, background: '#0D0B14', border: '1px solid rgba(255,255,255,0.12)', color: '#e6edf3', fontSize: 12 }}
              />
              <button
                type="submit"
                style={{ padding: '7px 12px', borderRadius: 7, background: '#00F5D4', border: 'none', color: '#0D0B14', fontWeight: 800, fontSize: 12, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 5 }}
              >
                <PlusCircle size={14} /> Lưu
              </button>
              <input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={lang === 'vi' ? 'Ghi chú (lõi, tempo, lỗi xoay bài)...' : 'Match notes...'}
                style={{ gridColumn: '1 / -1', padding: '7px 10px', borderRadius: 7, background: '#0D0B14', border: '1px solid rgba(255,255,255,0.12)', color: '#e6edf3', fontSize: 12 }}
              />
            </form>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 280, overflowY: 'auto' }}>
              {journal.map((m) => (
                <div
                  key={m.id}
                  style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 10px', borderRadius: 8, background: '#110F1D', fontSize: 12 }}
                >
                  <div>
                    <span style={{ fontWeight: 800, color: m.placement <= 4 ? '#4ade80' : '#f87171', marginRight: 8 }}>#{m.placement}</span>
                    <strong style={{ color: '#f0e6d2' }}>{m.compName}</strong>
                    <span style={{ marginLeft: 8, color: m.lpDelta >= 0 ? '#34d399' : '#f87171' }}>
                      {m.lpDelta >= 0 ? `+${m.lpDelta}` : m.lpDelta} LP
                    </span>
                    {m.notes && <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 2 }}>{m.notes}</div>}
                  </div>
                  <button
                    onClick={() => api.deleteJournal(m.id).then(setJournal)}
                    style={{ background: 'transparent', border: 'none', color: '#64748b', cursor: 'pointer' }}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
