import React, { useState } from 'react';
import { Award, Check, Copy, Download, Flame, Sparkles, Ticket } from 'lucide-react';
import type { Lang } from '../i18n';
import type {
  AnalyzedMatch,
  EarnedBrickTitle,
  EarnedMetaTag,
  PlayerAnalyticsSummary,
} from '../types';

interface BackstageReportCardProps {
  summary: PlayerAnalyticsSummary;
  focusMatch?: AnalyzedMatch | null;
  lang: Lang;
}

const TONE_PALETTE: Record<string, { bg: string; border: string; text: string }> = {
  gold: { bg: 'rgba(255, 214, 10, 0.14)', border: 'rgba(255, 214, 10, 0.55)', text: '#ffd60a' },
  danger: { bg: 'rgba(239, 68, 68, 0.15)', border: 'rgba(239, 68, 68, 0.55)', text: '#fca5a5' },
  cyan: { bg: 'rgba(0, 245, 212, 0.14)', border: 'rgba(0, 245, 212, 0.5)', text: '#00f5d4' },
  pink: { bg: 'rgba(255, 42, 133, 0.16)', border: 'rgba(255, 42, 133, 0.55)', text: '#ff7eb6' },
  purple: { bg: 'rgba(168, 85, 247, 0.16)', border: 'rgba(168, 85, 247, 0.55)', text: '#d8b4fe' },
  green: { bg: 'rgba(34, 197, 94, 0.15)', border: 'rgba(34, 197, 94, 0.5)', text: '#4ade80' },
  orange: { bg: 'rgba(249, 115, 22, 0.16)', border: 'rgba(249, 115, 22, 0.55)', text: '#fdba74' },
  sky: { bg: 'rgba(56, 189, 248, 0.16)', border: 'rgba(56, 189, 248, 0.55)', text: '#7dd3fc' },
  red: { bg: 'rgba(239, 68, 68, 0.15)', border: 'rgba(239, 68, 68, 0.55)', text: '#fca5a5' },
};

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines = 2
): number {
  const words = String(text || '').split(/\s+/);
  let line = '';
  let lines = 0;
  let curY = y;
  for (let i = 0; i < words.length; i++) {
    const test = line ? `${line} ${words[i]}` : words[i];
    if (ctx.measureText(test).width > maxWidth && line) {
      lines++;
      if (lines >= maxLines) {
        ctx.fillText(line.slice(0, Math.max(0, line.length - 1)) + '…', x, curY);
        return curY + lineHeight;
      }
      ctx.fillText(line, x, curY);
      line = words[i];
      curY += lineHeight;
    } else {
      line = test;
    }
  }
  if (line) {
    ctx.fillText(line, x, curY);
    curY += lineHeight;
  }
  return curY;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

async function renderReportToBlob(
  summary: PlayerAnalyticsSummary,
  focusMatch: AnalyzedMatch | null | undefined,
  ratio: '1:1' | '9:16',
  lang: Lang
): Promise<Blob> {
  const W = 1080;
  const H = ratio === '1:1' ? 1080 : 1560;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  // Background
  const bgGrad = ctx.createLinearGradient(0, 0, W, H);
  bgGrad.addColorStop(0, '#0D0B14');
  bgGrad.addColorStop(0.55, '#161324');
  bgGrad.addColorStop(1, '#0F0D1A');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  // Prismatic top ribbon
  const foil = ctx.createLinearGradient(44, 0, W - 44, 0);
  foil.addColorStop(0, '#FF2A85');
  foil.addColorStop(0.5, '#FFD60A');
  foil.addColorStop(1, '#00F5D4');
  ctx.fillStyle = foil;
  drawRoundedRect(ctx, 44, 36, W - 88, 12, 6);
  ctx.fill();

  // Ticket outer frame
  ctx.strokeStyle = 'rgba(255, 214, 10, 0.35)';
  ctx.lineWidth = 3;
  drawRoundedRect(ctx, 44, 36, W - 88, H - 72, 24);
  ctx.stroke();

  // Header brand
  ctx.fillStyle = '#00F5D4';
  ctx.font = 'bold 26px "Segoe UI", sans-serif';
  ctx.fillText('BRICKCOMP • VIP BACKSTAGE PASS', 84, 96);

  ctx.fillStyle = '#94A3B8';
  ctx.font = '600 22px "Segoe UI", sans-serif';
  ctx.fillText(
    focusMatch
      ? lang === 'vi'
        ? `BIÊN BẢN TRẬN ĐẤU (${focusMatch.queueLabel} • ${focusMatch.stageLabel})`
        : `MATCH REPORT (${focusMatch.queueLabel} • ${focusMatch.stageLabel})`
      : lang === 'vi'
        ? `CUỐNG VÉ TỔNG KẾT (${summary.totalGames} TRẬN GẦN NHẤT)`
        : `BACKSTAGE SUMMARY (${summary.totalGames} RECENT GAMES)`,
    84,
    134
  );

  // Riot ID & Rank
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 46px "Segoe UI", sans-serif';
  ctx.fillText(summary.riotId || 'Riot Player', 84, 204);

  ctx.fillStyle = '#FFD60A';
  ctx.font = 'bold 28px "Segoe UI", sans-serif';
  ctx.fillText(`${summary.rankText}  •  ${summary.region}`, 84, 248);

  // Dashed ticket divider
  ctx.save();
  ctx.setLineDash([12, 10]);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(74, 282);
  ctx.lineTo(W - 74, 282);
  ctx.stroke();
  ctx.restore();

  // Brick Meter block
  const meterScore = focusMatch ? focusMatch.brickScore : summary.brickScore;
  ctx.fillStyle = '#1E1A31';
  drawRoundedRect(ctx, 84, 310, W - 168, 165, 18);
  ctx.fill();

  ctx.fillStyle = '#CBD5E1';
  ctx.font = 'bold 24px "Segoe UI", sans-serif';
  ctx.fillText(lang === 'vi' ? 'CHỈ SỐ ĐỘ GẠCH (BRICK METER)' : 'BRICK METER INDEX', 114, 354);

  ctx.fillStyle = meterScore >= 70 ? '#FF2A85' : meterScore >= 45 ? '#FFD60A' : '#00F5D4';
  ctx.font = '900 54px "Segoe UI", sans-serif';
  ctx.fillText(`${meterScore}%`, W - 260, 368);

  // Progress bar background
  ctx.fillStyle = '#0D0B14';
  drawRoundedRect(ctx, 114, 384, W - 228, 26, 13);
  ctx.fill();

  const barGrad = ctx.createLinearGradient(114, 0, W - 114, 0);
  barGrad.addColorStop(0, '#00F5D4');
  barGrad.addColorStop(0.5, '#FFD60A');
  barGrad.addColorStop(1, '#FF2A85');
  ctx.fillStyle = barGrad;
  const fillW = Math.max(26, ((W - 228) * meterScore) / 100);
  drawRoundedRect(ctx, 114, 384, fillW, 26, 13);
  ctx.fill();

  ctx.fillStyle = '#E2E8F0';
  ctx.font = '600 22px "Segoe UI", sans-serif';
  const verdict = summary.brickTier.verdict;
  wrapCanvasText(ctx, `${summary.brickTier.label} — ${verdict}`, 114, 448, W - 228, 28, 1);

  // Key stats row
  const statBoxes = focusMatch
    ? [
        [lang === 'vi' ? 'THỨ HẠNG' : 'PLACE', `#${focusMatch.placement}`],
        [lang === 'vi' ? 'CẤP / VÀNG' : 'LVL / GOLD', `Lv.${focusMatch.level} / ${focusMatch.goldLeft ?? '?'}g`],
        [lang === 'vi' ? 'KẾT LIỄU' : 'ELIMS', `${focusMatch.playersEliminated}`],
      ]
    : [
        [lang === 'vi' ? 'HẠNG TB' : 'AVG PLACE', `${summary.avgPlace.toFixed(2)}`],
        ['TOP 4', `${summary.top4Rate}%`],
        [lang === 'vi' ? 'TỶ LỆ THẮNG' : 'WIN RATE', `${summary.winRate}%`],
      ];

  const boxW = (W - 168 - 32) / 3;
  statBoxes.forEach(([label, val], idx) => {
    const bx = 84 + idx * (boxW + 16);
    ctx.fillStyle = '#1C182D';
    drawRoundedRect(ctx, bx, 498, boxW, 112, 14);
    ctx.fill();
    ctx.fillStyle = '#94A3B8';
    ctx.font = 'bold 20px "Segoe UI", sans-serif';
    ctx.fillText(label, bx + 22, 536);
    ctx.fillStyle = '#FFD60A';
    ctx.font = '800 36px "Segoe UI", sans-serif';
    ctx.fillText(val, bx + 22, 586);
  });

  // Titles section
  const activeTitles: EarnedBrickTitle[] = focusMatch
    ? focusMatch.matchTitles
    : summary.brickTitles;
  const maxTitles = ratio === '1:1' ? 3 : 6;
  ctx.fillStyle = '#FF2A85';
  ctx.font = 'bold 24px "Segoe UI", sans-serif';
  ctx.fillText(
    lang === 'vi' ? 'DANH HIỆU & THẺ ĐÁNH GIÁ BRICKCOMP' : 'BRICKCOMP TITLES & AWARDS',
    84,
    662
  );

  let ty = 688;
  const shownTitles = activeTitles.slice(0, maxTitles);
  if (shownTitles.length === 0) {
    ctx.fillStyle = '#94A3B8';
    ctx.font = '600 22px "Segoe UI", sans-serif';
    ctx.fillText(
      lang === 'vi'
        ? 'Trận đấu cân bằng — Chưa dính danh hiệu gạch nào!'
        : 'Clean game — No brick titles triggered!',
      84,
      ty + 28
    );
    ty += 70;
  } else {
    for (const bt of shownTitles) {
      const cardH = ratio === '1:1' ? 92 : 108;
      ctx.fillStyle = '#1E1A30';
      drawRoundedRect(ctx, 84, ty, W - 168, cardH, 14);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 214, 10, 0.25)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = '#FFD60A';
      ctx.font = '800 24px "Segoe UI", sans-serif';
      const titleLine = bt.count > 1 ? `${bt.name} (x${bt.count})` : bt.name;
      ctx.fillText(titleLine, 108, ty + 36);

      ctx.fillStyle = '#CBD5E1';
      ctx.font = '500 20px "Segoe UI", sans-serif';
      wrapCanvasText(ctx, bt.quote, 108, ty + 68, W - 216, 26, 1);
      ty += cardH + 14;
    }
  }

  // MetaTFT tags row near bottom
  const tags = summary.metaTags.slice(0, 4);
  if (tags.length > 0 && ty + 80 < H - 80) {
    ctx.fillStyle = '#00F5D4';
    ctx.font = 'bold 20px "Segoe UI", sans-serif';
    ctx.fillText(`PLAYER TAGS: ${tags.map((tg) => tg.name).join('  •  ')}`, 84, H - 96);
  }

  ctx.fillStyle = '#64748B';
  ctx.font = '600 18px "Segoe UI", sans-serif';
  ctx.fillText('github.com/Glmstar746383/BrickComp  •  TFT Set 19: Prismatic Tour', 84, H - 58);

  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob || new Blob()), 'image/png');
  });
}

export const BackstageReportCard: React.FC<BackstageReportCardProps> = ({
  summary,
  focusMatch,
  lang,
}) => {
  const [ratio, setRatio] = useState<'1:1' | '9:16'>('1:1');
  const [copiedImg, setCopiedImg] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');

  const activeTitles: EarnedBrickTitle[] = focusMatch
    ? focusMatch.matchTitles
    : summary.brickTitles;
  const meterScore = focusMatch ? focusMatch.brickScore : summary.brickScore;

  const handleCopyImage = async () => {
    setBusy(true);
    setNotice('');
    try {
      const blob = await renderReportToBlob(summary, focusMatch, ratio, lang);
      if (navigator.clipboard && typeof ClipboardItem !== 'undefined') {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        setCopiedImg(true);
        setNotice(lang === 'vi' ? 'Đã copy ảnh PNG vào clipboard — Ctrl+V gửi ngay!' : 'PNG copied to clipboard!');
        setTimeout(() => setCopiedImg(false), 2200);
      } else {
        await handleDownloadImage();
      }
    } catch {
      await handleDownloadImage();
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadImage = async () => {
    setBusy(true);
    try {
      const blob = await renderReportToBlob(summary, focusMatch, ratio, lang);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `BrickComp-${summary.riotId.replace(/[^a-z0-9]/gi, '_')}-${ratio.replace(':', 'x')}.png`;
      a.click();
      URL.revokeObjectURL(url);
      setNotice(lang === 'vi' ? 'Đã tải xuống ảnh PNG!' : 'PNG downloaded!');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      style={{
        background: 'linear-gradient(155deg, #161324 0%, #0D0B14 100%)',
        border: '1px solid rgba(255, 214, 10, 0.35)',
        borderRadius: 14,
        overflow: 'hidden',
        position: 'relative',
      }}
    >
      {/* Top Prismatic Strip */}
      <div
        style={{
          height: 5,
          background: 'linear-gradient(90deg, #FF2A85 0%, #FFD60A 50%, #00F5D4 100%)',
        }}
      />

      <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 14 }}>
        {/* Header + Ratio + Share Buttons */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div
              style={{
                width: 38,
                height: 38,
                borderRadius: 10,
                background: 'linear-gradient(135deg, rgba(255,42,133,0.28), rgba(0,245,212,0.22))',
                border: '1px solid rgba(255,214,10,0.45)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Ticket size={18} color="#FFD60A" />
            </div>
            <div>
              <div style={{ fontSize: 14, fontWeight: 800, color: '#fff', display: 'flex', alignItems: 'center', gap: 6 }}>
                {lang === 'vi' ? 'Cuống Vé Đánh Giá Hậu Trường' : 'VIP Backstage Evaluation Pass'}
                <span style={{ fontSize: 10, padding: '2px 7px', borderRadius: 99, background: 'rgba(0,245,212,0.16)', color: '#00F5D4' }}>
                  PRISMATIC TOUR
                </span>
              </div>
              <div style={{ fontSize: 11.5, color: '#94a3b8' }}>
                {summary.riotId} • {summary.rankText} •{' '}
                {focusMatch
                  ? `${focusMatch.queueLabel} #${focusMatch.placement} (${focusMatch.stageLabel})`
                  : lang === 'vi'
                    ? `${summary.totalGames} trận gần nhất`
                    : `${summary.totalGames} recent games`}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <div style={{ display: 'inline-flex', background: '#0D0B14', borderRadius: 7, padding: 2, border: '1px solid rgba(255,255,255,0.1)' }}>
              {(['1:1', '9:16'] as const).map((r) => (
                <button
                  key={r}
                  onClick={() => setRatio(r)}
                  style={{
                    padding: '4px 9px',
                    borderRadius: 5,
                    border: 'none',
                    background: ratio === r ? 'rgba(255, 214, 10, 0.2)' : 'transparent',
                    color: ratio === r ? '#FFD60A' : '#94a3b8',
                    fontSize: 11,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  {r === '1:1' ? 'Vuông 1:1' : 'Dọc 9:16'}
                </button>
              ))}
            </div>

            <button
              onClick={handleCopyImage}
              disabled={busy}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '6px 12px',
                borderRadius: 7,
                border: 'none',
                background: 'linear-gradient(135deg, #FF2A85, #FFD60A)',
                color: '#0D0B14',
                fontSize: 12,
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              {copiedImg ? <Check size={13} /> : <Copy size={13} />}
              {copiedImg ? (lang === 'vi' ? 'Đã Copy Ảnh!' : 'Copied!') : lang === 'vi' ? 'Share Ảnh (Copy)' : 'Copy Share PNG'}
            </button>

            <button
              onClick={handleDownloadImage}
              disabled={busy}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                padding: '6px 10px',
                borderRadius: 7,
                border: '1px solid rgba(0,245,212,0.45)',
                background: 'rgba(0,245,212,0.12)',
                color: '#00F5D4',
                fontSize: 11.5,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              <Download size={13} /> PNG
            </button>
          </div>
        </div>

        {notice && (
          <div style={{ fontSize: 11.5, color: '#4ade80', fontWeight: 600 }}>{notice}</div>
        )}

        {/* Dashed concert perforation */}
        <div style={{ borderTop: '1px dashed rgba(255,255,255,0.18)' }} />

        {/* Brick Meter (0-100%) */}
        <div style={{ background: '#110F1D', borderRadius: 10, padding: 12, border: '1px solid rgba(255,255,255,0.08)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: '#e2e8f0', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Flame size={14} color={meterScore >= 70 ? '#FF2A85' : '#FFD60A'} />
              {lang === 'vi' ? 'CHỈ SỐ ĐỘ GẠCH (BRICK METER)' : 'BRICK METER'}
            </span>
            <span
              style={{
                fontSize: 18,
                fontWeight: 900,
                color: meterScore >= 70 ? '#FF2A85' : meterScore >= 45 ? '#FFD60A' : '#00F5D4',
              }}
            >
              {meterScore}% — {summary.brickTier.label}
            </span>
          </div>
          <div style={{ height: 10, borderRadius: 99, background: '#09070F', overflow: 'hidden', border: '1px solid rgba(255,255,255,0.06)' }}>
            <div
              style={{
                width: `${meterScore}%`,
                height: '100%',
                borderRadius: 99,
                background: 'linear-gradient(90deg, #00F5D4 0%, #FFD60A 55%, #FF2A85 100%)',
                transition: 'width 0.3s ease',
              }}
            />
          </div>
          <div style={{ fontSize: 11.5, color: '#cbd5e1', marginTop: 6 }}>{summary.brickTier.verdict}</div>
        </div>

        {/* Earned BrickComp Humorous Titles */}
        <div>
          <div style={{ fontSize: 12, fontWeight: 800, color: '#FFD60A', marginBottom: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
            <Award size={14} /> {lang === 'vi' ? 'DANH HIỆU ĐẠT ĐƯỢC' : 'EARNED BRICKCOMP TITLES'}
          </div>
          {activeTitles.length === 0 ? (
            <div style={{ fontSize: 12, color: '#94a3b8', padding: '10px 12px', background: '#110F1D', borderRadius: 8 }}>
              {lang === 'vi'
                ? 'Không dính danh hiệu gạch nào — phong độ rất chuẩn!'
                : 'Zero brick titles triggered — clean gameplay!'}
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 8 }}>
              {activeTitles.map((bt) => {
                const pal = TONE_PALETTE[bt.tone] || TONE_PALETTE.gold;
                return (
                  <div
                    key={bt.id}
                    title={bt.hint}
                    style={{
                      background: pal.bg,
                      border: `1px solid ${pal.border}`,
                      borderRadius: 9,
                      padding: '9px 11px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 4,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                      <strong style={{ fontSize: 12.5, color: pal.text }}>{bt.name}</strong>
                      <span style={{ fontSize: 10, fontWeight: 800, padding: '1px 6px', borderRadius: 99, background: 'rgba(13,11,20,0.65)', color: '#e2e8f0' }}>
                        {bt.badge}{bt.count > 1 ? ` ×${bt.count}` : ''}
                      </span>
                    </div>
                    <div style={{ fontSize: 11.5, color: '#e2e8f0', lineHeight: 1.4 }}>{bt.quote}</div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* MetaTFT Player Tags */}
        {summary.metaTags.length > 0 && (
          <div>
            <div style={{ fontSize: 11.5, fontWeight: 700, color: '#00F5D4', marginBottom: 6, display: 'flex', alignItems: 'center', gap: 5 }}>
              <Sparkles size={13} /> {lang === 'vi' ? 'NHÃN LỐI CHƠI (METATFT PLAYER TAGS)' : 'METATFT PLAYER TAGS'}
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {summary.metaTags.map((tg: EarnedMetaTag) => {
                const pal = TONE_PALETTE[tg.tone] || TONE_PALETTE.cyan;
                return (
                  <span
                    key={tg.id}
                    title={tg.desc}
                    style={{
                      padding: '4px 10px',
                      borderRadius: 99,
                      background: pal.bg,
                      border: `1px solid ${pal.border}`,
                      color: pal.text,
                      fontSize: 11.5,
                      fontWeight: 700,
                    }}
                  >
                    {tg.name}
                  </span>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
