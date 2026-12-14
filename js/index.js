/* ============================================================
 * 主页逻辑：打字机 / boot 自检 / 设置 / 版本热更新
 * 内容都写在 js/config.js，这里只负责怎么显示
 * ============================================================ */

const box = document.querySelector('#box');
const alertBox = document.querySelector('#alert_box');
const changeModeBtn = document.querySelector('#change_mode_btn');
const termEl = document.querySelector('#term');

/* ---------------- 状态 ---------------- */
let darkStatus = 0; // 0 随系统 / 1 开 / 2 关
let linkMode = 'row';
let inputEffect = true;
let bgMode = 'matrix';
let accentKey = 'green';
let soundOn = false;
let visits = 0;
let firstSeen = 0;

let HASH = queryURLParams(myOpen()).HASH;
let isLocalMode = false;
let isEnd = false;
let skipInput = false;
let alertTimer = null;
let liveToken = 0; // 每次重渲染自增，用于中断旧的打字流程
let bootDone = false;
let versionChecking = false;

/* ---------------- 可中断的 sleep ---------------- */
const sleeping = new Set();

function sleep(ms) {
  if (skipInput || !(ms > 0)) return Promise.resolve();
  return new Promise((resolve) => {
    const rec = { resolve };
    rec.timer = setTimeout(() => {
      sleeping.delete(rec);
      resolve();
    }, ms);
    sleeping.add(rec);
  });
}

function flushSleep() {
  sleeping.forEach((rec) => {
    clearTimeout(rec.timer);
    rec.resolve();
  });
  sleeping.clear();
}

// 立刻结束当前动画（点击 / 按键 / 敲命令时）
function skipAll() {
  if (skipInput) return;
  skipInput = true;
  flushSleep();
}

/* ---------------- 小工具 ---------------- */
function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text != null) node.textContent = text;
  return node;
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

function promptNodes() {
  const frag = document.createDocumentFragment();
  frag.append(
    el('span', 'p-user', CONFIG.prompt.user),
    el('span', 'p-sep', '@'),
    el('span', 'p-host', CONFIG.prompt.host),
    el('span', 'p-sep', ':'),
    el('span', 'p-path', CONFIG.prompt.path),
    el('span', 'p-sym', '#'),
  );
  return frag;
}

function nearBottom() {
  return box.scrollHeight - box.scrollTop - box.clientHeight < 60;
}

/* 滚动跟随：每帧最多写一次 scrollTop，避免逐字符触发布局抖动 */
let stickBottom = true;
let scrollRaf = 0;

function followScroll() {
  if (!stickBottom || scrollRaf) return;
  const apply = () => {
    scrollRaf = 0;
    if (stickBottom) box.scrollTop = box.scrollHeight;
  };
  scrollRaf = requestAnimationFrame(apply);
  // rAF 被节流时的兜底
  setTimeout(() => {
    if (scrollRaf) {
      cancelAnimationFrame(scrollRaf);
      apply();
    }
  }, 60);
}

box.addEventListener(
  'scroll',
  () => {
    // 用户自己往上翻时就不再粘底，翻回底部后恢复
    stickBottom = nearBottom();
  },
  { passive: true },
);

function appendNode(node) {
  box.appendChild(node);
  followScroll();
  return node;
}

// 等一帧，所有打字动画共用，避免每个字符各自触发一次布局
// rAF 被节流时（后台标签、省电模式、无头浏览器）用定时器兜底，保证动画不会卡死
function frame() {
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      resolve();
    };
    requestAnimationFrame(finish);
    setTimeout(finish, 50);
  });
}

function clearTerm() {
  liveToken++;
  skipInput = false;
  stickBottom = true;
  box.innerHTML = '';
}

/* ---------------- 输出 ---------------- */
// 一行提示符 + 命令（立即出现）
function echo(text, cls) {
  const line = el('div', 'line');
  line.appendChild(promptNodes());
  line.appendChild(el('span', 'cmd' + (cls ? ' ' + cls : ''), text));
  appendNode(line);
  return line;
}

// 普通输出行
function output(text, cls) {
  const line = el('div', 'line out' + (cls ? ' ' + cls : ''), text);
  appendNode(line);
  return line;
}

const WRONG_CHARS = '@#$%&*!?/\\|<>~^';

// 一行逐字打出来：每帧最多推进一步，DOM 每帧只写一次
async function typeLine(text, token) {
  const line = el('div', 'line');
  line.appendChild(promptNodes());
  const cmd = el('span', 'cmd');
  const caret = el('span', 'caret');
  line.append(cmd, caret);
  appendNode(line);

  const t = CONFIG.typing;
  const chars = Array.from(text);

  let out = '';
  let i = 0;
  let typo = '';
  let typoAt =
    Math.random() < t.typoRate ? 2 + Math.floor(Math.random() * Math.max(1, chars.length - 4)) : -1;
  let wait = rand(t.min, t.max);
  let acc = 0;
  let last = performance.now();

  while (i < chars.length) {
    if (token !== liveToken) {
      caret.remove();
      return line;
    }
    if (skipInput) break;

    await frame();
    const now = performance.now();
    acc += Math.min(now - last, 120);
    last = now;
    if (acc < wait) continue;
    acc = 0;

    // 先露一个错字，下一帧再退掉
    if (typo) {
      typo = '';
      cmd.textContent = out;
      wait = rand(45, 80);
      continue;
    }
    if (i === typoAt) {
      typoAt = -1;
      typo = WRONG_CHARS[Math.floor(Math.random() * WRONG_CHARS.length)];
      cmd.textContent = out + typo;
      Sound.tick('type');
      wait = rand(75, 130);
      continue;
    }

    const ch = chars[i++];
    out += ch;
    cmd.textContent = out;
    Sound.tick('type');
    wait = t.pauseChars.includes(ch) ? t.pauseMs : rand(t.min, t.max);
    followScroll();
  }

  if (token !== liveToken) {
    caret.remove();
    return line;
  }

  cmd.textContent = text;
  caret.remove();
  followScroll();
  return line;
}

// 只按键击节奏露字（boot 自检用），一帧内可推进多个字符
async function typeInto(node, text, token, perChar) {
  const chars = Array.from(text);
  let i = 0;
  let wait = perChar;
  let acc = wait;
  let last = performance.now();

  while (i < chars.length) {
    if (token !== liveToken || skipInput) break;
    await frame();
    const now = performance.now();
    acc += Math.min(now - last, 120);
    last = now;
    if (acc < wait) continue;

    let guard = 0;
    while (acc >= wait && i < chars.length && guard < 8) {
      acc -= wait;
      i++;
      guard++;
    }
    node.textContent = chars.slice(0, i).join('');
    followScroll();
  }

  node.textContent = text;
  followScroll();
  return token === liveToken;
}

const SPINNER = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];

async function withSpinner(label) {
  if (skipInput) return;
  const line = el('div', 'line spinner');
  const icon = el('span', 'spin', SPINNER[0]);
  line.append(icon, el('span', 'spin-text', ' ' + label));
  appendNode(line);
  let i = 0;
  const timer = setInterval(() => {
    i = (i + 1) % SPINNER.length;
    icon.textContent = SPINNER[i];
  }, 80);
  await sleep(rand(240, 460));
  clearInterval(timer);
  line.remove();
}

/* ---------------- 结果渲染 ---------------- */
function toResLink(item) {
  return { type: 'link', name: item.name, link: item.url, logo: item.icon, local: item.local };
}

function createLink(item) {
  const row = el('div', 'res');
  row.dataset.type = 'link';
  if (linkMode === 'row') row.classList.add('link');
  row.title = isLocalMode ? item.local || item.link : item.link;

  const url = item.logo || (item.link && getFavicon(item.link));
  if (url) {
    const logoEl = el('div', 'logo');
    row.appendChild(logoEl);
    loadImg(url)
      .then(() => {
        logoEl.style.backgroundImage = `url("${url}")`;
      })
      .catch(() => {
        logoEl.style.backgroundImage = 'url("/img/default-icon.png")';
      });
  }

  const span = el('span', 'cursor', item.name);
  span.dataset.link = item.link || '';
  if (item.local) span.dataset.local = item.local;
  row.appendChild(span);
  return row;
}

function createRes(res) {
  const wrap = el('div', 'res_box');
  res.forEach((item) => {
    let row = null;
    if (item.type === 'link') {
      row = createLink(item);
    } else if (item.type === 'text') {
      row = el('div', 'res');
      row.dataset.type = 'text';
      row.appendChild(el('span', 'text', item.text));
    } else if (item.type === 'date') {
      row = el('div', 'res');
      row.dataset.type = 'date';
      row.appendChild(el('span', 'dateinfo', getTime()));
    } else if (item.type === 'action') {
      row = el('div', 'res');
      row.dataset.type = 'action';
      row.dataset.action = item.action;
      row.appendChild(el('span', 'cursor', item.text));
      if (item.hint) row.appendChild(el('span', 'val', item.hint));
    }
    if (row) wrap.appendChild(row);
  });
  return wrap;
}

async function appendResBox(res) {
  const wrap = createRes(res);
  wrap.classList.add('fade');
  appendNode(wrap);

  // 用 transition-delay 做逐行淡入，避免一堆 setTimeout（后台标签还会被节流）
  const rows = [...wrap.children];
  rows.forEach((row, i) => {
    row.style.transitionDelay = i * 45 + 'ms';
  });
  void wrap.offsetHeight;
  rows.forEach((row) => row.classList.add('show'));
  return wrap;
}

/* ---------------- 首页内容块 ---------------- */
function blockRows(block) {
  const rows = [];
  const texts = block.text == null ? [] : [].concat(block.text);
  texts.forEach((text) => rows.push({ type: 'text', text: String(text) }));
  (block.items || []).forEach((item) => rows.push(toResLink(item)));
  return rows;
}

function blockCommand(block) {
  if (block.cmd) return block.cmd;
  const file = block.file || 'block.txt';
  return /\.sh$/i.test(file) ? './' + file : 'cat ' + file;
}

function homeBlocks() {
  return (CONFIG.blocks || []).filter((block) => block && !block.hidden);
}

/* ---------------- 首页命令 ---------------- */
function homeCommands() {
  const blocks = homeBlocks()
    .map((block) => ({ cmd: blockCommand(block), res: () => blockRows(block) }))
    .filter((item) => item.res().length);

  return [
    ...blocks,
    { cmd: './date.sh', res: () => [{ type: 'date' }] },
    { cmd: './setting.sh', res: () => [{ type: 'action', action: 'setting', text: '设置' }] },
  ];
}

/* ---------------- 渲染忙碌状态（供命令行等待） ---------------- */
let renderIdleResolve = null;
let renderIdlePromise = Promise.resolve();

function markBusy() {
  if (!renderIdleResolve) {
    renderIdlePromise = new Promise((resolve) => {
      renderIdleResolve = resolve;
    });
  }
}

function markIdle() {
  if (renderIdleResolve) {
    renderIdleResolve();
    renderIdleResolve = null;
  }
}

function whenRenderIdle() {
  return renderIdlePromise;
}

async function renderHome(immediate, withBoot) {
  const token = ++liveToken;
  markBusy();
  skipInput = false;
  stickBottom = true;
  isEnd = false;
  box.innerHTML = '';

  try {
    if (withBoot) await bootSequence(token);

    for (const item of homeCommands()) {
      if (token !== liveToken) return;
      if (immediate) echo(item.cmd);
      else await typeLine(item.cmd, token);

      if (token !== liveToken) return;
      if (!immediate && inputEffect) await withSpinner('executing ' + item.cmd);

      if (token !== liveToken) return;
      await appendResBox(item.res());

      if (!immediate) await sleep(CONFIG.typing.lineGap);
    }

    if (token !== liveToken) return;
    if (immediate) echo(CONFIG.endWord, 'accent');
    else await typeLine(CONFIG.endWord, token);

    if (token !== liveToken) return;
    isEnd = true;
    skipInput = false;
  } finally {
    markIdle();
  }

  focusInput();
}

/* ---------------- boot 自检 ---------------- */
async function bootSequence(token) {
  if (!inputEffect || prefersReducedMotion()) return;

  const wrap = el('div', 'boot');
  appendNode(wrap);
  const fieldWidth = 46;

  for (const raw of CONFIG.boot) {
    const text = String(raw).replace('{ver}', window.__APP_VERSION__ || '');
    if (token !== liveToken) return;
    const line = el('div', 'boot-line');
    const label = el('span', 'boot-label');
    const status = el('span', 'boot-ok');
    line.append(label, status);
    wrap.appendChild(line);
    followScroll();

    const done = await typeInto(label, text, token, CONFIG.typing.bootSpeed);
    if (!done || token !== liveToken) return;

    const dots = Math.max(2, fieldWidth - text.length);
    label.textContent = text + '.'.repeat(dots);
    followScroll();
    await sleep(60);
    status.textContent = '[  OK  ]';
    await sleep(50);
  }

  if (token !== liveToken) return;
  wrap.appendChild(el('div', 'boot-line boot-done', 'boot complete · 载入主页…'));
  await sleep(240);
}

/* ---------------- 设置 ---------------- */
const SETTING_VALUES = {
  dark: () => ['随系统', '已开启', '已关闭'][darkStatus],
  linkMode: () => (linkMode === 'row' ? '横向排列' : '纵向排列'),
  inputEffect: () => (inputEffect ? '已开启' : '已关闭'),
  sound: () => (soundOn ? '已开启' : '已关闭'),
  bg: () => CONFIG.backgrounds[bgMode] || bgMode,
  accent: () => CONFIG.accentNames[accentKey] || accentKey,
};

function showSettings() {
  ++liveToken;
  skipInput = false;
  stickBottom = true;
  setHash('setting');
  box.innerHTML = '';

  echo('./setting.sh');
  output('点击任意一项切换，改动立即生效', 'dim');

  const wrap = el('div', 'res_box fade');
  CONFIG.settings.forEach((s) => {
    const row = el('div', 'res setting');
    row.dataset.type = 'action';
    row.dataset.action = 'setting:' + s.key;
    row.appendChild(el('span', 'cursor', s.label));
    row.appendChild(el('span', 'val', SETTING_VALUES[s.key]()));
    wrap.appendChild(row);
  });

  const back = el('div', 'res setting');
  back.dataset.type = 'action';
  back.dataset.action = 'back';
  back.appendChild(el('span', 'cursor', '返回'));
  wrap.appendChild(back);

  appendNode(wrap);
  const rows = [...wrap.children];
  rows.forEach((row, i) => {
    row.style.transitionDelay = i * 35 + 'ms';
  });
  void wrap.offsetHeight;
  rows.forEach((row) => row.classList.add('show'));

  isEnd = true;
  focusInput();
}

function refreshSettingRows() {
  box.querySelectorAll('.res.setting').forEach((row) => {
    const key = (row.dataset.action || '').replace('setting:', '');
    const val = row.querySelector('.val');
    if (val && SETTING_VALUES[key]) val.textContent = SETTING_VALUES[key]();
  });
}

function cycle(list, current) {
  const i = list.indexOf(current);
  return list[(i + 1) % list.length];
}

function setDarkStatus(status) {
  darkStatus = status;
  _setData('dark', darkStatus);
  applyTheme();
}

function toggleSetting(key) {
  if (key === 'dark') setDarkStatus((darkStatus + 1) % 3);
  else if (key === 'linkMode') {
    linkMode = linkMode === 'row' ? 'col' : 'row';
    _setData('linkMode', linkMode);
  } else if (key === 'inputEffect') {
    inputEffect = !inputEffect;
    _setData('inputEffect', inputEffect);
  } else if (key === 'sound') {
    soundOn = !soundOn;
    Sound.setOn(soundOn);
    _setData('sound', soundOn);
    if (soundOn) Sound.tick('blip');
  } else if (key === 'bg') {
    bgMode = cycle(Object.keys(CONFIG.backgrounds), bgMode);
    BG.set(bgMode);
    _setData('bg', bgMode);
  } else if (key === 'accent') {
    accentKey = cycle(Object.keys(CONFIG.accents), accentKey);
    applyAccent();
    _setData('accent', accentKey);
  }
  refreshSettingRows();
}

// 给 set 命令用
function setPref(key, value) {
  if (key === 'bg' && CONFIG.backgrounds[value]) {
    bgMode = value;
    BG.set(bgMode);
    _setData('bg', bgMode);
  } else if (key === 'accent' && CONFIG.accents[value]) {
    accentKey = value;
    applyAccent();
    _setData('accent', accentKey);
  } else if (key === 'sound') {
    soundOn = value === 'on';
    Sound.setOn(soundOn);
    _setData('sound', soundOn);
  } else if (key === 'input') {
    inputEffect = value === 'on';
    _setData('inputEffect', inputEffect);
  }
  refreshSettingRows();
}

/* ---------------- 主题 / 强调色 ---------------- */
function isDarkNow() {
  if (darkStatus === 1) return true;
  if (darkStatus === 2) return false;
  return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
}

function applyTheme() {
  const dark = isDarkNow();
  document.documentElement.classList.toggle('dark', dark);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', dark ? '#040806' : '#eef2ee');
  if (window.BG) BG.setTheme(dark);
}

function applyAccent() {
  document.documentElement.setAttribute('data-accent', accentKey);
  document.documentElement.style.setProperty('--accent', CONFIG.accents[accentKey]);
  if (window.BG) BG.setAccent(CONFIG.accents[accentKey]);
}

/* ---------------- neofetch ---------------- */
function uptimeText() {
  if (!firstSeen) return '0s';
  const s = Math.max(0, Math.floor((Date.now() - firstSeen) / 1000));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  return `${d}d ${h}h ${m}m`;
}

function neofetchNode() {
  const wrap = el('div', 'neofetch');
  wrap.appendChild(el('pre', 'nf-ascii', CONFIG.ascii.join('\n')));
  const info = el('div', 'nf-info');

  let timezone = '';
  try {
    timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
  } catch (e) {}

  const rows = [
    ['user@host', `${CONFIG.prompt.user}@${CONFIG.prompt.host}`],
    ['OS', 'GitHub Pages · static'],
    ['Shell', 'zxecsm-sh ' + (window.__APP_VERSION__ || 'dev')],
    ['Theme', `${CONFIG.accentNames[accentKey]} · ${isDarkNow() ? 'dark' : 'light'}`],
    ['Version', window.__APP_VERSION__ || 'dev'],
    ['Uptime', uptimeText()],
    ['Visits', String(visits)],
    ['Screen', `${window.innerWidth}x${window.innerHeight} @${Math.round(window.devicePixelRatio || 1)}x`],
    ['Locale', navigator.language],
    ['Timezone', timezone],
  ];

  rows.forEach(([key, value], i) => {
    const row = el('div', 'nf-row');
    if (i === 0) row.classList.add('nf-head');
    row.append(el('span', 'nf-key', key), el('span', 'nf-val', value));
    info.appendChild(row);
  });

  wrap.appendChild(info);
  return wrap;
}

/* ---------------- 交互 ---------------- */
function onBoxClick(e) {
  const row = e.target.closest ? e.target.closest('.res') : null;
  skipAll();
  focusInput();
  if (!row) return;

  const type = row.dataset.type;
  if (type === 'link') {
    const span = row.querySelector('[data-link]');
    const link = span && span.dataset.link;
    const local = span && span.dataset.local;
    const url = isLocalMode ? local || link : link;
    if (url) myOpen(url, '_blank');
  } else if (type === 'action') {
    const action = row.dataset.action || '';
    if (action === 'setting') {
      showSettings();
    } else if (action === 'back') {
      setHash('');
      renderHome(!inputEffect);
    } else if (action.indexOf('setting:') === 0) {
      toggleSetting(action.slice(8));
    }
  }
}

// 只改 hash，不触发整页刷新
function setHash(value) {
  const url = location.pathname + location.search + (value ? '#' + value : '');
  try {
    history.replaceState(null, '', url);
  } catch (e) {
    location.hash = value;
  }
  HASH = value;
}

function toggleLocalMode() {
  if (!isEnd) return;
  isLocalMode = !isLocalMode;
  changeModeBtn.className = `bar-btn iconfont ${isLocalMode ? 'icon-neiwang' : 'icon-liantongwaiwang'}`;
  const net = document.querySelector('#status_net');
  if (net) net.textContent = isLocalMode ? 'local' : 'remote';
  termEl.classList.toggle('is-local', isLocalMode);
  alertMsg(isLocalMode ? '本地模式' : '远程模式');
  if (HASH !== 'setting') renderHome(true);
}

function focusInput() {
  if (!bootDone) return;
  Term.focus();
}

function alertMsg(msg) {
  if (alertTimer) clearTimeout(alertTimer);
  alertBox.textContent = msg;
  alertBox.classList.add('show');
  alertTimer = setTimeout(() => alertBox.classList.remove('show'), 1700);
}

/* ---------------- 版本 ---------------- */
const VERSION_POLL = 60000;

async function checkVersion(opts) {
  const { auto = false, force = false } = opts || {};
  if (versionChecking) return null;
  versionChecking = true;
  try {
    const res = await fetch('/version.json?t=' + Date.now(), { cache: 'no-store' });
    if (!res.ok) return null;
    const data = await res.json();
    const latest = String(data.version || '');
    const current = String(window.__APP_VERSION__ || '');
    if (!latest || !current) return latest || null;
    if (latest !== current) {
      if (auto && !window.__VERSION_FALLBACK__) {
        alertMsg(`发现新版本 ${latest}，正在热更新…`);
        setTimeout(() => reloadApp(latest), 900);
      } else if (force) {
        reloadApp(latest);
      }
    }
    return latest;
  } catch (e) {
    return null;
  } finally {
    versionChecking = false;
  }
}

function reloadApp(version) {
  const url = `${location.pathname}?v=${encodeURIComponent(version)}${location.hash || ''}`;
  location.replace(url);
}

function startVersionWatch() {
  setInterval(() => {
    if (document.hidden) return;
    checkVersion({ auto: true });
  }, VERSION_POLL);
}

/* ---------------- 时钟 / 状态栏 ---------------- */
function startClock() {
  const clockEl = document.querySelector('#status_clock');
  const uptimeEl = document.querySelector('#status_uptime');
  let last = 0;

  const tick = (ts) => {
    requestAnimationFrame(tick);
    if (document.hidden || ts - last < 1000) return;
    last = ts;
    const now = new Date();
    if (clockEl) clockEl.textContent = `${pad2(now.getHours())}:${pad2(now.getMinutes())}:${pad2(now.getSeconds())}`;
    if (uptimeEl) uptimeEl.textContent = 'uptime ' + uptimeText();
    box.querySelectorAll('.dateinfo').forEach((node) => {
      node.textContent = getTime();
    });
  };

  requestAnimationFrame(tick);
}

function bumpStats() {
  visits = Number(_getData('visits') || 0) + 1;
  firstSeen = Number(_getData('firstSeen') || 0);
  if (!firstSeen) {
    firstSeen = Date.now();
    _setData('firstSeen', firstSeen);
  }
  _setData('visits', visits);
}

function fillChrome() {
  const u = document.querySelector('#p_user');
  const h = document.querySelector('#p_host');
  const p = document.querySelector('#p_path');
  if (u) u.textContent = CONFIG.prompt.user;
  if (h) h.textContent = CONFIG.prompt.host;
  if (p) p.textContent = CONFIG.prompt.path;

  const title = document.querySelector('.term-title');
  if (title) title.textContent = `${CONFIG.prompt.user}@${CONFIG.prompt.host}:${CONFIG.prompt.path}`;
  document.title = `${CONFIG.prompt.user}@${CONFIG.prompt.host}:~`;

  const ver = document.querySelector('#status_ver');
  if (ver) ver.textContent = 'v' + (window.__APP_VERSION__ || 'dev');
}

/* ---------------- 偏好读写 ---------------- */
function loadPrefs() {
  darkStatus = Number(_getData('dark') || 0);
  linkMode = _getData('linkMode') || 'row';
  inputEffect = _getData('inputEffect') !== false;
  bgMode = _getData('bg') || 'matrix';
  accentKey = _getData('accent') || 'green';
  soundOn = !!_getData('sound');
  if (!CONFIG.backgrounds[bgMode]) bgMode = 'matrix';
  if (!CONFIG.accents[accentKey]) accentKey = 'green';
}

/* ---------------- 事件绑定 ---------------- */
function bindEvents() {
  box.addEventListener('click', onBoxClick);
  changeModeBtn.addEventListener('click', toggleLocalMode);

  const helpBtn = document.querySelector('#btn_help');
  if (helpBtn) {
    helpBtn.addEventListener('click', () => {
      skipAll();
      Term.runHelp();
    });
  }

  const verEl = document.querySelector('#status_ver');
  if (verEl) {
    verEl.addEventListener('click', async () => {
      const latest = await checkVersion();
      if (!latest) {
        alertMsg('版本检测不可用');
      } else if (latest === window.__APP_VERSION__) {
        alertMsg('已是最新版本 v' + latest);
      }
    });
  }

  document.addEventListener('keydown', (e) => {
    const tag = (e.target.tagName || '').toLowerCase();
    const typingInInput = tag === 'input' || tag === 'textarea';
    const meta = e.ctrlKey || e.metaKey;

    // 这两个快捷键在输入框里也要生效
    if (meta && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      skipAll();
      focusInput();
      return;
    }
    if (meta && e.key.toLowerCase() === 'l') {
      e.preventDefault();
      clearTerm();
      return;
    }

    if (typingInInput) return;

    if (e.key === 'Escape') {
      skipAll();
      return;
    }
    if (e.key === '/') {
      e.preventDefault();
      skipAll();
      focusInput();
      return;
    }
    if (e.key === '?') {
      skipAll();
      Term.runHelp();
      return;
    }

    const key = e.key.toLowerCase();
    if (key === 'c') {
      toggleLocalMode();
      return;
    }
    if (key === 'd') {
      skipAll();
      toggleSetting('dark');
      refreshSettingRows();
      return;
    }
    if (key === 'n') {
      skipAll();
      appendNode(neofetchNode());
      return;
    }

    skipAll();
    focusInput();
  });

  document.addEventListener('visibilitychange', () => {
    const icon = document.querySelector("link[rel*='icon']");
    if (document.visibilityState === 'hidden') {
      document.title = 'sleeping...';
      if (icon) icon.href = '/img/icon.svg';
      return;
    }
    document.title = `${CONFIG.prompt.user}@${CONFIG.prompt.host}:~`;
    if (icon) icon.href = '/img/icon1.svg';
    if (bootDone) checkVersion({ auto: true });
  });

  try {
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
      if (darkStatus !== 0) return;
      applyTheme();
    });
  } catch (e) {}
}

/* ---------------- 启动 ---------------- */
async function boot() {
  if (HASH === 'setting') {
    showSettings();
  } else {
    await renderHome(!inputEffect || prefersReducedMotion(), true);
  }

  bootDone = true;
  focusInput();
  checkVersion({ auto: true });
}

function main() {
  loadPrefs();
  applyTheme();
  applyAccent();
  bumpStats();
  fillChrome();
  Sound.setOn(soundOn);
  BG.init(bgMode);
  Term.init();
  bindEvents();
  startClock();
  startVersionWatch();
  boot();
}

main();

// 获取时间字符串（保留原来首页的日期格式）
function getTime() {
  return formatDate({
    template: '{0}-{1}-{2} {3}:{4}:{5} 星期{6}',
  });
}
