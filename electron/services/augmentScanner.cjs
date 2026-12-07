// electron/services/augmentScanner.cjs
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');

function stripDiacritics(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function bigrams(s) {
  const clean = s.replace(/\s+/g, '');
  const set = [];
  for (let i = 0; i < clean.length - 1; i++) {
    set.push(clean.slice(i, i + 2));
  }
  return set;
}

function diceSimilarity(a, b) {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const bgA = bigrams(a);
  const bgB = bigrams(b);
  if (!bgA.length || !bgB.length) return 0;
  const map = new Map();
  for (const x of bgA) map.set(x, (map.get(x) || 0) + 1);
  let hits = 0;
  for (const y of bgB) {
    const c = map.get(y) || 0;
    if (c > 0) {
      hits++;
      map.set(y, c - 1);
    }
  }
  return (2 * hits) / (bgA.length + bgB.length);
}

function levenshteinRatio(a, b) {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const la = a.length;
  const lb = b.length;
  if (Math.abs(la - lb) > Math.max(la, lb) * 0.6) return 0;
  const dp = Array.from({ length: lb + 1 }, (_, j) => j);
  for (let i = 1; i <= la; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= lb; j++) {
      const tmp = dp[j];
      dp[j] = a[i - 1] === b[j - 1] ? prev : 1 + Math.min(prev, dp[j], dp[j - 1]);
      prev = tmp;
    }
  }
  return 1 - dp[lb] / Math.max(la, lb);
}

function scoreCandidate(normOcr, ocrTokens, candidateText) {
  const normName = stripDiacritics(candidateText);
  if (!normName) return 0;
  if (normOcr.includes(normName) || normName.includes(normOcr)) {
    return 0.95 + Math.min(0.05, normName.length / 200);
  }
  const nameTokens = normName.split(' ').filter((w) => w.length >= 2);
  const tokenHits = nameTokens.filter((nt) =>
    ocrTokens.some((ot) => ot === nt || levenshteinRatio(ot, nt) >= 0.65 || diceSimilarity(ot, nt) >= 0.6)
  ).length;
  const tokenRatio = nameTokens.length > 0 ? tokenHits / nameTokens.length : 0;
  const dice = diceSimilarity(normOcr, normName);
  const lev = levenshteinRatio(normOcr.replace(/\s+/g, ''), normName.replace(/\s+/g, ''));
  return tokenRatio * 0.45 + dice * 0.30 + lev * 0.25;
}

function matchAugmentName(ocrText, augments) {
  const normOcr = stripDiacritics(ocrText);
  if (!normOcr || normOcr.length < 3 || !Array.isArray(augments) || augments.length === 0) {
    return null;
  }

  const ocrTokens = normOcr.split(' ').filter((w) => w.length >= 2);
  let best = null;
  let bestScore = 0;

  for (const aug of augments) {
    const candidates = [aug.name, aug.enName, ...(Array.isArray(aug.aliases) ? aug.aliases : [])].filter(Boolean);
    let score = 0;
    for (const cand of candidates) {
      const s = scoreCandidate(normOcr, ocrTokens, cand);
      if (s > score) score = s;
    }
    if (score > bestScore) {
      bestScore = score;
      best = aug;
    }
  }

  if (best && bestScore >= 0.40) {
    return {
      matchedName: best.name,
      rank: best.rank || 'B',
      source: best.source || 'Live',
      score: Number(bestScore.toFixed(2)),
    };
  }
  return null;
}

function getOcrScriptPath() {
  const unpacked = path.resolve(__dirname, 'ocr-winrt.ps1').replace('app.asar', 'app.asar.unpacked');
  if (fs.existsSync(unpacked)) return unpacked;
  return path.resolve(__dirname, 'ocr-winrt.ps1');
}

let worker = null;
let workerReady = false;
let lineBuffer = '';
let pendingQueue = [];

function resetWorker() {
  if (worker) {
    try {
      worker.kill();
    } catch {
      // Ignore
    }
  }
  worker = null;
  workerReady = false;
  lineBuffer = '';
  while (pendingQueue.length > 0) {
    const item = pendingQueue.shift();
    item.reject(new Error('OCR worker reset'));
  }
}

function ensureWorker() {
  if (worker && !worker.killed) return worker;
  const scriptPath = getOcrScriptPath();
  worker = spawn(
    'powershell.exe',
    ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', scriptPath],
    { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true }
  );

  worker.stdout.setEncoding('utf8');
  worker.stdout.on('data', (chunk) => {
    lineBuffer += chunk;
    let idx;
    while ((idx = lineBuffer.indexOf('\n')) !== -1) {
      const line = lineBuffer.slice(0, idx).trim();
      lineBuffer = lineBuffer.slice(idx + 1);
      if (!line) continue;
      if (line === 'READY') {
        workerReady = true;
        continue;
      }
      if (line.startsWith('ERR ')) {
        resetWorker();
        break;
      }
      const next = pendingQueue.shift();
      if (next) {
        try {
          const parsed = JSON.parse(line);
          next.resolve(Array.isArray(parsed) ? parsed : ['', '', '']);
        } catch {
          next.resolve(['', '', '']);
        }
      }
    }
  });

  worker.on('exit', () => {
    worker = null;
    workerReady = false;
    while (pendingQueue.length > 0) {
      pendingQueue.shift().resolve(['', '', '']);
    }
  });

  return worker;
}

function runWinRtOcr() {
  return new Promise((resolve, reject) => {
    const proc = ensureWorker();
    const timer = setTimeout(() => {
      const i = pendingQueue.findIndex((p) => p.resolve === resolve);
      if (i !== -1) pendingQueue.splice(i, 1);
      resolve(['', '', '']);
    }, 6000);

    pendingQueue.push({
      resolve: (arr) => {
        clearTimeout(timer);
        resolve(arr);
      },
      reject: (err) => {
        clearTimeout(timer);
        reject(err);
      },
    });

    const sendScan = () => {
      try {
        proc.stdin.write('SCAN\n');
      } catch {
        resolve(['', '', '']);
      }
    };

    if (workerReady) {
      sendScan();
    } else {
      setTimeout(sendScan, 350);
    }
  });
}

let scanning = false;

async function scanAugmentsOnScreen(augments) {
  if (scanning) return null;
  scanning = true;
  try {
    const texts = await runWinRtOcr();
    return [0, 1, 2].map((slot) => {
      const detectedText = String(texts[slot] || '').trim();
      const match = matchAugmentName(detectedText, augments);
      return {
        slot,
        detectedText,
        matchedName: match?.matchedName || null,
        rank: match?.rank || null,
        source: match?.source || null,
      };
    });
  } finally {
    scanning = false;
  }
}

function shutdownScanner() {
  if (worker && !worker.killed) {
    try {
      worker.stdin.write('QUIT\n');
    } catch {
      // Ignore
    }
  }
  resetWorker();
}

module.exports = {
  stripDiacritics,
  matchAugmentName,
  scanAugmentsOnScreen,
  shutdownScanner,
};
