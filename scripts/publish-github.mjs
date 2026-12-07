#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const PKG = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf8'));

function parseArgs(argv) {
  const opts = {
    dryRun: false,
    repo: 'Glmstar746383/BrickComp',
    tag: `v${PKG.version || '1.0.0'}`,
    branch: 'main',
    releaseDir: 'd:\\build ap\\BrickComp\\releases',
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dry-run') opts.dryRun = true;
    else if (a === '--repo' && argv[i + 1]) opts.repo = argv[++i];
    else if (a === '--tag' && argv[i + 1]) opts.tag = argv[++i];
    else if (a === '--branch' && argv[i + 1]) opts.branch = argv[++i];
    else if (a === '--release-dir' && argv[i + 1]) opts.releaseDir = argv[++i];
  }
  return opts;
}

const IGNORED_DIRS = new Set(['.git', 'node_modules', 'dist', 'cache', 'release', 'target']);
const IGNORED_EXTS = new Set(['.exe', '.dll', '.zip', '.log']);

function collectSourceFiles(dir, relPrefix = '', out = []) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const ent of entries) {
    const abs = path.join(dir, ent.name);
    const rel = relPrefix ? `${relPrefix}/${ent.name}` : ent.name;
    if (ent.isDirectory()) {
      if (IGNORED_DIRS.has(ent.name)) continue;
      if (rel === 'src-tauri/target') continue;
      collectSourceFiles(abs, rel, out);
    } else if (ent.isFile()) {
      const ext = path.extname(ent.name).toLowerCase();
      if (IGNORED_EXTS.has(ext)) continue;
      if (/^smoke-.*\.png$/i.test(ent.name)) continue;
      if (ent.name === '.DS_Store' || ent.name === 'Thumbs.db') continue;
      out.push({ abs, rel, size: fs.statSync(abs).size });
    }
  }
  return out;
}

async function ghApi(urlPath, token, init = {}) {
  const url = urlPath.startsWith('http') ? urlPath : `https://api.github.com${urlPath}`;
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'BrickComp-Publisher/1.0',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(init.headers || {}),
    },
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text };
  }
  return { ok: res.ok, status: res.status, json, text };
}

async function runPool(items, concurrency, worker) {
  let idx = 0;
  const results = new Array(items.length);
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (idx < items.length) {
      const cur = idx++;
      results[cur] = await worker(items[cur], cur);
    }
  });
  await Promise.all(runners);
  return results;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const files = collectSourceFiles(REPO_ROOT).sort((a, b) => a.rel.localeCompare(b.rel));
  const totalBytes = files.reduce((s, f) => s + f.size, 0);

  const ver = PKG.version || '1.0.0';
  const expectedAssets = [
    path.join(opts.releaseDir, `BrickComp-Setup-${ver}.exe`),
    path.join(opts.releaseDir, `BrickComp-Portable-${ver}-win64.zip`),
  ];
  const existingAssets = expectedAssets.filter((p) => fs.existsSync(p));

  console.log(`Target repo: https://github.com/${opts.repo}`);
  console.log(`Tag: ${opts.tag} | Branch: ${opts.branch}`);
  console.log(`Source files: ${files.length} (${(totalBytes / 1024).toFixed(1)} KB)`);
  console.log(`Release assets found (${existingAssets.length}/${expectedAssets.length}):`);
  for (const p of existingAssets) {
    console.log(`  - ${path.basename(p)} (${(fs.statSync(p).size / (1024 * 1024)).toFixed(2)} MB)`);
  }

  if (opts.dryRun) {
    console.log('DRY_RUN_OK: Source tree and release assets verified locally.');
    return;
  }

  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
  if (!token) {
    console.error('Missing GITHUB_TOKEN / GH_TOKEN environment variable (Personal Access Token with repo contents:write).');
    process.exit(1);
  }
  if (existingAssets.length === 0) {
    console.error(`No release assets found in ${opts.releaseDir}. Run scripts/build-installer.ps1 first.`);
    process.exit(1);
  }

  const base = `/repos/${opts.repo}`;
  // Check whether repo has an initial commit on branch
  let refRes = await ghApi(`${base}/git/ref/heads/${opts.branch}`, token);
  if (refRes.status === 404 || refRes.status === 409) {
    console.log('Repository is empty; bootstrapping initial README.md commit...');
    const readmeBuf = fs.readFileSync(path.join(REPO_ROOT, 'README.md'));
    const putRes = await ghApi(`${base}/contents/README.md`, token, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: 'chore: initialize BrickComp repository',
        content: readmeBuf.toString('base64'),
        branch: opts.branch,
      }),
    });
    if (!putRes.ok) {
      throw new Error(`Bootstrap commit failed HTTP ${putRes.status}: ${putRes.text}`);
    }
    refRes = await ghApi(`${base}/git/ref/heads/${opts.branch}`, token);
  }
  if (!refRes.ok) {
    throw new Error(`Failed reading branch ${opts.branch}: HTTP ${refRes.status} ${refRes.text}`);
  }

  const parentCommitSha = refRes.json.object.sha;
  console.log(`Parent commit on ${opts.branch}: ${parentCommitSha}`);

  console.log(`Uploading ${files.length} source blobs...`);
  const treeItems = await runPool(files, 8, async (file, i) => {
    const content = fs.readFileSync(file.abs).toString('base64');
    const blobRes = await ghApi(`${base}/git/blobs`, token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content, encoding: 'base64' }),
    });
    if (!blobRes.ok) {
      throw new Error(`Blob upload failed for ${file.rel}: HTTP ${blobRes.status} ${blobRes.text}`);
    }
    if ((i + 1) % 25 === 0 || i + 1 === files.length) {
      console.log(`  Uploaded ${i + 1}/${files.length} blobs`);
    }
    return {
      path: file.rel,
      mode: '100644',
      type: 'blob',
      sha: blobRes.json.sha,
    };
  });

  const treeRes = await ghApi(`${base}/git/trees`, token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ tree: treeItems }),
  });
  if (!treeRes.ok) throw new Error(`Create tree failed: HTTP ${treeRes.status} ${treeRes.text}`);

  const commitRes = await ghApi(`${base}/git/commits`, token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: `release: BrickComp ${opts.tag} (Set 19 Prismatic Tour + Auto-Updater)`,
      tree: treeRes.json.sha,
      parents: [parentCommitSha],
    }),
  });
  if (!commitRes.ok) throw new Error(`Create commit failed: HTTP ${commitRes.status} ${commitRes.text}`);

  const updateRefRes = await ghApi(`${base}/git/refs/heads/${opts.branch}`, token, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sha: commitRes.json.sha, force: false }),
  });
  if (!updateRefRes.ok) throw new Error(`Update branch failed: HTTP ${updateRefRes.status} ${updateRefRes.text}`);
  console.log(`Source pushed to ${opts.branch}: ${commitRes.json.sha}`);

  // Create or get release for tag
  let relRes = await ghApi(`${base}/releases/tags/${encodeURIComponent(opts.tag)}`, token);
  const releaseBody = [
    `## BrickComp ${opts.tag} — TFT Mùa 19: Nhạc Hội Muôn Màu (Prismatic Tour)`,
    '',
    '### Cài đặt & Cập nhật đè phiên bản cũ',
    `- Tải **\`BrickComp-Setup-${ver}.exe\`** và chạy trực tiếp. Khi nâng cấp từ bản cũ lên bản mới, **không cần gỡ bản cũ** — bộ cài sẽ tự đóng app đang chạy, ghi đè tệp chương trình mới và giữ nguyên cấu hình/nhật ký của bạn.`,
    `- Hoặc tải **\`BrickComp-Portable-${ver}-win64.zip\`** nếu muốn giải nén chạy ngay.`,
    '',
    '### Điểm mới nổi bật',
    '- Giao diện **VIP Concert Backstage Pass** chủ đề Set 19 + bảng xếp hạng Accordion mật độ cao kiểu MetaTFT.',
    '- Việt hóa đầy đủ Mốc Lên Cấp & Lối Chơi Chuẩn, Lõi Công Nghệ (98.7% đủ icon + mô tả, nội suy đầy đủ chỉ số `@Var@`) và 50 Tộc/Hệ Mùa 19.',
    '- Overlay phóng to/thu nhỏ theo tỷ lệ, chỉnh độ mờ, hiện bể tướng trong Shop, giữ `Alt` xem thông tin tướng/tộc hệ (app chính chỉ cần rê chuột).',
    '- Tích hợp kiểm tra & tải cập nhật tự động từ GitHub Releases ngay trong tab **An Toàn & Nguồn**.',
  ].join('\n');

  if (relRes.status === 404) {
    relRes = await ghApi(`${base}/releases`, token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tag_name: opts.tag,
        target_commitish: opts.branch,
        name: `BrickComp ${opts.tag}`,
        body: releaseBody,
        draft: false,
        prerelease: false,
      }),
    });
    if (!relRes.ok) throw new Error(`Create release failed: HTTP ${relRes.status} ${relRes.text}`);
  } else if (relRes.ok) {
    relRes = await ghApi(`${base}/releases/${relRes.json.id}`, token, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        target_commitish: opts.branch,
        name: `BrickComp ${opts.tag}`,
        body: releaseBody,
      }),
    });
    if (!relRes.ok) throw new Error(`Update release failed: HTTP ${relRes.status} ${relRes.text}`);
  } else {
    throw new Error(`Get release failed: HTTP ${relRes.status} ${relRes.text}`);
  }

  const releaseId = relRes.json.id;
  const uploadBase = String(relRes.json.upload_url).replace(/\{.*$/, '');
  const oldAssets = Array.isArray(relRes.json.assets) ? relRes.json.assets : [];

  for (const filePath of existingAssets) {
    const fileName = path.basename(filePath);
    const dup = oldAssets.find((a) => a.name === fileName);
    if (dup) {
      await ghApi(`${base}/releases/assets/${dup.id}`, token, { method: 'DELETE' });
    }
    const buf = fs.readFileSync(filePath);
    const upUrl = `${uploadBase}?name=${encodeURIComponent(fileName)}`;
    const upRes = await fetch(upUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/octet-stream',
        'User-Agent': 'BrickComp-Publisher/1.0',
      },
      body: buf,
    });
    if (!upRes.ok) {
      throw new Error(`Upload asset ${fileName} failed: HTTP ${upRes.status} ${await upRes.text()}`);
    }
    console.log(`Uploaded release asset: ${fileName}`);
  }

  console.log(`PUBLISH_OK: ${relRes.json.html_url}`);
}

main().catch((err) => {
  console.error('PUBLISH_FAILED:', err.message);
  process.exit(1);
});
