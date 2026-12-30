/* 芽迹工作台 · 蓝紫晨曦湖光山影 —— 无依赖 Canvas2D 原创程序化背景
   固定种子离线绘制 → 分层缓存 → 每帧只合成与水纹，resize 重建 */
const EV = 'trace:scene';
let cv, ctx, skyC, landC, fxC, W = 0, H = 0, dpr = 1, hor = 0, pad = 26;
let ox = 0, oy = 0, tx = 0, ty = 0, pr = 0, pt = 0, raf = 0, last = 0, rt = 0;
const mn = { x: 0, y: 0, r: 20 };
let sd = 0x9e3779b1;
let still = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
const rnd = () => {
  sd = (sd + 0x6d2b79f5) >>> 0;
  let t = Math.imul(sd ^ (sd >>> 15), 1 | sd);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const rg = (a, b) => a + rnd() * (b - a), lp = (a, b, t) => a + (b - a) * t;
const lin = (c, x0, y0, x1, y1, s) => {
  const d = c.createLinearGradient(x0, y0, x1, y1);
  for (let i = 0; i < s.length; i += 2) d.addColorStop(s[i], s[i + 1]);
  return d;
};
const rad = (c, x, y, r, s) => {
  const d = c.createRadialGradient(x, y, 0, x, y, r);
  for (let i = 0; i < s.length; i += 2) d.addColorStop(s[i], s[i + 1]);
  return d;
};

/* 分形山脊：中点位移 + 包络 */
function ridge(n, rough, side) {
  let a = [rg(.15, .85), rg(.15, .85)], amp = .5;
  while (a.length < n) {
    const b = [a[0]];
    for (let i = 1; i < a.length; i++) b.push((a[i - 1] + a[i]) / 2 + (rnd() - .5) * amp, a[i]);
    a = b; amp *= rough;
  }
  const o = new Float32Array(n + 1);
  let lo = 1e9, hi = -1e9;
  for (let i = 0; i <= n; i++) {
    const p = (i / n) * (a.length - 1), k = p | 0;
    const v = lp(a[k], a[k + 1] || a[k], p - k);
    o[i] = v; lo = v < lo ? v : lo; hi = v > hi ? v : hi;
  }
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    o[i] = (o[i] - lo) / (hi - lo || 1) *
      (side ? Math.pow(Math.abs(t - .5) * 2, 1.7) : .6 + .4 * Math.cos((t - .5) * 2.1));
  }
  return o;
}

/* 山体：渐变体块 + 积雪坡面 + 雪线高光 */
function ridgeFill(g, line, o) {
  const n = line.length - 1;
  const X = (i) => (i / n) * (W + 80) - 40, Y = (i) => o.top - line[i] * o.span;
  g.beginPath(); g.moveTo(-40, o.base);
  for (let i = 0; i <= n; i++) g.lineTo(X(i), Y(i));
  g.lineTo(W + 40, o.base); g.closePath();
  g.save();
  g.globalAlpha = o.a;
  g.fillStyle = lin(g, 0, o.top - o.span, 0, o.base, [0, o.c1, 1, o.c2]);
  g.fill();
  if (o.snow) {
    g.clip();
    g.globalAlpha = o.snow * .45; g.fillStyle = '#eff4ff';
    for (let i = 0; i <= n; i += 3) {
      g.beginPath();
      g.ellipse(X(i), Y(i) + 9, 26 + line[i] * 90, 8 + line[i] * 18, 0, 0, 6.3); g.fill();
    }
    g.globalAlpha = o.snow * .8; g.strokeStyle = '#f5f8ff'; g.lineWidth = 1.2;
    g.beginPath();
    for (let i = 0; i <= n; i++) i ? g.lineTo(X(i), Y(i)) : g.moveTo(X(i), Y(i));
    g.stroke();
  }
  g.restore();
}
/* 晴空、晨光、星屑、云丝、月轮、飞鸟 */
function drawSky(g) {
  g.fillStyle = lin(g, 0, -pad, 0, hor + 2, [0, '#111635', .2, '#1e2a60', .44, '#415b93',
    .66, '#7f99c2', .86, '#bcccdc', 1, '#f4dfd5']);
  g.fillRect(-pad, -pad, W + pad * 2, hor + pad + 46);
  g.fillStyle = rad(g, W * .67, hor, W * .6, [0, 'rgba(255,227,208,.62)', .3,
    'rgba(253,208,200,.26)', .68, 'rgba(214,196,226,.1)', 1, 'rgba(198,190,232,0)']);
  g.fillRect(-pad, hor * .38, W + pad * 2, hor * .72);
  for (let i = 0; i < 120; i++) {
    const x = rg(-pad, W + pad), y = Math.pow(rnd(), 1.4) * hor * .8;
    g.globalAlpha = rg(.12, .8) * (1 - y / (hor * 1.05));
    g.fillStyle = i % 6 ? '#e9efff' : '#ffe6d6';
    g.beginPath(); g.arc(x, y, rg(.4, 1.5) * (1.4 - y / hor), 0, 6.3); g.fill();
  }
  g.globalAlpha = 1; g.filter = 'blur(8px)';
  for (let i = 0; i < 34; i++) {
    const t = Math.pow(rnd(), .85), y = lp(hor * .05, hor * .95, t);
    const w = rg(W * .12, W * .55), h = rg(3, 14) * (.6 + t), x = rg(-W * .2, W * .95);
    const a = rg(.05, .2) * (.45 + t);
    g.fillStyle = t > .72 ? `rgba(255,231,219,${a})` : `rgba(228,234,255,${a})`;
    g.beginPath(); g.ellipse(x + w / 2, y, w / 2, h, rg(-.05, .05), 0, 6.3); g.fill();
  }
  g.filter = 'none';
  g.fillStyle = rad(g, mn.x, mn.y, mn.r * 8, [0, 'rgba(198,212,255,.55)', .22,
    'rgba(160,182,255,.18)', 1, 'rgba(120,150,235,0)']);
  g.beginPath(); g.arc(mn.x, mn.y, mn.r * 8, 0, 6.3); g.fill();
  g.fillStyle = rad(g, mn.x, mn.y, mn.r, [0, '#fffdf7', .7, '#f2f1ff', 1, '#c8cdf3']);
  g.beginPath(); g.arc(mn.x, mn.y, mn.r, 0, 6.3); g.fill();
  g.strokeStyle = 'rgba(38,48,86,.6)'; g.lineWidth = 1.4; g.lineCap = 'round';
  for (const [bx, by] of [[.28, .3], [.32, .265], [.36, .31], [.25, .345], [.3, .36]]) {
    const s = rg(4, 7), x = bx * W + rg(-10, 10), y = by * H + rg(-8, 8);
    g.beginPath(); g.moveTo(x - s, y + s * .34);
    g.quadraticCurveTo(x - s * .4, y - s * .5, x, y + s * .12);
    g.quadraticCurveTo(x + s * .4, y - s * .5, x + s, y + s * .34); g.stroke();
  }
}
/* 近岸树影 */
function pine(g, x, b, h, w) {
  g.beginPath(); g.moveTo(x, b - h);
  for (let k = 1; k <= 3; k++) {
    const y = b - h * (.8 - k * .24);
    g.lineTo(x + w * (.4 + k * .28), y);
    g.lineTo(x + w * (.18 + k * .12), y - h * .09);
  }
  g.lineTo(x + w * .14, b); g.lineTo(x - w * .14, b);
  for (let k = 3; k >= 1; k--) {
    const y = b - h * (.8 - k * .24);
    g.lineTo(x - w * (.18 + k * .12), y - h * .09);
    g.lineTo(x - w * (.4 + k * .28), y);
  }
  g.closePath(); g.fill();
}

/* 层叠山峦 / 空气透视雾 / 湖面倒影 / 岸树 */
function drawLand(g) {
  const R = [
    { l: ridge(150, .58), top: hor + 4, span: H * .09, c1: '#bccbe6', c2: '#a8b8d8', a: .5 },
    { l: ridge(150, .55), top: hor + 8, span: H * .15, c1: '#98abcf', c2: '#8799c3', a: .72 },
    { l: ridge(160, .53), top: hor + 14, span: H * .23, c1: '#7084b8', c2: '#5b6da0', a: .92, snow: .55 },
    { l: ridge(170, .5, 1), top: hor + H * .02, span: H * .34, c1: '#3d4878', c2: '#2b335a', a: .95, snow: .22 },
    { l: ridge(180, .48, 1), top: hor + H * .03, span: H * .44, c1: '#222a48', c2: '#141a30', a: 1 }
  ];
  for (const r of R) ridgeFill(g, r.l, { ...r, base: hor + 3 });
  g.fillStyle = lin(g, 0, hor - H * .11, 0, hor + 6, [0, 'rgba(206,216,236,0)', .62,
    'rgba(214,222,238,.32)', 1, 'rgba(232,228,236,.5)']);
  g.fillRect(-pad, hor - H * .11, W + pad * 2, H * .11 + 6);
  g.fillStyle = lin(g, 0, hor, 0, H, [0, '#d2dae7', .09, '#8b9cc0', .32, '#4c5d8b',
    .68, '#28325c', 1, '#131936']);
  g.fillRect(-pad, hor, W + pad * 2, H - hor + pad);
  g.save();
  g.beginPath(); g.rect(-pad, hor, W + pad * 2, H - hor + pad); g.clip();
  g.translate(0, hor * 2); g.scale(1, -1);
  for (const r of R) ridgeFill(g, r.l, { ...r, base: hor - 4, a: r.a * .42, snow: r.snow ? .15 : 0 });
  g.restore();
  g.fillStyle = lin(g, 0, hor, 0, H, [0, 'rgba(176,192,220,.26)', .3, 'rgba(86,102,148,.14)',
    1, 'rgba(14,20,44,.55)']);
  g.fillRect(-pad, hor, W + pad * 2, H - hor + pad);
  g.globalCompositeOperation = 'lighter';
  g.fillStyle = lin(g, 0, hor, 0, H, [0, 'rgba(255,247,240,.4)', .4, 'rgba(212,224,255,.15)',
    1, 'rgba(176,198,255,0)']);
  g.beginPath();
  g.moveTo(mn.x - mn.r * .8, hor); g.lineTo(mn.x + mn.r * .8, hor);
  g.lineTo(mn.x + mn.r * 4.4, H); g.lineTo(mn.x - mn.r * 4.4, H);
  g.closePath(); g.fill();
  g.globalCompositeOperation = 'source-over';
  for (const x of [-pad, W + pad]) {
    g.fillStyle = rad(g, x, H, W * .52, [0, 'rgba(8,12,28,.5)', 1, 'rgba(8,12,28,0)']);
    g.fillRect(-pad, hor, W + pad * 2, H - hor + pad);
  }
  for (let i = 0; i < 8; i++) {
    const h = H * rg(.1, .3) * (1 - i * .05), w = W * rg(.012, .026);
    g.fillStyle = `rgba(11,16,34,${rg(.75, .95)})`;
    pine(g, W * rg(-.02, .17), H + 6, h, w);
    pine(g, W * rg(.83, 1.02), H + 6, h, w);
  }
}
/* 光晕与暗角（随进度增强） */
function drawFx(g) {
  g.fillStyle = rad(g, W * .66, hor, W * .52, [0, 'rgba(255,216,196,.34)', 1, 'rgba(255,206,196,0)']);
  g.fillRect(0, hor * .32, W, hor * .68);
  g.fillStyle = rad(g, W * .5, H * .52, Math.max(W, H) * .88, [.36, 'rgba(6,9,24,0)',
    1, 'rgba(6,9,24,.64)']);
  g.fillRect(0, 0, W, H);
}

const mk = (w, h, p = 0) => {
  const c = document.createElement('canvas');
  c.width = Math.ceil(w * dpr); c.height = Math.ceil(h * dpr);
  const g = c.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, p * dpr, p * dpr);
  return { c, g };
};

function build() {
  W = innerWidth; H = innerHeight;
  /* 高分屏按总像素预算收敛 dpr：保留层次，但避免三四张全屏缓存叠加爆内存 */
  const cap = Math.min(devicePixelRatio || 1, 1.75);
  const box = (W + pad * 2) * (H + pad * 2);
  dpr = Math.max(1, Math.min(cap, Math.sqrt(2.2e6 / box)));
  hor = Math.round(H * .58);
  mn.x = W * .74; mn.y = H * .2; mn.r = Math.max(15, Math.min(W, H) * .024);
  cv.width = Math.ceil(W * dpr); cv.height = Math.ceil(H * dpr);
  sd = 0x9e3779b1;
  skyC = mk(W + pad * 2, H + pad * 2, pad); drawSky(skyC.g);
  landC = mk(W + pad * 2, H + pad * 2, pad); drawLand(landC.g);
  fxC = mk(W, H); drawFx(fxC.g);
  paint(performance.now() / 1000);
}

/* 合成：两层轻视差 + 实时水平水纹与月光闪烁 */
function paint(t) {
  const g = ctx;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  /* 指针位移：天空 ±6/±3 px，山湖 ±15/±6 px；滚动再额外上移 5/15 px，全部落在 pad 内 */
  const sx = ox * 6, sy = oy * 3 - pr * 5;
  const lx = ox * 15, ly = oy * 6 - pr * 15;
  const wy = hor + ly;
  g.drawImage(skyC.c, -pad + sx, -pad + sy, W + pad * 2, H + pad * 2);
  g.drawImage(landC.c, -pad + lx, -pad + ly, W + pad * 2, H + pad * 2);
  const p0 = still ? 6.3 : t;
  g.save();
  g.beginPath(); g.rect(-pad + lx, wy, W + pad * 2, H - wy + pad); g.clip();
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 150; i++) {
    const q = Math.pow(i / 150, 1.55), y = wy + 2 + q * (H - wy) * .94;
    const ph = i * 2.399 + p0 * (.5 + (i % 6) * .09);
    const cx = mn.x + lx + Math.sin(i * 5.3) * lp(8, W * .26, q) * (.35 + .65 * Math.abs(Math.sin(ph * .6)));
    const len = lp(5, 46, q) * (.5 + .7 * Math.abs(Math.sin(ph * .83)));
    const a = (.08 + .4 * Math.abs(Math.sin(ph))) *
      (.45 + .55 * Math.min(1, Math.abs(cx / W - .5) * 2.2)) * (.35 + .65 * pr);
    if (a < .012) continue;
    g.strokeStyle = `rgba(214,${(228 - q * 10) | 0},255,${a.toFixed(3)})`;
    g.lineWidth = lp(.7, 1.9, q);
    g.beginPath(); g.moveTo(cx - len, y); g.lineTo(cx + len, y); g.stroke();
  }
  g.restore();
  g.globalCompositeOperation = 'source-over';
  g.globalAlpha = .4 + pr * .5;
  g.drawImage(fxC.c, 0, 0, W, H);
  g.globalAlpha = 1;
}

function tick(now) {
  raf = requestAnimationFrame(tick);
  if (now - last < 33) return;
  const k = Math.min(1, ((now - last) / 1000) * 2.4) || .05;
  last = now;
  ox += (tx - ox) * k; oy += (ty - oy) * k; pr += (pt - pr) * k * .8;
  paint(now / 1000);
}
function start() {
  if (raf || document.hidden) return;
  if (still) { ox = tx; oy = ty; paint(6.3); return; }
  last = performance.now();
  raf = requestAnimationFrame(tick);
}
function stop() { if (raf) cancelAnimationFrame(raf); raf = 0; }

addEventListener('resize', () => {
  clearTimeout(rt);
  rt = setTimeout(() => {
    ox = oy = tx = ty = 0;
    build(); start();
  }, 180);
});
addEventListener('pointermove', (e) => {
  if (!W || still) return;
  tx = Math.max(-1, Math.min(1, (e.clientX / W - .5) * 2));
  ty = Math.max(-1, Math.min(1, (e.clientY / H - .5) * 2));
}, { passive: true });
document.addEventListener(EV, (e) => {
  if (still) return;
  const p = Number(e.detail && e.detail.progress);
  pt = p > 0 ? Math.min(1, p) : 0;
});
document.addEventListener('visibilitychange', () => (document.hidden ? stop() : start()));
const mq = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)');
if (mq) {
  const sync = () => { still = mq.matches; still ? (stop(), paint(6.3)) : start(); };
  mq.addEventListener ? mq.addEventListener('change', sync) : mq.addListener(sync);
}

function init() {
  if (document.querySelector('canvas.trace-landscape')) return;
  cv = document.createElement('canvas');
  cv.className = 'trace-landscape';
  cv.setAttribute('aria-hidden', 'true');
  cv.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:0;pointer-events:none;display:block';
  ctx = cv.getContext('2d', { alpha: false });
  document.body.insertBefore(cv, document.body.firstChild);
  build(); start();
}
document.body ? init() : document.addEventListener('DOMContentLoaded', init);
