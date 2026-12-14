/**
 * 背景引擎：矩阵字符雨 / 星尘 / 透视网格
 * ------------------------------------------------------------
 * 性能要点：
 *  - 字形预先烘焙进离屏 canvas（图集），每帧只做 drawImage，避免上千次 fillText
 *  - 像素比上限 1.5，稳定 30fps，页面隐藏立即停帧
 *  - 颜色随强调色/主题重建图集，绘制时只改 globalAlpha
 */
const BG = (() => {
  const canvas = document.getElementById('bg');
  const ctx = canvas ? canvas.getContext('2d', { alpha: true }) : null;
  const REDUCED = prefersReducedMotion();

  // 半角片假名 + 数字 + 符号，经典矩阵字符集
  const GLYPHS = 'ｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿﾀﾁﾂﾃﾄﾅﾆﾇﾈﾉﾊﾋﾌﾍﾎﾏﾐﾑﾒﾓﾔﾕﾖﾗﾘﾙﾚﾛﾜﾝ0123456789ZXCVBNM<>/\\|=+-*';

  let mode = 'matrix';
  let accent = '#3ef07f';
  let dark = true;
  let raf = 0;
  let w = 0;
  let h = 0;
  let dpr = 1;

  let fontSize = 18;
  let cellW = 18;
  let cellH = 22;
  let atlas = null; // { main, head }
  let atlasKey = '';

  let columns = [];
  let stars = [];
  let gridOffset = 0;
  let lastFrame = 0;

  const FRAME_GAP = 1000 / 30;

  /* ---------- 颜色 ---------- */
  function hexToRgb(hex) {
    const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex || '');
    if (!m) return [62, 240, 127];
    return [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)];
  }

  function rgbToHex(rgb) {
    return '#' + rgb.map((v) => v.toString(16).padStart(2, '0')).join('');
  }

  function accentRgb() {
    return hexToRgb(accent);
  }

  function rgba(alpha) {
    const [r, g, b] = accentRgb();
    return `rgba(${r},${g},${b},${alpha})`;
  }

  /* ---------- 字形图集 ---------- */
  function buildAtlas() {
    const key = `${fontSize}|${accent}|${dark}`;
    if (atlas && atlasKey === key) return atlas;

    const [r, g, b] = accentRgb();
    const main = document.createElement('canvas');
    const head = document.createElement('canvas');
    const total = cellW * GLYPHS.length;

    [main, head].forEach((c, i) => {
      c.width = total;
      c.height = cellH;
      const gc = c.getContext('2d');
      gc.font = `${fontSize}px consolas, 'codeFont', monospace`;
      gc.textAlign = 'center';
      gc.textBaseline = 'middle';
      gc.fillStyle =
        i === 0
          ? `rgb(${r},${g},${b})`
          : // 头部偏白，制造“亮头”效果
            `rgb(${Math.round(r + (255 - r) * 0.5)},${Math.round(g + (255 - g) * 0.5)},${Math.round(
              b + (255 - b) * 0.5,
            )})`;
      for (let n = 0; n < GLYPHS.length; n++) {
        const gx = n * cellW + cellW / 2;
        // 画两遍并轻微偏移，让细体字形在暗背景上更实一点
        gc.fillText(GLYPHS[n], gx, cellH / 2);
        gc.fillText(GLYPHS[n], gx + 0.9, cellH / 2);
      }
    });

    // 字符头部的柔光（一帧画一次，比 shadowBlur 便宜得多）
    const gs = Math.ceil(cellH * 2.8);
    const glow = document.createElement('canvas');
    glow.width = gs;
    glow.height = gs;
    const gg = glow.getContext('2d');
    const grd = gg.createRadialGradient(gs / 2, gs / 2, 0, gs / 2, gs / 2, gs / 2);
    grd.addColorStop(0, rgba(0.52));
    grd.addColorStop(0.32, rgba(0.16));
    grd.addColorStop(1, rgba(0));
    gg.fillStyle = grd;
    gg.fillRect(0, 0, gs, gs);

    atlas = { main, head, glow, glowSize: gs };
    atlasKey = key;
    return atlas;
  }

  /* ---------- 尺寸 ---------- */
  function resize() {
    if (!canvas) return;
    w = canvas.clientWidth || window.innerWidth;
    h = canvas.clientHeight || window.innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    fontSize = w < 640 ? 14 : w < 1200 ? 18 : 20;
    cellW = Math.ceil(fontSize * 1.05);
    cellH = Math.ceil(fontSize * 1.25);
    atlasKey = '';

    build();
    start();
  }

  function makeColumn(index) {
    const tail = 9 + Math.floor(Math.random() * 12);
    return {
      x: index * cellW * 1.25,
      y: Math.random() * (h / cellH + 40) - 40,
      speed: 0.24 + Math.random() * 0.62,
      tail,
      glyphs: new Uint8Array(tail + 1),
    };
  }

  function resetColumn(col, index) {
    if (index != null) col.x = index * cellW * 1.25;
    col.speed = 0.24 + Math.random() * 0.62;
    col.tail = 9 + Math.floor(Math.random() * 12);
    col.glyphs = new Uint8Array(col.tail + 1);
    col.y = -(col.tail + 3 + Math.random() * 30);
  }

  function build() {
    const cols = Math.max(10, Math.ceil(w / (cellW * 1.25)) + 1);
    columns = Array.from({ length: cols }, (_, i) => makeColumn(i));

    const count = w < 640 ? 40 : Math.round(Math.min(110, (w * h) / 22000));
    stars = Array.from({ length: count }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      r: Math.random() * 1.2 + 0.3,
      vx: (Math.random() - 0.5) * 0.1,
      vy: 0.03 + Math.random() * 0.12,
      a: Math.random() * 0.5 + 0.12,
      tw: Math.random() * Math.PI * 2,
      tws: 0.006 + Math.random() * 0.016,
    }));
  }

  /* ---------- 矩阵雨 ---------- */
  function drawMatrix() {
    const tex = buildAtlas();
    const strength = dark ? 1 : 0.16;
    const glyphMax = GLYPHS.length - 1;

    // 先铺一层头部的加色柔光，形成“流下来”的光柱
    if (dark) {
      const gs = tex.glowSize;
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.4;
      for (let i = 0; i < columns.length; i++) {
        const col = columns[i];
        const hy = Math.floor(col.y) * cellH + cellH / 2;
        if (hy < -gs) continue;
        ctx.drawImage(tex.glow, col.x + cellW / 2 - gs / 2, hy - gs / 2, gs, gs);
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    }

    for (let i = 0; i < columns.length; i++) {
      const col = columns[i];
      const head = Math.floor(col.y);
      const tail = col.tail;

      for (let t = tail; t >= 0; t--) {
        const row = head - t;
        if (row < 0) continue;
        const y = row * cellH;
        if (y > h) continue;

        const alpha = Math.pow(1 - t / tail, 1.35) * strength;
        if (alpha < 0.02) continue;

        // 字形偶尔变化，避免每帧全量乱跳
        if (t === 0 || Math.random() < 0.06) {
          col.glyphs[t] = (Math.random() * glyphMax) | 0;
        }
        const idx = col.glyphs[t];

        ctx.globalAlpha = t === 0 ? Math.min(1, alpha + 0.72) : alpha;
        const src = t === 0 ? tex.head : tex.main;
        ctx.drawImage(src, idx * cellW, 0, cellW, cellH, col.x, y, cellW, cellH);
      }

      col.y += col.speed;
      if ((head - tail) * cellH > h) resetColumn(col, i);
    }

    ctx.globalAlpha = 1;
  }

  /* ---------- 星尘 ---------- */
  function drawStars() {
    const strength = dark ? 1 : 0.5;
    for (const s of stars) {
      s.tw += s.tws;
      s.x += s.vx;
      s.y += s.vy;
      if (s.y > h + 2) {
        s.y = -2;
        s.x = Math.random() * w;
      }
      if (s.x < -2) s.x = w + 2;
      if (s.x > w + 2) s.x = -2;

      const twinkle = 0.55 + Math.sin(s.tw) * 0.45;
      ctx.globalAlpha = s.a * twinkle * strength;
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  /* ---------- 透视网格 ---------- */
  function drawGrid() {
    const horizon = h * 0.55;
    const vpx = w * 0.5;
    const strength = dark ? 1 : 0.45;

    const glow = ctx.createRadialGradient(vpx, horizon, 0, vpx, horizon, h * 0.5);
    glow.addColorStop(0, rgba(0.18 * strength));
    glow.addColorStop(1, rgba(0));
    ctx.fillStyle = glow;
    ctx.fillRect(0, horizon - h * 0.4, w, h * 0.9);

    ctx.lineWidth = 1;
    ctx.strokeStyle = rgba(0.26 * strength);
    ctx.beginPath();
    for (let i = -14; i <= 14; i++) {
      ctx.moveTo(vpx + i * 26, horizon);
      ctx.lineTo(vpx + i * 210, h + 40);
    }
    ctx.stroke();

    ctx.beginPath();
    const rows = 16;
    for (let i = 0; i < rows; i++) {
      const p = ((i + gridOffset) % rows) / rows;
      const y = horizon + Math.pow(p, 2.4) * (h - horizon) * 1.1;
      if (y < horizon) continue;
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
    }
    ctx.strokeStyle = rgba(0.38 * strength);
    ctx.stroke();

    gridOffset = (gridOffset + 0.005) % 1;
  }

  function paint(ts) {
    if (!ctx) return;
    ctx.clearRect(0, 0, w, h);
    if (mode === 'matrix') drawMatrix();
    else if (mode === 'stars') drawStars(ts);
    else if (mode === 'grid') drawGrid();
  }

  function loop(ts) {
    if (document.hidden) {
      raf = 0;
      return;
    }
    raf = requestAnimationFrame(loop);
    if (ts - lastFrame < FRAME_GAP - 2) return;
    lastFrame = ts;
    paint(ts);
  }

  function start() {
    stop();
    if (!canvas || mode === 'none') return;
    if (REDUCED) {
      paint(performance.now());
      return;
    }
    raf = requestAnimationFrame(loop);
  }

  function stop() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  }

  /* ---------- 对外接口 ---------- */
  function set(nextMode) {
    mode = nextMode || 'none';
    if (mode === 'none') {
      stop();
      if (ctx) ctx.clearRect(0, 0, w, h);
      return;
    }
    start();
  }

  function setAccent(hex) {
    accent = hex || accent;
    atlasKey = '';
    if (REDUCED) paint(performance.now());
  }

  function setTheme(isDark) {
    dark = !!isDark;
    atlasKey = '';
    if (REDUCED) paint(performance.now());
  }

  function init(initialMode) {
    if (!canvas) return;
    resize();
    mode = initialMode || 'matrix';
    start();

    let resizeTimer = null;
    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(resize, 150);
    });

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) stop();
      else if (mode !== 'none') start();
    });
  }

  return { init, set, setAccent, setTheme, rgbToHex };
})();
