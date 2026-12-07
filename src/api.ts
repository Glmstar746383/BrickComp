import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import type {
  AugmentScanSlot,
  CompDetails,
  ComplianceAudit,
  JournalEntry,
  LiveGameState,
  MetaSnapshot,
  OverlayState,
  UnifiedComp,
  UpdateCheckResult,
} from './types';

const API_BASE = 'http://127.0.0.1:47821';

interface ElectronBridge {
  isElectron: boolean;
  getMeta: () => Promise<MetaSnapshot>;
  getOverlayMeta: () => Promise<MetaSnapshot>;
  syncMeta: () => Promise<MetaSnapshot>;
  getCompDetails: (cluster: string, clusterGroup?: string) => Promise<CompDetails>;
  setAutoSyncMinutes: (mins: number) => Promise<{ autoSyncMinutes: number }>;
  getCompliance: () => Promise<ComplianceAudit>;
  getLiveGame: () => Promise<LiveGameState>;
  lookupProfile: (region: string, name: string, tag: string) => Promise<unknown>;
  getJournal: () => Promise<JournalEntry[]>;
  addJournal: (entry: Omit<JournalEntry, 'id' | 'createdAt'>) => Promise<{ item: JournalEntry; entries: JournalEntry[] }>;
  deleteJournal: (id: string) => Promise<JournalEntry[]>;
  getPinnedComp: () => Promise<UnifiedComp | null>;
  pinComp: (comp: UnifiedComp | null) => Promise<UnifiedComp | null>;
  toggleOverlay: () => Promise<OverlayState>;
  resizeOverlay: (width: number, height: number) => Promise<void>;
  showMainWindow: () => Promise<void>;
  setOverlayClickThrough: (locked: boolean) => Promise<OverlayState>;
  setOverlayOpacity: (opacity: number) => Promise<OverlayState>;
  getOverlayState: () => Promise<OverlayState>;
  scanAugments: () => Promise<AugmentScanSlot[]>;
  hideAugmentOverlay: () => Promise<void>;
  getAugmentResults: () => Promise<AugmentScanSlot[]>;
  getAutoAugmentScan: () => Promise<{ enabled: boolean }>;
  setAutoAugmentScan: (enabled: boolean) => Promise<{ enabled: boolean }>;
  checkForUpdates: () => Promise<UpdateCheckResult>;
  installUpdate: (downloadUrl: string) => Promise<{ started: boolean }>;
  onAugmentResults: (cb: (slots: AugmentScanSlot[]) => void) => () => void;
  onMetaUpdated: (cb: (data: MetaSnapshot) => void) => () => void;
  onPinnedUpdated: (cb: (comp: UnifiedComp | null) => void) => () => void;
  onOverlayStateChanged: (cb: (state: OverlayState) => void) => () => void;
}

declare global {
  interface Window {
    tftApp?: ElectronBridge;
    __TAURI_INTERNALS__?: unknown;
  }
}

function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && Boolean(window.__TAURI_INTERNALS__);
}

function listenTauriEvent<T>(eventName: string, cb: (payload: T) => void): () => void {
  let active = true;
  let unlistenFn: (() => void) | null = null;
  listen<T>(eventName, (event) => {
    if (active) cb(event.payload);
  })
    .then((fn) => {
      if (!active) {
        fn();
      } else {
        unlistenFn = fn;
      }
    })
    .catch(() => {});
  return () => {
    active = false;
    if (unlistenFn) unlistenFn();
  };
}

async function httpJson<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...init,
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(text || `HTTP ${res.status}`);
  }
  return res.json() as Promise<T>;
}

export const api = {
  isElectron: () => Boolean(window.tftApp?.isElectron || isTauriRuntime()),

  getMeta: (): Promise<MetaSnapshot> => {
    if (isTauriRuntime()) return invoke('meta_get');
    return window.tftApp ? window.tftApp.getMeta() : httpJson('/api/meta');
  },

  getOverlayMeta: (): Promise<MetaSnapshot> => {
    if (isTauriRuntime()) return invoke('overlay_get_meta');
    return window.tftApp ? window.tftApp.getOverlayMeta() : httpJson('/api/meta?overlay=1');
  },

  syncMeta: (): Promise<MetaSnapshot> => {
    if (isTauriRuntime()) return invoke('meta_sync');
    return window.tftApp ? window.tftApp.syncMeta() : httpJson('/api/sync', { method: 'POST' });
  },

  getCompDetails: (cluster: string, clusterGroup?: string): Promise<CompDetails> => {
    if (isTauriRuntime()) return invoke('meta_comp_details', { cluster, clusterGroup: clusterGroup || null });
    if (window.tftApp?.getCompDetails) return window.tftApp.getCompDetails(cluster, clusterGroup);
    return httpJson(
      `/api/comp-details?cluster=${encodeURIComponent(cluster)}&clusterGroup=${encodeURIComponent(clusterGroup || '')}`
    );
  },

  setAutoSyncMinutes: async (mins: number) => {
    if (isTauriRuntime()) return invoke<{ autoSyncMinutes: number }>('meta_set_interval', { mins });
    if (window.tftApp) return window.tftApp.setAutoSyncMinutes(mins);
    return { autoSyncMinutes: mins };
  },

  getCompliance: (): Promise<ComplianceAudit> => {
    if (isTauriRuntime()) return invoke('compliance_get');
    return window.tftApp ? window.tftApp.getCompliance() : httpJson('/api/compliance');
  },

  getLiveGame: (): Promise<LiveGameState> => {
    if (isTauriRuntime()) return invoke('live_status');
    return window.tftApp ? window.tftApp.getLiveGame() : httpJson('/api/live-game');
  },

  lookupProfile: (region: string, name: string, tag: string) => {
    if (isTauriRuntime()) return invoke('profile_lookup', { region, name, tag });
    return window.tftApp
      ? window.tftApp.lookupProfile(region, name, tag)
      : httpJson(`/api/profile?region=${encodeURIComponent(region)}&name=${encodeURIComponent(name)}&tag=${encodeURIComponent(tag)}`);
  },

  getJournal: async (): Promise<JournalEntry[]> => {
    if (isTauriRuntime()) return invoke('journal_get');
    if (window.tftApp) return window.tftApp.getJournal();
    const res = await httpJson<{ entries: JournalEntry[] }>('/api/journal');
    return res.entries;
  },

  addJournal: async (entry: Omit<JournalEntry, 'id' | 'createdAt'>): Promise<JournalEntry[]> => {
    if (isTauriRuntime()) {
      const r = await invoke<{ item: JournalEntry; entries: JournalEntry[] }>('journal_add', { entry });
      return r.entries;
    }
    if (window.tftApp) {
      const r = await window.tftApp.addJournal(entry);
      return r.entries;
    }
    const r = await httpJson<{ entries: JournalEntry[] }>('/api/journal', {
      method: 'POST',
      body: JSON.stringify(entry),
    });
    return r.entries;
  },

  deleteJournal: async (id: string): Promise<JournalEntry[]> => {
    if (isTauriRuntime()) return invoke('journal_delete', { id });
    if (window.tftApp) return window.tftApp.deleteJournal(id);
    const r = await httpJson<{ entries: JournalEntry[] }>(`/api/journal?id=${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    return r.entries;
  },

  getPinnedComp: async (): Promise<UnifiedComp | null> => {
    if (isTauriRuntime()) return invoke('overlay_get_pinned');
    if (window.tftApp) return window.tftApp.getPinnedComp();
    const r = await httpJson<{ pinnedComp: UnifiedComp | null }>('/api/pinned');
    return r.pinnedComp;
  },

  pinComp: async (comp: UnifiedComp | null): Promise<UnifiedComp | null> => {
    if (isTauriRuntime()) return invoke('overlay_pin', { comp });
    if (window.tftApp) return window.tftApp.pinComp(comp);
    const r = await httpJson<{ pinnedComp: UnifiedComp | null }>('/api/pinned', {
      method: 'POST',
      body: JSON.stringify({ comp }),
    });
    return r.pinnedComp;
  },

  toggleOverlay: (): Promise<OverlayState> => {
    if (isTauriRuntime()) return invoke('overlay_toggle');
    return window.tftApp
      ? window.tftApp.toggleOverlay()
      : Promise.resolve({ visible: false, clickThrough: false, opacity: 0.94 });
  },

  resizeOverlay: (width: number, height: number): Promise<void> => {
    if (isTauriRuntime()) return invoke('overlay_resize', { width, height });
    return window.tftApp ? window.tftApp.resizeOverlay(width, height) : Promise.resolve();
  },

  showMainWindow: (): Promise<void> => {
    if (isTauriRuntime()) return invoke('overlay_show_main');
    return window.tftApp ? window.tftApp.showMainWindow() : Promise.resolve();
  },

  setOverlayClickThrough: (locked: boolean): Promise<OverlayState> => {
    if (isTauriRuntime()) return invoke('overlay_set_click_through', { locked });
    return window.tftApp
      ? window.tftApp.setOverlayClickThrough(locked)
      : Promise.resolve({ visible: false, clickThrough: locked, opacity: 0.94 });
  },

  setOverlayOpacity: (opacity: number): Promise<OverlayState> => {
    if (isTauriRuntime()) return invoke('overlay_set_opacity', { opacity });
    return window.tftApp
      ? window.tftApp.setOverlayOpacity(opacity)
      : Promise.resolve({ visible: false, clickThrough: false, opacity });
  },

  getOverlayState: (): Promise<OverlayState> => {
    if (isTauriRuntime()) return invoke('overlay_state');
    return window.tftApp
      ? window.tftApp.getOverlayState()
      : Promise.resolve({ visible: false, clickThrough: false, opacity: 0.94 });
  },

  scanAugments: (): Promise<AugmentScanSlot[]> => {
    if (isTauriRuntime()) return invoke('augment_scan_now');
    return window.tftApp ? window.tftApp.scanAugments() : Promise.resolve([]);
  },

  hideAugmentOverlay: (): Promise<void> => {
    if (isTauriRuntime()) return invoke('augment_hide');
    return window.tftApp ? window.tftApp.hideAugmentOverlay() : Promise.resolve();
  },

  getAugmentResults: (): Promise<AugmentScanSlot[]> => {
    if (isTauriRuntime()) return invoke('augment_get_results');
    return window.tftApp ? window.tftApp.getAugmentResults() : Promise.resolve([]);
  },

  getAutoAugmentScan: (): Promise<{ enabled: boolean }> => {
    if (isTauriRuntime()) return invoke('augment_get_auto_scan');
    return window.tftApp ? window.tftApp.getAutoAugmentScan() : Promise.resolve({ enabled: false });
  },

  setAutoAugmentScan: (enabled: boolean): Promise<{ enabled: boolean }> => {
    if (isTauriRuntime()) return invoke('augment_set_auto_scan', { enabled });
    return window.tftApp ? window.tftApp.setAutoAugmentScan(enabled) : Promise.resolve({ enabled });
  },

  checkForUpdates: async (): Promise<UpdateCheckResult> => {
    if (isTauriRuntime()) return invoke('updater_check');
    if (window.tftApp?.checkForUpdates) return window.tftApp.checkForUpdates();
    return {
      currentVersion: '1.0.0',
      latestVersion: '1.0.0',
      hasUpdate: false,
      releaseUrl: 'https://github.com/Glmstar746383/BrickComp/releases',
    };
  },

  installUpdate: async (downloadUrl: string): Promise<{ started: boolean }> => {
    if (isTauriRuntime()) return invoke('updater_install', { downloadUrl });
    if (window.tftApp?.installUpdate) return window.tftApp.installUpdate(downloadUrl);
    window.open(downloadUrl, '_blank');
    return { started: true };
  },

  onAugmentResults: (cb: (slots: AugmentScanSlot[]) => void): (() => void) => {
    if (isTauriRuntime()) return listenTauriEvent('augment:results', cb);
    return window.tftApp ? window.tftApp.onAugmentResults(cb) : () => {};
  },

  onMetaUpdated: (cb: (data: MetaSnapshot) => void): (() => void) => {
    if (isTauriRuntime()) return listenTauriEvent('meta:updated', cb);
    return window.tftApp ? window.tftApp.onMetaUpdated(cb) : () => {};
  },

  onPinnedUpdated: (cb: (comp: UnifiedComp | null) => void): (() => void) => {
    if (isTauriRuntime()) return listenTauriEvent('overlay:pinnedUpdated', cb);
    return window.tftApp ? window.tftApp.onPinnedUpdated(cb) : () => {};
  },

  onOverlayStateChanged: (cb: (state: OverlayState) => void): (() => void) => {
    if (isTauriRuntime()) return listenTauriEvent('overlay:stateChanged', cb);
    return window.tftApp ? window.tftApp.onOverlayStateChanged(cb) : () => {};
  },
};
