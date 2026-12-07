import React, { useEffect, useRef, useState } from 'react';
import {
  LayoutGrid,
  Compass,
  Grid,
  Sparkles,
  Swords,
  Users,
  Calculator,
  Activity,
  ShieldCheck,
  RefreshCw,
  Layers,
  Download,
} from 'lucide-react';
import { api } from './api';
import { TRANSLATIONS, type Lang } from './i18n';
import type { MetaSnapshot, UnifiedComp, UpdateCheckResult } from './types';
import { getAutoUpdateEnabled, setAutoUpdateEnabled } from './utils/updaterPrefs';
import { AltBuildProvider } from './components/AltBuildTooltip';
import { OverlayApp } from './components/OverlayApp';
import { AugmentOverlayApp } from './components/AugmentOverlayApp';
import { CompsView } from './views/CompsView';
import { FlexFinderView } from './views/FlexFinderView';
import { ItemsView } from './views/ItemsView';
import { AugmentsView } from './views/AugmentsView';
import { ChampionsView } from './views/ChampionsView';
import { TraitsView } from './views/TraitsView';
import { ToolsView } from './views/ToolsView';
import { LiveMatchView } from './views/LiveMatchView';
import { SettingsView } from './views/SettingsView';

type TabKey = 'comps' | 'flex' | 'items' | 'augments' | 'champions' | 'traits' | 'tools' | 'live' | 'settings';

export const App: React.FC = () => {
  const mode = new URLSearchParams(window.location.search).get('mode');
  if (mode === 'augment-overlay') {
    return <AugmentOverlayApp />;
  }
  if (mode === 'overlay') {
    return <OverlayWithMeta />;
  }

  return <MainDesktopApp />;
};

const OverlayWithMeta: React.FC = () => {
  const [overlayMeta, setOverlayMeta] = useState<MetaSnapshot | null>(null);
  useEffect(() => {
    api.getOverlayMeta().then((m) => setOverlayMeta(m || null)).catch(() => {});
    return api.onMetaUpdated((m) => setOverlayMeta(m || null));
  }, []);
  return (
    <AltBuildProvider unitTopBuilds={overlayMeta?.unitTopBuilds} champions={overlayMeta?.champions} traits={overlayMeta?.traits} requireAlt>
      <OverlayApp />
    </AltBuildProvider>
  );
};

const MainDesktopApp: React.FC = () => {
  const [lang, setLang] = useState<Lang>('vi');
  const [tab, setTab] = useState<TabKey>('comps');
  const [meta, setMeta] = useState<MetaSnapshot | null>(null);
  const [pinnedComp, setPinnedComp] = useState<UnifiedComp | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState('');
  const [updateInfo, setUpdateInfo] = useState<UpdateCheckResult | null>(null);
  const [autoUpdate, setAutoUpdate] = useState<boolean>(() => getAutoUpdateEnabled());
  const [autoUpdateCountdown, setAutoUpdateCountdown] = useState<number | null>(null);
  const [autoUpdating, setAutoUpdating] = useState(false);
  const [autoUpdateError, setAutoUpdateError] = useState('');
  const dismissedVersionRef = useRef<string>('');
  const autoUpdatingRef = useRef(false);

  const t = TRANSLATIONS[lang];

  const seasonMatch = String(meta?.setName || '').match(/(\d{1,2})/);
  const seasonId = seasonMatch ? `set-${seasonMatch[1]}` : 'set-19';

  useEffect(() => {
    document.documentElement.dataset.season = seasonId;
  }, [seasonId]);

  useEffect(() => {
    setSyncing(true);
    api
      .getMeta()
      .then((snap) => {
        setMeta(snap);
        setError('');
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load meta'))
      .finally(() => setSyncing(false));

    api.getPinnedComp().then(setPinnedComp).catch(() => {});

    const unsubMeta = api.onMetaUpdated((snap) => setMeta(snap));
    const unsubPin = api.onPinnedUpdated((comp) => setPinnedComp(comp));
    return () => {
      unsubMeta();
      unsubPin();
    };
  }, []);

  const handleChangeAutoUpdate = (enabled: boolean) => {
    setAutoUpdate(enabled);
    setAutoUpdateEnabled(enabled);
    if (!enabled) {
      setAutoUpdateCountdown(null);
      setAutoUpdateError('');
    }
  };

  const runInstallUpdate = async (installerUrl: string) => {
    if (!installerUrl || autoUpdatingRef.current) return;
    autoUpdatingRef.current = true;
    setAutoUpdating(true);
    setAutoUpdateCountdown(null);
    setAutoUpdateError('');
    try {
      await api.installUpdate(installerUrl);
    } catch (err) {
      autoUpdatingRef.current = false;
      setAutoUpdating(false);
      setAutoUpdateError(err instanceof Error ? err.message : 'Tải cập nhật thất bại');
    }
  };

  useEffect(() => {
    if (!autoUpdate) {
      setAutoUpdateCountdown(null);
      return;
    }
    let cancelled = false;
    const checkNow = () => {
      api
        .checkForUpdates()
        .then((u) => {
          if (cancelled) return;
          setUpdateInfo(u);
          if (
            u.hasUpdate &&
            u.installerUrl &&
            dismissedVersionRef.current !== u.latestVersion &&
            !autoUpdatingRef.current
          ) {
            setAutoUpdateCountdown((prev) => (prev === null ? 5 : prev));
          }
        })
        .catch(() => {});
    };
    const initTimer = setTimeout(checkNow, 4000);
    const interval = setInterval(checkNow, 60 * 60 * 1000);
    return () => {
      cancelled = true;
      clearTimeout(initTimer);
      clearInterval(interval);
    };
  }, [autoUpdate]);

  useEffect(() => {
    if (!autoUpdate || autoUpdateCountdown === null || autoUpdating) return;
    if (autoUpdateCountdown <= 0) {
      if (updateInfo?.hasUpdate && updateInfo.installerUrl) {
        void runInstallUpdate(updateInfo.installerUrl);
      } else {
        setAutoUpdateCountdown(null);
      }
      return;
    }
    const tmr = setTimeout(() => {
      setAutoUpdateCountdown((prev) => (prev !== null ? prev - 1 : null));
    }, 1000);
    return () => clearTimeout(tmr);
  }, [autoUpdate, autoUpdateCountdown, updateInfo, autoUpdating]);

  const handleSync = async () => {
    setSyncing(true);
    setError('');
    try {
      const snap = await api.syncMeta();
      setMeta(snap);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sync failed');
    } finally {
      setSyncing(false);
    }
  };

  const handlePin = async (comp: UnifiedComp) => {
    const saved = await api.pinComp(comp);
    setPinnedComp(saved);
  };

  const navItems: Array<{ key: TabKey; label: string; icon: React.ReactNode }> = [
    { key: 'comps', label: t.tabs.comps, icon: <LayoutGrid size={15} /> },
    { key: 'flex', label: t.tabs.flex, icon: <Compass size={15} /> },
    { key: 'items', label: t.tabs.items, icon: <Grid size={15} /> },
    { key: 'augments', label: t.tabs.augments, icon: <Sparkles size={15} /> },
    { key: 'champions', label: t.tabs.champions, icon: <Swords size={15} /> },
    { key: 'traits', label: t.tabs.traits, icon: <Users size={15} /> },
    { key: 'tools', label: t.tabs.tools, icon: <Calculator size={15} /> },
    { key: 'live', label: t.tabs.live, icon: <Activity size={15} /> },
    { key: 'settings', label: t.tabs.settings, icon: <ShieldCheck size={15} /> },
  ];

  return (
    <div
      data-season={seasonId}
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100vh',
        backgroundColor: 'var(--season-bg-canvas)',
        backgroundImage: 'var(--season-bg-canvas-glow)',
        color: 'var(--season-text-primary)',
      }}
    >
      {/* Top Bar */}
      <header
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '10px 16px',
          background: 'var(--season-bg-header)',
          borderBottom: '1px solid var(--season-border-subtle)',
          gap: 12,
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div
            style={{
              width: 30,
              height: 30,
              borderRadius: 8,
              background: 'var(--season-prism-gradient)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#0d0b14',
              fontWeight: 900,
              fontSize: 13,
              boxShadow: '0 0 12px rgba(255, 42, 133, 0.35)',
            }}
          >
            BC
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
              <span style={{ fontSize: 15, fontWeight: 800, color: 'var(--season-text-primary)', letterSpacing: 0.3 }}>{t.appTitle}</span>
              <span
                style={{
                  fontSize: 10,
                  fontWeight: 800,
                  letterSpacing: 0.4,
                  textTransform: 'uppercase',
                  padding: '1px 7px',
                  borderRadius: 99,
                  background: 'linear-gradient(135deg, rgba(255,42,133,0.18), rgba(0,245,212,0.16))',
                  border: '1px solid rgba(255, 214, 10, 0.42)',
                  color: 'var(--season-prism-gold)',
                }}
              >
                Prismatic Tour
              </span>
            </div>
            <div style={{ fontSize: 11, color: 'var(--season-text-muted)' }}>
              {meta ? `${meta.setName} • ${meta.comps.length} comps` : 'Loading live sources...'}
            </div>
          </div>

          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              padding: '3px 9px',
              borderRadius: 99,
              background: 'rgba(0, 245, 212, 0.12)',
              border: '1px solid rgba(0, 245, 212, 0.4)',
              color: 'var(--season-prism-cyan)',
              fontSize: 11,
              fontWeight: 700,
              marginLeft: 6,
            }}
          >
            <ShieldCheck size={13} /> {t.riotSafeBadge}
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {updateInfo?.hasUpdate && (
            <button
              onClick={() => setTab('settings')}
              title={`Có bản mới v${updateInfo.latestVersion} — Bấm để tải và cài đè`}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                padding: '6px 10px',
                borderRadius: 7,
                border: '1px solid rgba(255, 42, 133, 0.55)',
                background: 'linear-gradient(135deg, rgba(255, 42, 133, 0.22), rgba(255, 214, 10, 0.16))',
                color: '#fdf2f8',
                fontSize: 11.5,
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              <Download size={13} /> v{updateInfo.latestVersion}
            </button>
          )}
          {meta?.syncedAt && (
            <span style={{ fontSize: 11, color: 'var(--season-text-muted)' }}>
              {t.lastSync}: {new Date(meta.syncedAt).toLocaleTimeString()}
            </span>
          )}
          <button
            onClick={handleSync}
            disabled={syncing}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '6px 12px',
              borderRadius: 7,
              border: '1px solid rgba(255, 214, 10, 0.45)',
              background: 'rgba(255, 214, 10, 0.14)',
              color: 'var(--season-text-primary)',
              fontSize: 12,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            <RefreshCw size={13} /> {syncing ? t.syncing : t.syncNow}
          </button>

          <button
            onClick={() => api.toggleOverlay()}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '6px 12px',
              borderRadius: 7,
              border: '1px solid rgba(0, 245, 212, 0.48)',
              background: 'rgba(0, 245, 212, 0.12)',
              color: 'var(--season-prism-cyan)',
              fontSize: 12,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            <Layers size={13} /> {t.toggleOverlay}
          </button>
        </div>
      </header>

      {/* Navigation Tabs */}
      <nav
        style={{
          display: 'flex',
          gap: 4,
          padding: '8px 16px',
          background: 'var(--season-bg-nav)',
          borderBottom: '1px solid var(--season-border-subtle)',
          overflowX: 'auto',
        }}
      >
        {navItems.map((item) => {
          const active = tab === item.key;
          return (
            <button
              key={item.key}
              onClick={() => setTab(item.key)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '7px 13px',
                borderRadius: 8,
                border: active ? '1px solid var(--season-prism-pink)' : '1px solid transparent',
                background: active
                  ? 'linear-gradient(135deg, rgba(255, 42, 133, 0.2), rgba(0, 245, 212, 0.12))'
                  : 'transparent',
                color: active ? 'var(--season-text-primary)' : 'var(--season-text-muted)',
                fontSize: 12.5,
                fontWeight: active ? 700 : 600,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
              }}
            >
              {item.icon}
              {item.label}
            </button>
          );
        })}
      </nav>

      {error && (
        <div style={{ padding: '8px 16px', background: 'rgba(239,68,68,0.16)', color: '#fca5a5', fontSize: 12 }}>
          Error: {error}
        </div>
      )}

      {/* Auto-Update Banner */}
      {(autoUpdateCountdown !== null || autoUpdating || Boolean(autoUpdateError)) && (
        <div
          style={{
            margin: '10px 14px 0',
            padding: '9px 14px',
            borderRadius: 9,
            background: 'linear-gradient(135deg, rgba(255, 42, 133, 0.16), rgba(0, 245, 212, 0.12))',
            border: '1px solid rgba(255, 42, 133, 0.45)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, color: '#fdf2f8' }}>
            <Download size={15} color="#ffd60a" />
            {autoUpdating ? (
              <span>
                {lang === 'vi'
                  ? `Đang tải và tự động cài đè BrickComp v${updateInfo?.latestVersion || ''}... Ứng dụng sẽ tự khởi động lại.`
                  : `Downloading & auto-installing BrickComp v${updateInfo?.latestVersion || ''}... App will restart automatically.`}
              </span>
            ) : autoUpdateError ? (
              <span style={{ color: '#fca5a5' }}>
                {lang === 'vi' ? `Cập nhật tự động lỗi: ${autoUpdateError}` : `Auto-update failed: ${autoUpdateError}`}
              </span>
            ) : (
              <span>
                {lang === 'vi'
                  ? `Đã có phiên bản mới v${updateInfo?.latestVersion || ''} — Tự động cập nhật & cài đè sau ${autoUpdateCountdown}s...`
                  : `New version v${updateInfo?.latestVersion || ''} available — Auto-updating in ${autoUpdateCountdown}s...`}
              </span>
            )}
          </div>
          {!autoUpdating && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              {updateInfo?.installerUrl && (
                <button
                  onClick={() => updateInfo.installerUrl && void runInstallUpdate(updateInfo.installerUrl)}
                  style={{
                    padding: '5px 11px',
                    borderRadius: 6,
                    border: 'none',
                    background: 'linear-gradient(135deg, #ff2a85, #ffd60a)',
                    color: '#0d0b14',
                    fontSize: 11.5,
                    fontWeight: 800,
                    cursor: 'pointer',
                  }}
                >
                  {autoUpdateError
                    ? lang === 'vi'
                      ? 'Thử lại'
                      : 'Retry'
                    : lang === 'vi'
                      ? 'Cập nhật ngay'
                      : 'Update Now'}
                </button>
              )}
              <button
                onClick={() => {
                  if (updateInfo?.latestVersion) dismissedVersionRef.current = updateInfo.latestVersion;
                  setAutoUpdateCountdown(null);
                  setAutoUpdateError('');
                }}
                style={{
                  padding: '5px 10px',
                  borderRadius: 6,
                  border: '1px solid rgba(255, 255, 255, 0.2)',
                  background: 'rgba(13, 11, 20, 0.65)',
                  color: '#cbd5e1',
                  fontSize: 11.5,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                {lang === 'vi' ? 'Để sau' : 'Later'}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Main Content */}
      <AltBuildProvider unitTopBuilds={meta?.unitTopBuilds} champions={meta?.champions} traits={meta?.traits} requireAlt={false}>
        <main style={{ flex: 1, minHeight: 0, padding: 14 }}>
          {tab === 'comps' && (
            <CompsView
              comps={meta?.comps || []}
              traits={meta?.traits}
              champions={meta?.champions}
              setName={meta?.setName}
              loading={syncing && !meta}
              pinnedComp={pinnedComp}
              onPin={handlePin}
              lang={lang}
            />
          )}
          {tab === 'flex' && (
            <FlexFinderView
              comps={meta?.comps || []}
              augments={meta?.augments || []}
              onPin={handlePin}
              lang={lang}
            />
          )}
          {tab === 'items' && (
            <ItemsView items={meta?.items || []} pinnedComp={pinnedComp} lang={lang} />
          )}
          {tab === 'augments' && (
            <AugmentsView augments={meta?.augments || []} lang={lang} />
          )}
          {tab === 'champions' && (
            <ChampionsView champions={meta?.champions || []} unitTopBuilds={meta?.unitTopBuilds} lang={lang} />
          )}
          {tab === 'traits' && (
            <TraitsView traits={meta?.traits || []} lang={lang} />
          )}
          {tab === 'tools' && (
            <ToolsView pinnedComp={pinnedComp} comps={meta?.comps || []} lang={lang} />
          )}
          {tab === 'live' && <LiveMatchView lang={lang} />}
          {tab === 'settings' && (
            <SettingsView
              meta={meta}
              syncing={syncing}
              onSync={handleSync}
              lang={lang}
              onChangeLang={setLang}
              autoUpdate={autoUpdate}
              onChangeAutoUpdate={handleChangeAutoUpdate}
              updateInfo={updateInfo}
              onUpdateInfo={setUpdateInfo}
              installingUpdate={autoUpdating}
              onInstallUpdate={runInstallUpdate}
            />
          )}
        </main>
      </AltBuildProvider>
    </div>
  );
};

export default App;
