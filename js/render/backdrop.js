/**
 * Offscreen Canvas Static Backdrop Cache + Re-export of shared Zero Pill-Badge label helpers.
 * Relative path to share/ from js/render/ is ../../share/
 */

export {
  getCleanLabelColors,
  measureCleanLabel,
  labelCollisionGuard,
  drawCleanLabel,
  flushCleanLabels
} from '../../share/canvas-labels.js?v=13';

export function getDefaultLayerVisibility(viewportW = 1280, viewportH = 800) {
  const isPortraitMobile = viewportW <= 640 && viewportH > viewportW;
  return {
    showSecondaryLabels: !isPortraitMobile,
    showValues: true,
    showGrid: true
  };
}

let cachedBackdrop = null;
let cachedKey = '';

export function drawStaticBackdrop(ctx, width, height, isDark = true, dpr = 1) {
  const key = `${width}x${height}@${dpr}:${isDark ? 'd' : 'l'}`;
  if (!cachedBackdrop || cachedKey !== key) {
    const off = document.createElement('canvas');
    off.width = Math.max(1, Math.round(width * dpr));
    off.height = Math.max(1, Math.round(height * dpr));
    const octx = off.getContext('2d');
    octx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const bg = octx.createLinearGradient(0, 0, 0, height);
    if (isDark) {
      bg.addColorStop(0, '#040a16');
      bg.addColorStop(0.55, '#071426');
      bg.addColorStop(1, '#091d20');
    } else {
      bg.addColorStop(0, '#bae6fd');
      bg.addColorStop(0.55, '#d8f1fe');
      bg.addColorStop(1, '#e0f2fe');
    }
    octx.fillStyle = bg;
    octx.fillRect(0, 0, width, height);

    octx.fillStyle = isDark ? 'rgba(148, 163, 184, 0.08)' : 'rgba(15, 23, 42, 0.06)';
    for (let x = 22; x < width; x += 44) {
      for (let y = 22; y < height; y += 44) {
        octx.fillRect(x, y, 1.4, 1.4);
      }
    }

    cachedBackdrop = off;
    cachedKey = key;
  }
  ctx.drawImage(cachedBackdrop, 0, 0, width, height);
}

let cachedCloudStamp = null;
function hash2(ix, iy) {
  const s = Math.sin(ix * 127.1 + iy * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}
function noise2(x, y) {
  const ix = Math.floor(x); const iy = Math.floor(y);
  const fx = x - ix; const fy = y - iy;
  const u = fx * fx * (3 - 2 * fx); const v = fy * fy * (3 - 2 * fy);
  return hash2(ix, iy) * (1 - u) * (1 - v) + hash2(ix + 1, iy) * u * (1 - v)
    + hash2(ix, iy + 1) * (1 - u) * v + hash2(ix + 1, iy + 1) * u * v;
}

export function getSoftCloudStamp() {
  if (typeof document === 'undefined') return null;
  if (cachedCloudStamp) return cachedCloudStamp;
  const sz = 96;
  const c = document.createElement('canvas');
  c.width = sz; c.height = sz;
  const octx = c.getContext('2d');
  if (!octx) return null;
  const img = octx.createImageData(sz, sz);
  const d = img.data;
  const half = sz * 0.5;
  for (let y = 0; y < sz; y += 1) {
    for (let x = 0; x < sz; x += 1) {
      const dx = (x - half) / half;
      const dy = (y - half) / half;
      const r = Math.hypot(dx, dy);
      if (r >= 1) continue;
      const n = noise2(dx * 2.5 + 3.1, dy * 2.5 + 4.7) * 0.65 + noise2(dx * 5.1, dy * 5.1) * 0.35;
      const t = Math.max(0, Math.min(1, (0.96 - (r + (0.45 - n) * 0.36)) / 0.65));
      const a = t * t * (3 - 2 * t);
      const shade = Math.max(0.56, Math.min(1.0, 0.86 + (n - 0.5) * 0.25 - dy * 0.16));
      const idx = (y * sz + x) * 4;
      d[idx] = Math.round(255 * shade);
      d[idx + 1] = Math.round(255 * shade);
      d[idx + 2] = Math.round(255 * Math.min(1, shade + 0.03));
      d[idx + 3] = Math.round(a * 228);
    }
  }
  octx.putImageData(img, 0, 0);
  cachedCloudStamp = c;
  return c;
}

export function drawSoftCloudBank(ctx, cx, baseY, w, h, isDark = true, opacity = 0.90) {
  const stamp = getSoftCloudStamp();
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(cx - w * 0.9, baseY - h * 1.45);
  ctx.lineTo(cx + w * 0.9, baseY - h * 1.45);
  ctx.lineTo(cx + w * 0.9, baseY);
  ctx.lineTo(cx - w * 0.9, baseY);
  ctx.closePath();
  ctx.clip();

  if (stamp && typeof ctx.drawImage === 'function') {
    const rows = h > w * 0.75 ? Math.min(4, Math.max(2, Math.ceil(h / Math.max(24, w * 0.52)))) : 1;
    for (let r = 0; r < rows; r += 1) {
      const rFrac = rows === 1 ? 0 : r / (rows - 1);
      const count = rows === 1 ? 9 : Math.max(5, 8 - r);
      const rowW = w * (rows === 1 ? 1.0 : (0.98 - rFrac * 0.34));
      const rowBase = baseY - rFrac * (h * 0.62);
      for (let i = 0; i < count; i += 1) {
        const u = count === 1 ? 0 : (i / (count - 1)) - 0.5;
        const arch = (1 - Math.abs(u) * 1.45) * 0.28 + (i % 3) * 0.04;
        const pw = Math.max(24, rowW * (0.38 + (i % 3) * 0.08));
        const ph = Math.min(h * 0.68, pw * 0.88);
        const px = cx + u * rowW * 0.72;
        const py = rowBase - ph * (0.28 + Math.max(0, arch));
        ctx.globalAlpha = opacity * (isDark ? (0.58 + rFrac * 0.14) : (0.72 + rFrac * 0.12));
        ctx.drawImage(stamp, px - pw * 0.5, py - ph * 0.5, pw, ph);
      }
    }
  } else {
    ctx.globalAlpha = opacity;
    ctx.fillStyle = isDark ? 'rgba(203,213,225,0.75)' : 'rgba(248,250,252,0.92)';
    ctx.beginPath();
    ctx.moveTo(cx - w * 0.44, baseY);
    ctx.bezierCurveTo(cx - w * 0.52, baseY - h * 0.5, cx - w * 0.16, baseY - h, cx, baseY - h * 0.84);
    ctx.bezierCurveTo(cx + w * 0.18, baseY - h * 1.04, cx + w * 0.50, baseY - h * 0.5, cx + w * 0.44, baseY);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}
