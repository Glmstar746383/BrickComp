// electron/preload.cjs
'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('tftApp', {
  isElectron: true,
  getMeta: () => ipcRenderer.invoke('meta:get'),
  getOverlayMeta: () => ipcRenderer.invoke('overlay:getMeta'),
  syncMeta: () => ipcRenderer.invoke('meta:sync'),
  getCompDetails: (cluster, clusterGroup) => ipcRenderer.invoke('meta:compDetails', { cluster, clusterGroup }),
  setAutoSyncMinutes: (mins) => ipcRenderer.invoke('meta:setInterval', mins),
  getCompliance: () => ipcRenderer.invoke('compliance:get'),
  getLiveGame: () => ipcRenderer.invoke('live:status'),
  lookupProfile: (region, name, tag) => ipcRenderer.invoke('profile:lookup', { region, name, tag }),
  getJournal: () => ipcRenderer.invoke('journal:get'),
  addJournal: (entry) => ipcRenderer.invoke('journal:add', entry),
  deleteJournal: (id) => ipcRenderer.invoke('journal:delete', id),

  // Overlay controls
  getPinnedComp: () => ipcRenderer.invoke('overlay:getPinned'),
  pinComp: (comp) => ipcRenderer.invoke('overlay:pin', comp),
  toggleOverlay: () => ipcRenderer.invoke('overlay:toggle'),
  resizeOverlay: (width, height) => ipcRenderer.invoke('overlay:resize', { width, height }),
  showMainWindow: () => ipcRenderer.invoke('overlay:showMain'),
  setOverlayClickThrough: (locked) => ipcRenderer.invoke('overlay:setClickThrough', locked),
  setOverlayOpacity: (opacity) => ipcRenderer.invoke('overlay:setOpacity', opacity),
  getOverlayState: () => ipcRenderer.invoke('overlay:state'),

  // Augment OCR overlay
  scanAugments: () => ipcRenderer.invoke('augment:scanNow'),
  hideAugmentOverlay: () => ipcRenderer.invoke('augment:hide'),
  getAugmentResults: () => ipcRenderer.invoke('augment:getResults'),
  getAutoAugmentScan: () => ipcRenderer.invoke('augment:getAutoScan'),
  setAutoAugmentScan: (enabled) => ipcRenderer.invoke('augment:setAutoScan', enabled),
  checkForUpdates: () => ipcRenderer.invoke('updater:check'),
  installUpdate: (downloadUrl) => ipcRenderer.invoke('updater:install', downloadUrl),

  onAugmentResults: (cb) => {
    const handler = (_, data) => cb(data);
    ipcRenderer.on('augment:results', handler);
    return () => ipcRenderer.removeListener('augment:results', handler);
  },

  onMetaUpdated: (cb) => {
    const handler = (_, data) => cb(data);
    ipcRenderer.on('meta:updated', handler);
    return () => ipcRenderer.removeListener('meta:updated', handler);
  },
  onPinnedUpdated: (cb) => {
    const handler = (_, data) => cb(data);
    ipcRenderer.on('overlay:pinnedUpdated', handler);
    return () => ipcRenderer.removeListener('overlay:pinnedUpdated', handler);
  },
  onOverlayStateChanged: (cb) => {
    const handler = (_, data) => cb(data);
    ipcRenderer.on('overlay:stateChanged', handler);
    return () => ipcRenderer.removeListener('overlay:stateChanged', handler);
  },
});
