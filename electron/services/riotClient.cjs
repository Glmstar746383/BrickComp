// electron/services/riotClient.cjs
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const https = require('node:https');

const { getCacheDir, ensureCacheDir } = require('./dataDir.cjs');

const CACHE_DIR = getCacheDir();
const JOURNAL_FILE = path.join(CACHE_DIR, 'match-journal.json');

function detectLeagueClientLockfile() {
  const candidates = [
    'C:\\Riot Games\\League of Legends\\lockfile',
    'D:\\Riot Games\\League of Legends\\lockfile',
    'E:\\Riot Games\\League of Legends\\lockfile',
    path.join(process.env.LOCALAPPDATA || '', 'Riot Games', 'League of Legends', 'lockfile'),
  ];
  for (const p of candidates) {
    try {
      if (p && fs.existsSync(p)) {
        return { running: true, path: p };
      }
    } catch {
      // Ignore permission error
    }
  }
  return { running: false, path: null };
}

function fetchLoopbackLiveClientData() {
  return new Promise((resolve) => {
    const req = https.request(
      {
        hostname: '127.0.0.1',
        port: 2999,
        path: '/liveclientdata/allgamedata',
        method: 'GET',
        rejectUnauthorized: false, // Riot Live Client API uses a local self-signed cert on 127.0.0.1
        timeout: 1800,
      },
      (res) => {
        let body = '';
        res.on('data', (chunk) => {
          body += chunk;
        });
        res.on('end', () => {
          if (res.statusCode !== 200) {
            resolve({ inGame: false, statusCode: res.statusCode });
            return;
          }
          try {
            const json = JSON.parse(body);
            resolve({
              inGame: true,
              gameMode: json?.gameData?.gameMode || 'TFT',
              gameTime: Math.round(Number(json?.gameData?.gameTime || 0)),
              mapName: json?.gameData?.mapName || '',
              activePlayerName: json?.activePlayer?.summonerName || '',
              playerCount: Array.isArray(json?.allPlayers) ? json.allPlayers.length : 0,
              players: Array.isArray(json?.allPlayers)
                ? json.allPlayers.map((p) => ({
                    summonerName: p.summonerName,
                    team: p.team,
                    isDead: Boolean(p.isDead),
                    level: Number(p.level || 1),
                  }))
                : [],
            });
          } catch {
            resolve({ inGame: false });
          }
        });
      }
    );

    req.on('timeout', () => {
      req.destroy();
      resolve({ inGame: false });
    });
    req.on('error', () => {
      resolve({ inGame: false });
    });
    req.end();
  });
}

function fetchLcuCurrentRiotId(lockPath) {
  return new Promise((resolve) => {
    if (!lockPath) {
      resolve(null);
      return;
    }
    let parts = [];
    try {
      const raw = fs.readFileSync(lockPath, 'utf8').trim();
      parts = raw.split(':');
    } catch {
      resolve(null);
      return;
    }
    const port = Number(parts[2] || 0);
    const password = parts[3] || '';
    if (!port || !password) {
      resolve(null);
      return;
    }
    const auth = Buffer.from(`riot:${password}`).toString('base64');
    const req = https.request(
      {
        hostname: '127.0.0.1',
        port,
        path: '/lol-summoner/v1/current-summoner',
        method: 'GET',
        headers: { Authorization: `Basic ${auth}` },
        rejectUnauthorized: false,
        timeout: 1200,
      },
      (res) => {
        let body = '';
        res.on('data', (c) => {
          body += c;
        });
        res.on('end', () => {
          if (res.statusCode !== 200) {
            resolve(null);
            return;
          }
          try {
            const j = JSON.parse(body);
            if (j?.gameName && j?.tagLine) {
              resolve(`${j.gameName}#${j.tagLine}`);
            } else {
              resolve(null);
            }
          } catch {
            resolve(null);
          }
        });
      }
    );
    req.on('timeout', () => {
      req.destroy();
      resolve(null);
    });
    req.on('error', () => resolve(null));
    req.end();
  });
}

async function getLiveGameStatus() {
  const lock = detectLeagueClientLockfile();
  const [live, clientRiotId] = await Promise.all([
    fetchLoopbackLiveClientData(),
    fetchLcuCurrentRiotId(lock.path),
  ]);
  return {
    checkedAt: new Date().toISOString(),
    clientRunning: lock.running || live.inGame,
    inGame: Boolean(live.inGame),
    gameMode: live.gameMode || null,
    gameTime: live.gameTime || 0,
    activePlayerName: live.activePlayerName || null,
    clientRiotId: clientRiotId || null,
    players: live.players || [],
    mode: 'READ_ONLY_OFFICIAL_LOOPBACK',
  };
}

function readJournal() {
  try {
    if (!fs.existsSync(JOURNAL_FILE)) return [];
    const data = JSON.parse(fs.readFileSync(JOURNAL_FILE, 'utf8'));
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

function writeJournal(entries) {
  ensureCacheDir();
  fs.writeFileSync(JOURNAL_FILE, JSON.stringify(entries, null, 2), 'utf8');
}

function addJournalEntry(entry) {
  const list = readJournal();
  const item = {
    id: `m-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    createdAt: new Date().toISOString(),
    placement: Math.max(1, Math.min(8, Number(entry.placement || 4))),
    compName: String(entry.compName || 'Custom Comp').trim(),
    patch: String(entry.patch || 'Live').trim(),
    lpDelta: Number(entry.lpDelta || 0),
    notes: String(entry.notes || '').trim(),
  };
  list.unshift(item);
  writeJournal(list);
  return { item, entries: list };
}

function deleteJournalEntry(id) {
  const list = readJournal().filter((e) => e.id !== id);
  writeJournal(list);
  return list;
}

module.exports = {
  getLiveGameStatus,
  readJournal,
  addJournalEntry,
  deleteJournalEntry,
};
