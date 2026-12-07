// electron/services/localApiServer.cjs
'use strict';

const http = require('node:http');
const { URL } = require('node:url');
const { aggregator, enrichCompDetails } = require('./metaAggregator.cjs');
const { getComplianceAudit, sanitizeForInGameOverlay } = require('./riotCompliance.cjs');
const { fetchMetaTftCompDetails, lookupProfileByRiotId } = require('./sources/metaTft.cjs');
const {
  getLiveGameStatus,
  readJournal,
  addJournalEntry,
  deleteJournalEntry,
} = require('./riotClient.cjs');

let server = null;
let pinnedComp = null;

function setPinnedComp(comp) {
  pinnedComp = comp || null;
  return pinnedComp;
}

function getPinnedComp() {
  return pinnedComp;
}

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 2 * 1024 * 1024) {
        reject(new Error('Body too large'));
      }
    });
    req.on('end', () => {
      if (!raw.trim()) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function startLocalApiServer(port = 47821) {
  if (server) return Promise.resolve({ port });

  return new Promise((resolve, reject) => {
    server = http.createServer(async (req, res) => {
      if (req.method === 'OPTIONS') {
        res.writeHead(204, {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type',
        });
        return res.end();
      }

      try {
        const u = new URL(req.url || '/', `http://127.0.0.1:${port}`);
        const pathname = u.pathname;

        if (pathname === '/api/meta' && req.method === 'GET') {
          const snap = await aggregator.getSnapshot();
          const overlay = u.searchParams.get('overlay') === '1';
          return sendJson(res, 200, overlay ? sanitizeForInGameOverlay(snap) : snap);
        }

        if (pathname === '/api/sync' && req.method === 'POST') {
          const snap = await aggregator.syncNow();
          return sendJson(res, 200, snap);
        }

        if (pathname === '/api/comp-details' && req.method === 'GET') {
          const cluster = u.searchParams.get('cluster') || '';
          const clusterGroup = u.searchParams.get('clusterGroup') || '';
          const details = await fetchMetaTftCompDetails(cluster, clusterGroup);
          const snap = await aggregator.getSnapshot().catch(() => null);
          return sendJson(res, 200, enrichCompDetails(details, snap));
        }

        if (pathname === '/api/live-game' && req.method === 'GET') {
          const live = await getLiveGameStatus();
          return sendJson(res, 200, live);
        }

        if (pathname === '/api/compliance' && req.method === 'GET') {
          return sendJson(res, 200, getComplianceAudit());
        }

        if (pathname === '/api/profile' && req.method === 'GET') {
          const region = u.searchParams.get('region') || 'VN2';
          const name = u.searchParams.get('name') || '';
          const tag = u.searchParams.get('tag') || '';
          const data = await lookupProfileByRiotId(region, name, tag);
          return sendJson(res, 200, data);
        }

        if (pathname === '/api/journal' && req.method === 'GET') {
          return sendJson(res, 200, { entries: readJournal() });
        }

        if (pathname === '/api/journal' && req.method === 'POST') {
          const body = await readJsonBody(req);
          const result = addJournalEntry(body);
          return sendJson(res, 201, result);
        }

        if (pathname === '/api/journal' && req.method === 'DELETE') {
          const id = u.searchParams.get('id') || '';
          return sendJson(res, 200, { entries: deleteJournalEntry(id) });
        }

        if (pathname === '/api/pinned' && req.method === 'GET') {
          return sendJson(res, 200, sanitizeForInGameOverlay({ pinnedComp }));
        }

        if (pathname === '/api/pinned' && req.method === 'POST') {
          const body = await readJsonBody(req);
          setPinnedComp(body.comp || null);
          return sendJson(res, 200, sanitizeForInGameOverlay({ pinnedComp }));
        }

        return sendJson(res, 404, { error: 'Not found' });
      } catch (err) {
        return sendJson(res, 500, { error: err.message || 'Internal error' });
      }
    });

    server.on('error', (err) => {
      if (err && err.code === 'EADDRINUSE' && port !== 0) {
        server.listen(0, '127.0.0.1', () => {
          const addr = server.address();
          resolve({ port: typeof addr === 'object' && addr ? addr.port : 0 });
        });
        return;
      }
      reject(err);
    });
    server.listen(port, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ port: typeof addr === 'object' && addr ? addr.port : port });
    });
  });
}

function stopLocalApiServer() {
  if (!server) return Promise.resolve();
  return new Promise((resolve) => {
    server.close(() => {
      server = null;
      resolve();
    });
  });
}

module.exports = {
  startLocalApiServer,
  stopLocalApiServer,
  setPinnedComp,
  getPinnedComp,
};
