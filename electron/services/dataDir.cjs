// electron/services/dataDir.cjs
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

function getCacheDir() {
  if (process.env.TFT_NEXUS_DATA_DIR) {
    return process.env.TFT_NEXUS_DATA_DIR;
  }
  if (__dirname.includes('app.asar')) {
    const base = process.env.LOCALAPPDATA || process.env.APPDATA || os.tmpdir();
    return path.join(base, 'BrickComp', 'cache');
  }
  return path.resolve(__dirname, '..', '..', 'cache');
}

function ensureCacheDir() {
  const dir = getCacheDir();
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

module.exports = { getCacheDir, ensureCacheDir };
