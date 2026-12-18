import React, { useState, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Sparkles,
  RefreshCw,
  Copy,
  Check,
  ExternalLink,
  ArrowRight,
  Download,
  BookOpen,
  Share2,
} from 'lucide-react';
import { HAFEZ_FAL_LIST } from '../data/hafezFalData';

function PomegranateIcon({ className = 'w-10 h-10', style }) {
  return (
    <svg viewBox="0 0 64 64" fill="none" className={className} style={style} aria-hidden="true">
      {/* Crown */}
      <path
        d="M24 14L27 6L32 12L37 6L40 14C37.5 13 34.8 12.5 32 12.5C29.2 12.5 26.5 13 24 14Z"
        fill="#8f1d2c"
      />
      {/* Body */}
      <circle cx="32" cy="36" r="22" fill="#9f1d2e" />
      <circle cx="32" cy="36" r="20" fill="url(#pomGrad)" />
      {/* Glossy highlight */}
      <ellipse cx="23" cy="27" rx="5.5" ry="9" transform="rotate(-24 23 27)" fill="rgba(255,255,255,0.22)" />
      {/* Little aril peek */}
      <circle cx="40" cy="41" r="2.6" fill="#e14d6d" />
      <circle cx="44" cy="36" r="2.2" fill="#f07189" />
      <circle cx="37" cy="46" r="2.1" fill="#d63a5a" />
      <defs>
        <radialGradient id="pomGrad" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(24 26) rotate(48) scale(34)">
          <stop stopColor="#c92a3e" />
          <stop offset="0.65" stopColor="#8f1d2c" />
          <stop offset="1" stopColor="#63111c" />
        </radialGradient>
      </defs>
    </svg>
  );
}

function drawPomegranateCanvas(ctx, x, y, r, rot = 0) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);

  // Crown
  ctx.fillStyle = '#8f1d2c';
  ctx.beginPath();
  ctx.moveTo(-r * 0.36, -r * 0.92);
  ctx.lineTo(-r * 0.22, -r * 1.32);
  ctx.lineTo(0, -r * 1.04);
  ctx.lineTo(r * 0.22, -r * 1.32);
  ctx.lineTo(r * 0.36, -r * 0.92);
  ctx.closePath();
  ctx.fill();

  // Body
  const grad = ctx.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.1, 0, 0, r * 1.1);
  grad.addColorStop(0, '#c92a3e');
  grad.addColorStop(0.68, '#8f1d2c');
  grad.addColorStop(1, '#5e101b');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();

  // Highlight
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.beginPath();
  ctx.ellipse(-r * 0.34, -r * 0.3, r * 0.22, r * 0.36, -0.45, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawArilCanvas(ctx, x, y, r) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = '#c92a3e';
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.beginPath();
  ctx.arc(-r * 0.28, -r * 0.28, r * 0.28, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function pickFal(prevId) {
  const candidates = HAFEZ_FAL_LIST.filter((f) => f.id !== prevId);
  const pool = candidates.length > 0 ? candidates : HAFEZ_FAL_LIST;
  return pool[Math.floor(Math.random() * pool.length)];
}

function wrapLines(ctx, text, maxWidth) {
  const words = text.split(' ');
  const lines = [];
  let current = '';
  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = word;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);
  return lines;
}

async function renderStoryBlob(fal) {
  const W = 1080;
  const H = 1920;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  if (document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {}
  }

  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#fcf7f0');
  bg.addColorStop(0.55, '#f7ece0');
  bg.addColorStop(1, '#efe0cd');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  const glow = ctx.createRadialGradient(W * 0.5, 160, 40, W * 0.5, 160, 560);
  glow.addColorStop(0, 'rgba(143, 29, 44, 0.14)');
  glow.addColorStop(1, 'rgba(143, 29, 44, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, 760);

  ctx.strokeStyle = 'rgba(212, 163, 115, 0.65)';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.roundRect(54, 54, W - 108, H - 108, 48);
  ctx.stroke();

  // Decorative pomegranates & ruby arils in corners
  drawPomegranateCanvas(ctx, 138, 152, 46, -0.22);
  drawPomegranateCanvas(ctx, W - 138, 152, 40, 0.25);
  drawArilCanvas(ctx, 198, 196, 11);
  drawArilCanvas(ctx, W - 196, 198, 10);
  drawArilCanvas(ctx, 112, 232, 9);
  drawArilCanvas(ctx, W - 114, 228, 8);
  drawPomegranateCanvas(ctx, 138, H - 180, 38, 0.18);
  drawPomegranateCanvas(ctx, W - 138, H - 180, 44, -0.2);
  drawArilCanvas(ctx, 195, H - 146, 10);
  drawArilCanvas(ctx, W - 196, H - 148, 9);

  const fontFamily = getComputedStyle(document.body).fontFamily || 'Vazirmatn, sans-serif';
  ctx.direction = 'rtl';
  ctx.textAlign = 'center';

  // Top badge
  ctx.fillStyle = '#8f1d2c';
  ctx.beginPath();
  ctx.roundRect(W / 2 - 190, 120, 380, 68, 34);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = `700 32px ${fontFamily}`;
  ctx.fillText('فال حافظ یلدایی سروستان', W / 2, 166);

  // Verdict card (hero!)
  ctx.font = `900 44px ${fontFamily}`;
  const vLines = wrapLines(ctx, fal.verdict, W - 260).slice(0, 4);
  const vLineH = 64;
  const vCardH = Math.max(190, vLines.length * vLineH + 92);
  ctx.fillStyle = '#8f1d2c';
  ctx.beginPath();
  ctx.roundRect(100, 250, W - 200, vCardH, 38);
  ctx.fill();
  ctx.fillStyle = '#fcf7f0';
  const vStart = 250 + (vCardH - (vLines.length - 1) * vLineH) / 2 + 14;
  vLines.forEach((ln, idx) => {
    ctx.fillText(ln, W / 2, vStart + idx * vLineH);
  });

  // Short punchline (optional)
  let y = 250 + vCardH + 74;
  if (fal.interpretation) {
    ctx.fillStyle = '#5c3c28';
    ctx.font = `600 34px ${fontFamily}`;
    const pLines = wrapLines(ctx, fal.interpretation, W - 220);
    for (const ln of pLines.slice(0, 3)) {
      ctx.fillText(ln, W / 2, y);
      y += 56;
    }
    y += 28;
  } else {
    y -= 10;
  }

  // Divider
  ctx.fillStyle = '#d4a373';
  ctx.fillRect(W / 2 - 110, y, 220, 4);
  y += 70;

  // Ghazal title
  ctx.fillStyle = '#8f1d2c';
  ctx.font = `800 38px ${fontFamily}`;
  ctx.fillText(fal.title, W / 2, y);
  y += 74;

  // First 3-4 couplets
  const couplets = fal.couplets.slice(0, 4);
  ctx.fillStyle = '#36241b';
  for (const c of couplets) {
    ctx.font = `700 36px ${fontFamily}`;
    const m1Lines = wrapLines(ctx, c[0] || '', W - 180);
    for (const ln of m1Lines) {
      ctx.fillText(ln, W / 2, y);
      y += 56;
    }
    if (c[1]) {
      ctx.fillStyle = '#6b4f3d';
      const m2Lines = wrapLines(ctx, c[1], W - 180);
      for (const ln of m2Lines) {
        ctx.fillText(ln, W / 2, y);
        y += 56;
      }
      ctx.fillStyle = '#36241b';
    }
    y += 38;
  }

  // Footer
  ctx.fillStyle = '#856b56';
  ctx.font = `700 28px ${fontFamily}`;
  ctx.fillText('سروستان — sarvestanapp.ir/fal | منبع شعر: گنجور', W / 2, H - 96);

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Failed to create image blob'));
    }, 'image/png');
  });
}

async function generateStoryImage(fal) {
  const blob = await renderStoryBlob(fal);
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.download = `sarvestan-fal-hafez-${fal.id}.png`;
  link.href = url;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function YaldaFalPage({ onBack }) {
  const [fal, setFal] = useState(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [savingImg, setSavingImg] = useState(false);

  const handleDraw = useCallback(() => {
    setIsDrawing(true);
    setCopied(false);
    setTimeout(() => {
      setFal((prev) => pickFal(prev?.id));
      setIsDrawing(false);
    }, 280);
  }, []);

  const handleCopy = useCallback(async () => {
    if (!fal || savingImg) return;
    setSavingImg(true);
    try {
      const blob = await renderStoryBlob(fal);
      if (navigator.clipboard?.write && typeof window.ClipboardItem !== 'undefined') {
        await navigator.clipboard.write([new window.ClipboardItem({ 'image/png': blob })]);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
        return;
      }
      // Fallback: download image if browser cannot copy images to clipboard
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.download = `sarvestan-fal-hafez-${fal.id}.png`;
      link.href = url;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {} finally {
      setSavingImg(false);
    }
  }, [fal, savingImg]);

  const handleSaveStory = useCallback(async () => {
    if (!fal || savingImg) return;
    setSavingImg(true);
    try {
      await generateStoryImage(fal);
    } finally {
      setSavingImg(false);
    }
  }, [fal, savingImg]);

  const handleShare = useCallback(async () => {
    if (!fal || savingImg) return;
    setSavingImg(true);
    const shareUrl = `${window.location.origin}/fal/`;
    try {
      const blob = await renderStoryBlob(fal);
      const file = new File([blob], `sarvestan-fal-hafez-${fal.id}.png`, { type: 'image/png' });
      if (navigator.share && navigator.canShare?.({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: 'سروستان | فال حافظ دانشجویی',
          text: `سروستان\n${shareUrl}`,
        });
        return;
      }
      if (navigator.share) {
        await navigator.share({
          title: 'سروستان | فال حافظ دانشجویی',
          text: 'سروستان — فال حافظ دانشجویی',
          url: shareUrl,
        });
        return;
      }
      // Desktop fallback: copy image to clipboard
      if (navigator.clipboard?.write && typeof window.ClipboardItem !== 'undefined') {
        await navigator.clipboard.write([new window.ClipboardItem({ 'image/png': blob })]);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }
    } catch (err) {
      if (err?.name !== 'AbortError') {
        try {
          await generateStoryImage(fal);
        } catch {}
      }
    } finally {
      setSavingImg(false);
    }
  }, [fal, savingImg]);

  return (
    <div
      dir="rtl"
      className="min-h-screen relative overflow-x-hidden"
      style={{
        background: 'linear-gradient(180deg, #fcf7f0 0%, #f6ebdd 55%, #efe0cd 100%)',
        color: '#36241b',
      }}
    >
      <div
        className="pointer-events-none fixed inset-x-0 top-0 h-[420px] opacity-60"
        style={{
          background:
            'radial-gradient(ellipse 65% 55% at 50% -10%, rgba(143, 29, 44, 0.16), transparent 72%)',
        }}
      />
      <div
        className="pointer-events-none fixed -bottom-24 -left-24 w-80 h-80 rounded-full opacity-40 blur-3xl"
        style={{ background: '#d4a373' }}
      />
      {/* Corner decorative pomegranates */}
      <PomegranateIcon className="pointer-events-none fixed -top-3 -right-4 w-24 h-24 sm:w-32 sm:h-32 opacity-20 rotate-12" />
      <PomegranateIcon className="pointer-events-none fixed top-24 -left-5 w-16 h-16 sm:w-24 sm:h-24 opacity-15 -rotate-12" />
      <PomegranateIcon className="pointer-events-none fixed bottom-10 -right-5 w-20 h-20 sm:w-28 sm:h-28 opacity-15 -rotate-6" />
      {/* Subtle scattered ruby arils */}
      <span
        className="pointer-events-none fixed top-44 right-8 w-2.5 h-2.5 rounded-full opacity-35"
        style={{ background: '#c92a3e' }}
      />
      <span
        className="pointer-events-none fixed top-64 left-10 w-2 h-2 rounded-full opacity-30"
        style={{ background: '#9f1d2e' }}
      />
      <span
        className="pointer-events-none fixed bottom-32 left-12 w-3 h-3 rounded-full opacity-25"
        style={{ background: '#c92a3e' }}
      />
      <span
        className="pointer-events-none fixed bottom-44 right-14 w-2 h-2 rounded-full opacity-30"
        style={{ background: '#d4a373' }}
      />

      <header className="relative z-10 max-w-2xl mx-auto px-4 pt-5 pb-2 flex items-center justify-between">
        <button
          type="button"
          onClick={() => {
            if (onBack) onBack();
            else window.location.href = window.location.pathname;
          }}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer"
          style={{
            background: 'rgba(255, 253, 249, 0.85)',
            borderColor: '#dbc1a3',
            color: '#5c3c28',
          }}
        >
          <ArrowRight className="w-3.5 h-3.5" />
          <span>سروستان</span>
        </button>

        <span
          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-extrabold text-white shadow-sm"
          style={{ background: '#8f1d2c' }}
        >
          <Sparkles className="w-3 h-3" />
          <span>ویژهٔ شب یلدا</span>
        </span>
      </header>

      <main className="relative z-10 max-w-2xl mx-auto px-4 py-8 pb-16 space-y-6">
        <section className="text-center space-y-4">
          <div className="flex items-center justify-center gap-2.5">
            <PomegranateIcon className="w-9 h-9 -rotate-12 drop-shadow-sm" />
            <h1 className="text-3xl sm:text-4xl font-black tracking-tight" style={{ color: '#8f1d2c' }}>
              فال حافظ دانشجویی
            </h1>
            <PomegranateIcon className="w-9 h-9 rotate-12 drop-shadow-sm" />
          </div>
          <p className="text-sm leading-7 max-w-md mx-auto" style={{ color: '#6b4f3d' }}>
            غزل اصیل از دیوان حافظ، با یه برداشت شوخ‌وطبعانهٔ دانشجویی برای شب یلدا
          </p>

          <button
            type="button"
            onClick={handleDraw}
            disabled={isDrawing}
            className="inline-flex items-center justify-center gap-2 px-8 py-3.5 rounded-2xl text-sm font-black text-white shadow-lg active:scale-[0.97] transition-all cursor-pointer disabled:opacity-70"
            style={{ background: '#8f1d2c' }}
          >
            {isDrawing ? (
              <RefreshCw className="w-4 h-4 animate-spin" />
            ) : (
              <Sparkles className="w-4 h-4" />
            )}
            <span>{fal ? 'یکی دیگه بگیر' : 'فال بگیر'}</span>
          </button>
        </section>

        <AnimatePresence mode="wait">
          {!fal ? (
            <motion.section
              key="empty"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              className="rounded-3xl p-10 border border-dashed text-center space-y-2.5"
              style={{
                background: 'rgba(255, 253, 249, 0.55)',
                borderColor: '#d4a373',
              }}
            >
              <BookOpen className="w-10 h-10 mx-auto" style={{ color: '#c89666' }} />
              <p className="text-sm font-bold" style={{ color: '#5c3c28' }}>
                بزن رو دکمه تا تکلیفت با این ترم روشن شه
              </p>
            </motion.section>
          ) : (
            <motion.article
              key={fal.id}
              initial={{ opacity: 0, y: 16, scale: 0.985 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -10, scale: 0.985 }}
              transition={{ duration: 0.28, ease: 'easeOut' }}
              className="space-y-4"
            >
              {/* Verdict Card */}
              <div
                className="rounded-3xl px-6 py-6 text-center text-white shadow-md space-y-2"
                style={{ background: '#8f1d2c' }}
              >
                <p className="text-xl sm:text-2xl font-black leading-snug">{fal.verdict}</p>
                {fal.interpretation && (
                  <p className="text-xs sm:text-sm leading-7 opacity-90 max-w-md mx-auto">
                    {fal.interpretation}
                  </p>
                )}
              </div>

              {/* Actions — placed right below verdict so immediately visible */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <button
                  type="button"
                  onClick={handleDraw}
                  className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-2xl text-xs font-extrabold text-white shadow-sm cursor-pointer active:scale-[0.98] transition-transform"
                  style={{ background: '#8f1d2c' }}
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>فال بعدی</span>
                </button>
                <button
                  type="button"
                  onClick={handleShare}
                  className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-2xl text-xs font-extrabold text-white shadow-sm cursor-pointer active:scale-[0.98] transition-transform"
                  style={{ background: '#b07d4f' }}
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>اشتراک‌گذاری</span>
                </button>
                <button
                  type="button"
                  onClick={handleSaveStory}
                  disabled={savingImg}
                  className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-2xl text-xs font-extrabold border cursor-pointer active:scale-[0.98] transition-transform disabled:opacity-60"
                  style={{
                    background: '#f5eadb',
                    borderColor: '#d4a373',
                    color: '#5c3c28',
                  }}
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{savingImg ? 'در حال ساخت...' : 'عکس استوری'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-2xl text-xs font-extrabold border cursor-pointer active:scale-[0.98] transition-transform"
                  style={{
                    background: '#fffdf9',
                    borderColor: '#dbc1a3',
                    color: '#5c3c28',
                  }}
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied ? 'عکس کپی شد!' : 'کپی عکس'}</span>
                </button>
              </div>

              {/* Poem Card */}
              <div
                className="rounded-3xl p-5 sm:p-6 border shadow-sm space-y-4"
                style={{
                  background: 'rgba(255, 253, 249, 0.95)',
                  borderColor: '#e2ccb4',
                }}
              >
                <div className="flex items-center justify-between border-b pb-3" style={{ borderColor: '#efe0cd' }}>
                  <h2 className="text-base font-black" style={{ color: '#8f1d2c' }}>
                    {fal.title}
                  </h2>
                  <a
                    href={fal.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] font-bold hover:underline"
                    style={{ color: '#856b56' }}
                  >
                    <span>گنجور</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>

                <div className="space-y-3.5 py-1">
                  {fal.couplets.map((c, idx) => (
                    <div
                      key={idx}
                      className="grid grid-cols-1 sm:grid-cols-2 gap-1 sm:gap-5 text-center sm:text-right text-[14.5px] leading-8"
                      style={{ color: '#36241b' }}
                    >
                      <p className="font-semibold">{c[0]}</p>
                      {c[1] && (
                        <p className="sm:text-left font-medium" style={{ color: '#5c3c28' }}>
                          {c[1]}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </motion.article>
          )}
        </AnimatePresence>

        <footer className="pt-4 text-center text-[11.5px] space-y-1" style={{ color: '#856b56' }}>
          <p>
            منبع اشعار:{' '}
            <a
              href="https://ganjoor.net/hafez"
              target="_blank"
              rel="noreferrer"
              className="font-bold underline"
              style={{ color: '#8f1d2c' }}
            >
              گنجور
            </a>
          </p>
          <p className="text-[11px] opacity-85">
            متن اشعار دست‌نخورده نقل شده و جمله‌های بالای صفحه صرفاً شوخی دانشجویی هستند، نه تفسیر ادبی.
          </p>
        </footer>
      </main>
    </div>
  );
}
