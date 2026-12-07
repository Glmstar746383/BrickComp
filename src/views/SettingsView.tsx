import React, { useEffect, useState } from 'react';
import { ShieldCheck, RefreshCw, CheckCircle2, AlertTriangle, Keyboard, Download, ExternalLink } from 'lucide-react';
import { api } from '../api';
import type { ComplianceAudit, MetaSnapshot, UpdateCheckResult } from '../types';
import { TRANSLATIONS, type Lang } from '../i18n';

interface SettingsViewProps {
  meta: MetaSnapshot | null;
  syncing: boolean;
  onSync: () => void;
  lang: Lang;
  onChangeLang: (l: Lang) => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({ meta, syncing, onSync, lang, onChangeLang }) => {
  const t = TRANSLATIONS[lang].settings;
  const [audit, setAudit] = useState<ComplianceAudit | null>(null);
  const [intervalMin, setIntervalMin] = useState(meta?.autoSyncMinutes || 30);
  const [updateInfo, setUpdateInfo] = useState<UpdateCheckResult | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [installingUpdate, setInstallingUpdate] = useState(false);
  const [updateError, setUpdateError] = useState('');

  const handleCheckUpdate = async () => {
    setCheckingUpdate(true);
    setUpdateError('');
    try {
      const res = await api.checkForUpdates();
      setUpdateInfo(res);
      if (res.error) setUpdateError(res.error);
    } catch (err) {
      setUpdateError(err instanceof Error ? err.message : 'Kiểm tra thất bại');
    } finally {
      setCheckingUpdate(false);
    }
  };

  const handleInstallUpdate = async () => {
    if (!updateInfo?.installerUrl) return;
    setInstallingUpdate(true);
    setUpdateError('');
    try {
      await api.installUpdate(updateInfo.installerUrl);
    } catch (err) {
      setUpdateError(err instanceof Error ? err.message : 'Tải cập nhật thất bại');
      setInstallingUpdate(false);
    }
  };

  useEffect(() => {
    api.getCompliance().then(setAudit).catch(() => {});
    api.checkForUpdates().then(setUpdateInfo).catch(() => {});
  }, []);

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, height: '100%', overflowY: 'auto' }}>
      {/* Riot Compliance */}
      <div style={{ background: '#131822', borderRadius: 12, padding: 14, border: '1px solid rgba(34,197,94,0.3)' }}>
        <h3 style={{ margin: '0 0 10px', fontSize: 15, color: '#4ade80', display: 'flex', alignItems: 'center', gap: 7 }}>
          <ShieldCheck size={17} /> {t.complianceTitle}
        </h3>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {(audit?.guarantees || []).map((g) => (
            <div key={g.id} style={{ background: '#18202e', borderRadius: 8, padding: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 3 }}>
                <strong style={{ fontSize: 12.5, color: '#f0e6d2' }}>{g.label}</strong>
                <span style={{ fontSize: 11, fontWeight: 800, color: '#4ade80' }}>{g.status}</span>
              </div>
              <div style={{ fontSize: 11.5, color: '#94a3b8' }}>{g.detail}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Live Sources Health */}
      <div style={{ background: '#131822', borderRadius: 12, padding: 14, border: '1px solid rgba(200,170,110,0.2)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
          <h3 style={{ margin: 0, fontSize: 15, color: '#f0e6d2' }}>{t.sourcesTitle}</h3>
          <button
            onClick={onSync}
            disabled={syncing}
            style={{
              padding: '6px 12px',
              borderRadius: 7,
              background: '#c8aa6e',
              border: 'none',
              color: '#0b0e14',
              fontWeight: 700,
              fontSize: 12,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <RefreshCw size={13} /> {syncing ? 'Syncing...' : 'Sync All Now'}
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {Object.entries(meta?.sources || {}).map(([name, st]) => (
            <div key={name} style={{ background: '#18202e', borderRadius: 8, padding: 10, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <div style={{ fontSize: 13, fontWeight: 700, color: '#f0e6d2', display: 'flex', alignItems: 'center', gap: 6 }}>
                  {st.ok ? <CheckCircle2 size={14} color="#4ade80" /> : <AlertTriangle size={14} color="#fbbf24" />}
                  {name}
                </div>
                <div style={{ fontSize: 11, color: '#8b9bb4', marginTop: 2 }}>
                  {st.count} comps • {st.augments} augments • {st.items} items
                  {st.error ? ` — ${st.error}` : ''}
                </div>
              </div>
              <span style={{ fontSize: 11, color: '#0ac8b9' }}>{st.patch || 'Live'}</span>
            </div>
          ))}
          {meta?.cdragon && (
            <div style={{ background: '#18202e', borderRadius: 8, padding: 10, fontSize: 12, color: '#cbd5e1' }}>
              <strong>CommunityDragon:</strong> {meta.cdragon.setName} ({meta.cdragon.counts?.champions || 0} champs, {meta.cdragon.counts?.items || 0} items)
            </div>
          )}
        </div>

        <div style={{ marginTop: 12, display: 'flex', alignItems: 'center', gap: 10, fontSize: 12, color: '#8b9bb4' }}>
          <span>Auto-Sync Interval:</span>
          <select
            value={intervalMin}
            onChange={(e) => {
              const v = Number(e.target.value);
              setIntervalMin(v);
              api.setAutoSyncMinutes(v);
            }}
            style={{ padding: '5px 8px', borderRadius: 6, background: '#18202e', border: '1px solid rgba(255,255,255,0.12)', color: '#e6edf3' }}
          >
            {[10, 15, 30, 60].map((m) => (
              <option key={m} value={m}>Every {m} min</option>
            ))}
          </select>
        </div>
      </div>

      {/* Hotkeys */}
      <div style={{ background: '#131822', borderRadius: 12, padding: 14, border: '1px solid rgba(200,170,110,0.2)' }}>
        <h3 style={{ margin: '0 0 10px', fontSize: 15, color: '#f0e6d2', display: 'flex', alignItems: 'center', gap: 7 }}>
          <Keyboard size={16} color="#c8aa6e" /> {t.hotkeysTitle}
        </h3>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12.5, color: '#cbd5e1' }}>
          <div><code style={{ color: '#c8aa6e' }}>Alt + D</code> — Show / Hide Main Window</div>
          <div><code style={{ color: '#c8aa6e' }}>Alt + P</code> — Show / Hide Pinned Comp Overlay</div>
          <div><code style={{ color: '#c8aa6e' }}>Alt + L</code> — Toggle Overlay Click-Through Lock</div>
          <div><code style={{ color: '#c8aa6e' }}>Alt + A</code> — Scan 3 Augment Cards &amp; Show S/A/B/C Tier Badges</div>
          <div><code style={{ color: '#c8aa6e' }}>Giữ Alt + Hover Tướng / Tộc hệ (Overlay)</code> — Xem chi tiết trong Overlay (App chính chỉ cần rê chuột)</div>
        </div>
      </div>

      {/* Language */}
      <div style={{ background: '#131822', borderRadius: 12, padding: 14, border: '1px solid rgba(200,170,110,0.2)' }}>
        <h3 style={{ margin: '0 0 10px', fontSize: 15, color: '#f0e6d2' }}>{t.languageTitle}</h3>
        <div style={{ display: 'flex', gap: 8 }}>
          {(['vi', 'en'] as Lang[]).map((l) => (
            <button
              key={l}
              onClick={() => onChangeLang(l)}
              style={{
                padding: '7px 16px',
                borderRadius: 7,
                border: lang === l ? '1px solid #c8aa6e' : '1px solid rgba(255,255,255,0.12)',
                background: lang === l ? 'rgba(200,170,110,0.2)' : '#18202e',
                color: '#f0e6d2',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              {l === 'vi' ? 'Tiếng Việt' : 'English'}
            </button>
          ))}
        </div>
      </div>

      {/* App Updater (GitHub Releases) */}
      <div style={{ gridColumn: '1 / -1', background: '#131822', borderRadius: 12, padding: 14, border: '1px solid rgba(255, 42, 133, 0.28)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <div>
            <h3 style={{ margin: 0, fontSize: 15, color: '#f0e6d2', display: 'flex', alignItems: 'center', gap: 7 }}>
              <Download size={16} color="#ff2a85" /> {lang === 'vi' ? 'Cập Nhật Ứng Dụng (GitHub Releases)' : 'App Updates (GitHub Releases)'}
            </h3>
            <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 4 }}>
              {lang === 'vi'
                ? `Phiên bản hiện tại: v${updateInfo?.currentVersion || '1.0.0'} • Tải bản mới tự động cài đè lên bản cũ (không cần gỡ bản cũ, giữ nguyên dữ liệu).`
                : `Current version: v${updateInfo?.currentVersion || '1.0.0'} • New installer overwrites old files in place without removing data.`}
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button
              onClick={handleCheckUpdate}
              disabled={checkingUpdate}
              style={{
                padding: '7px 12px',
                borderRadius: 7,
                border: '1px solid rgba(255, 255, 255, 0.16)',
                background: '#18202e',
                color: '#e6edf3',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <RefreshCw size={13} /> {checkingUpdate ? (lang === 'vi' ? 'Đang kiểm tra...' : 'Checking...') : (lang === 'vi' ? 'Kiểm tra cập nhật' : 'Check for Updates')}
            </button>
            <a
              href={updateInfo?.releaseUrl || 'https://github.com/Glmstar746383/BrickComp/releases'}
              target="_blank"
              rel="noreferrer"
              style={{
                padding: '7px 12px',
                borderRadius: 7,
                border: '1px solid rgba(0, 245, 212, 0.4)',
                background: 'rgba(0, 245, 212, 0.1)',
                color: '#00f5d4',
                fontSize: 12,
                fontWeight: 700,
                textDecoration: 'none',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
              }}
            >
              <ExternalLink size={13} /> Releases
            </a>
            {updateInfo?.hasUpdate && updateInfo.installerUrl && (
              <button
                onClick={handleInstallUpdate}
                disabled={installingUpdate}
                style={{
                  padding: '7px 14px',
                  borderRadius: 7,
                  border: 'none',
                  background: 'linear-gradient(135deg, #ff2a85, #ffd60a)',
                  color: '#0d0b14',
                  fontSize: 12,
                  fontWeight: 800,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <Download size={13} /> {installingUpdate ? (lang === 'vi' ? 'Đang tải & cài đè...' : 'Installing...') : (lang === 'vi' ? `Tải & Cài đè v${updateInfo.latestVersion}` : `Install v${updateInfo.latestVersion}`)}
              </button>
            )}
          </div>
        </div>
        {updateInfo && !updateInfo.hasUpdate && !updateError && (
          <div style={{ marginTop: 8, fontSize: 11.5, color: '#4ade80' }}>
            {lang === 'vi'
              ? `Bạn đang dùng phiên bản mới nhất (v${updateInfo.latestVersion}).`
              : `You are on the latest version (v${updateInfo.latestVersion}).`}
          </div>
        )}
        {updateInfo?.hasUpdate && updateInfo.releaseNotes && (
          <div style={{ marginTop: 8, padding: 10, borderRadius: 8, background: '#18202e', fontSize: 11.5, color: '#cbd5e1', whiteSpace: 'pre-wrap' }}>
            {updateInfo.releaseNotes}
          </div>
        )}
        {updateError && (
          <div style={{ marginTop: 8, fontSize: 11.5, color: '#f87171' }}>
            {updateError}
          </div>
        )}
      </div>
    </div>
  );
};
