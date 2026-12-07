import React, { useEffect, useMemo, useState } from 'react';
import { Activity, Search, Trash2, PlusCircle } from 'lucide-react';
import { api } from '../api';
import type { JournalEntry, LiveGameState } from '../types';
import { TRANSLATIONS, type Lang } from '../i18n';

export const LiveMatchView: React.FC<{ lang: Lang }> = ({ lang }) => {
  const t = TRANSLATIONS[lang].live;
  const [live, setLive] = useState<LiveGameState | null>(null);
  const [region, setRegion] = useState('VN2');
  const [riotName, setRiotName] = useState('');
  const [riotTag, setRiotTag] = useState('');
  const [profile, setProfile] = useState<Record<string, unknown> | null>(null);
  const [profileErr, setProfileErr] = useState('');
  const [loadingProfile, setLoadingProfile] = useState(false);

  const [journal, setJournal] = useState<JournalEntry[]>([]);
  const [placement, setPlacement] = useState(1);
  const [compName, setCompName] = useState('');
  const [lpDelta, setLpDelta] = useState(35);
  const [notes, setNotes] = useState('');

  useEffect(() => {
    const poll = () => api.getLiveGame().then(setLive).catch(() => {});
    poll();
    const timer = setInterval(poll, 5000);
    api.getJournal().then(setJournal).catch(() => {});
    return () => clearInterval(timer);
  }, []);

  const stats = useMemo(() => {
    if (journal.length === 0) return { avg: '-', top4: '-', wins: 0 };
    const avg = (journal.reduce((s, e) => s + e.placement, 0) / journal.length).toFixed(2);
    const top4Count = journal.filter((e) => e.placement <= 4).length;
    const top4 = `${Math.round((top4Count / journal.length) * 100)}%`;
    const wins = journal.filter((e) => e.placement === 1).length;
    return { avg, top4, wins };
  }, [journal]);

  const handleLookup = async () => {
    setProfileErr('');
    setProfile(null);
    setLoadingProfile(true);
    try {
      const data = (await api.lookupProfile(region, riotName, riotTag)) as Record<string, unknown>;
      setProfile(data);
    } catch (err) {
      setProfileErr(err instanceof Error ? err.message : 'Lookup failed');
    } finally {
      setLoadingProfile(false);
    }
  };

  const handleAddMatch = async (e: React.FormEvent) => {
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

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.2fr', gap: 14, height: '100%', overflowY: 'auto' }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {/* Live Riot Loopback Monitor */}
        <div style={{ background: '#131822', borderRadius: 12, padding: 14, border: '1px solid rgba(200,170,110,0.2)' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
            <h3 style={{ margin: 0, fontSize: 15, color: '#f0e6d2', display: 'flex', alignItems: 'center', gap: 7 }}>
              <Activity size={16} color="#0ac8b9" /> {t.riotTitle}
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
          <div style={{ fontSize: 12, color: '#8b9bb4', lineHeight: 1.5 }}>
            <div>Endpoint: <code>https://127.0.0.1:2999/liveclientdata/allgamedata</code></div>
            {live?.inGame ? (
              <div style={{ marginTop: 6, color: '#e6edf3' }}>
                Player: <strong>{live.activePlayerName}</strong> • Mode: {live.gameMode} • Time: {Math.floor(live.gameTime / 60)}m {live.gameTime % 60}s
              </div>
            ) : (
              <div style={{ marginTop: 6 }}>Polls Riot's official read-only local API automatically every 5s when a match starts.</div>
            )}
          </div>
        </div>

        {/* Riot ID Profile Lookup */}
        <div style={{ background: '#131822', borderRadius: 12, padding: 14, border: '1px solid rgba(200,170,110,0.2)' }}>
          <h3 style={{ margin: '0 0 10px', fontSize: 15, color: '#f0e6d2' }}>{t.profileTitle}</h3>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <select
              value={region}
              onChange={(e) => setRegion(e.target.value)}
              style={{ padding: '7px 8px', borderRadius: 7, background: '#18202e', border: '1px solid rgba(255,255,255,0.12)', color: '#e6edf3', fontSize: 12 }}
            >
              {['VN2', 'NA1', 'KR', 'EUW1', 'EUN1', 'JP1', 'OC1', 'SG2', 'TW2'].map((r) => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>
            <input
              value={riotName}
              onChange={(e) => setRiotName(e.target.value)}
              placeholder="Game Name"
              style={{ flex: 1, minWidth: 110, padding: '7px 10px', borderRadius: 7, background: '#0e131c', border: '1px solid rgba(255,255,255,0.12)', color: '#e6edf3', fontSize: 12 }}
            />
            <input
              value={riotTag}
              onChange={(e) => setRiotTag(e.target.value)}
              placeholder="Tag (e.g. VN2)"
              style={{ width: 90, padding: '7px 10px', borderRadius: 7, background: '#0e131c', border: '1px solid rgba(255,255,255,0.12)', color: '#e6edf3', fontSize: 12 }}
            />
            <button
              onClick={handleLookup}
              disabled={loadingProfile}
              style={{ padding: '7px 12px', borderRadius: 7, background: '#c8aa6e', border: 'none', color: '#0b0e14', fontWeight: 700, fontSize: 12, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 5 }}
            >
              <Search size={13} /> {loadingProfile ? '...' : 'Lookup'}
            </button>
          </div>
          {profileErr && <div style={{ marginTop: 8, fontSize: 12, color: '#f87171' }}>{profileErr}</div>}
          {profile && (
            <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
                <div style={{ background: '#0e131c', padding: 8, borderRadius: 7 }}>
                  <div style={{ fontSize: 10.5, color: '#8b9bb4' }}>Summoner / Riot ID</div>
                  <div style={{ fontSize: 12.5, fontWeight: 700, color: '#f0e6d2' }}>
                    {String((profile as Record<string, unknown>).riot_id || `${riotName}#${riotTag}`)}
                  </div>
                </div>
                <div style={{ background: '#0e131c', padding: 8, borderRadius: 7 }}>
                  <div style={{ fontSize: 10.5, color: '#8b9bb4' }}>Rank</div>
                  <div style={{ fontSize: 12.5, fontWeight: 700, color: '#0ac8b9' }}>
                    {String((profile as Record<string, unknown>).tier || (profile as Record<string, unknown>).rank || 'Unranked')}
                  </div>
                </div>
                <div style={{ background: '#0e131c', padding: 8, borderRadius: 7 }}>
                  <div style={{ fontSize: 10.5, color: '#8b9bb4' }}>Region</div>
                  <div style={{ fontSize: 12.5, fontWeight: 700, color: '#c8aa6e' }}>{region}</div>
                </div>
              </div>
              <details>
                <summary style={{ fontSize: 11, color: '#8b9bb4', cursor: 'pointer' }}>Raw API Details</summary>
                <pre style={{ marginTop: 6, padding: 10, borderRadius: 8, background: '#0e131c', fontSize: 11, color: '#cbd5e1', maxHeight: 160, overflow: 'auto' }}>
                  {JSON.stringify(profile, null, 2)}
                </pre>
              </details>
            </div>
          )}
        </div>
      </div>

      {/* Local Match Journal */}
      <div style={{ background: '#131822', borderRadius: 12, padding: 14, border: '1px solid rgba(200,170,110,0.2)', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h3 style={{ margin: 0, fontSize: 15, color: '#f0e6d2' }}>{t.journalTitle}</h3>
          <div style={{ display: 'flex', gap: 12, fontSize: 12 }}>
            <span style={{ color: '#c8aa6e' }}>Avg: <strong>{stats.avg}</strong></span>
            <span style={{ color: '#34d399' }}>Top 4: <strong>{stats.top4}</strong></span>
            <span style={{ color: '#fbbf24' }}>Wins: <strong>{stats.wins}</strong></span>
          </div>
        </div>

        <form onSubmit={handleAddMatch} style={{ display: 'grid', gridTemplateColumns: '80px 1fr 80px auto', gap: 8 }}>
          <select
            value={placement}
            onChange={(e) => setPlacement(Number(e.target.value))}
            style={{ padding: '7px', borderRadius: 7, background: '#18202e', border: '1px solid rgba(255,255,255,0.12)', color: '#e6edf3', fontSize: 12 }}
          >
            {[1, 2, 3, 4, 5, 6, 7, 8].map((p) => (
              <option key={p} value={p}>#{p}</option>
            ))}
          </select>
          <input
            value={compName}
            onChange={(e) => setCompName(e.target.value)}
            placeholder="Comp played..."
            style={{ padding: '7px 10px', borderRadius: 7, background: '#0e131c', border: '1px solid rgba(255,255,255,0.12)', color: '#e6edf3', fontSize: 12 }}
          />
          <input
            type="number"
            value={lpDelta}
            onChange={(e) => setLpDelta(Number(e.target.value))}
            placeholder="LP"
            style={{ padding: '7px 8px', borderRadius: 7, background: '#0e131c', border: '1px solid rgba(255,255,255,0.12)', color: '#e6edf3', fontSize: 12 }}
          />
          <button
            type="submit"
            style={{ padding: '7px 12px', borderRadius: 7, background: '#0ac8b9', border: 'none', color: '#0b0e14', fontWeight: 700, fontSize: 12, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 5 }}
          >
            <PlusCircle size={14} /> Log
          </button>
          <input
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Match notes (augments, tempo, mistakes)..."
            style={{ gridColumn: '1 / -1', padding: '7px 10px', borderRadius: 7, background: '#0e131c', border: '1px solid rgba(255,255,255,0.12)', color: '#e6edf3', fontSize: 12 }}
          />
        </form>

        <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
          {journal.length === 0 ? (
            <div style={{ color: '#8b9bb4', fontSize: 12, padding: 16, textAlign: 'center' }}>
              No matches logged yet.
            </div>
          ) : (
            journal.map((m) => (
              <div
                key={m.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '8px 10px',
                  borderRadius: 8,
                  background: '#18202e',
                  fontSize: 12,
                }}
              >
                <div>
                  <span style={{ fontWeight: 800, color: m.placement <= 4 ? '#4ade80' : '#f87171', marginRight: 8 }}>
                    #{m.placement}
                  </span>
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
            ))
          )}
        </div>
      </div>
    </div>
  );
};
