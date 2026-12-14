/**
 * 交互式命令行：真输入框、历史记录、Tab 补全、命令提示。
 * 依赖 index.js 提供的输出函数（echo / output / appendResBox / clearTerm ...）。
 */
const Term = (() => {
  let input = null;
  let form = null;
  let hintsEl = null;
  let hintList = [];
  let hintIdx = -1;
  let history = [];
  let hIdx = -1;
  let booted = false;

  /* ---------------- 命令表 ---------------- */
  const COMMANDS = {
    help: {
      desc: '列出可用命令',
      run() {
        output('可用命令：');
        const names = Object.keys(COMMANDS).sort();
        const width = Math.max(...names.map((n) => n.length)) + 3;
        names.forEach((name) => {
          output('  ' + name.padEnd(width, ' ') + COMMANDS[name].desc);
        });
        output('提示：↑↓ 翻历史，Tab 补全，Ctrl+L 清屏，/ 聚焦输入框');
      },
    },
    ls: {
      desc: '列出当前目录的内容',
      run() {
        output(blockFiles().concat(['date.sh', 'setting.sh']).join('    '));
      },
    },
    cat: {
      desc: '查看文件内容：cat <文件名>（ls 看有哪些）',
      run(args) {
        const file = (args[0] || '').toLowerCase();
        if (!file) {
          output('cat: 缺少文件名，试试 cat ' + (blockFiles()[0] || 'me.txt'));
          return;
        }
        const block = findBlock(file);
        if (!block) {
          output(`cat: ${file}: 没有这个文件`);
          return;
        }
        const rows = blockRows(block);
        if (!rows.length) output('(空文件)');
        else appendResBox(rows);
      },
    },
    links: {
      desc: '列出所有内容块里的链接',
      run() {
        const items = blocks().reduce((all, block) => all.concat((block.items || []).map(toResLink)), []);
        if (!items.length) {
          output('还没有配置链接');
          return;
        }
        output('所有链接：', 'accent');
        appendResBox(items);
      },
    },
    date: {
      desc: '显示当前时间',
      run() {
        output(getTime());
      },
    },
    neofetch: {
      desc: '打印系统信息横幅',
      run() {
        appendNode(neofetchNode());
      },
    },
    setting: {
      desc: '打开设置面板',
      run() {
        showSettings();
      },
    },
    theme: {
      desc: '切换主题：theme dark | light | auto',
      run(args) {
        const value = (args[0] || '').toLowerCase();
        const map = { dark: 1, light: 2, auto: 0 };
        if (!(value in map)) {
          output('用法：theme dark | light | auto');
          return;
        }
        setDarkStatus(map[value]);
        output(`主题已切换为 ${value}`, 'accent');
      },
    },
    set: {
      desc: '修改偏好：set bg|accent|sound|input <值>',
      run(args) {
        const key = (args[0] || '').toLowerCase();
        const value = (args[1] || '').toLowerCase();
        const keys = {
          bg: Object.keys(CONFIG.backgrounds),
          accent: Object.keys(CONFIG.accents),
          sound: ['on', 'off'],
          input: ['on', 'off'],
        };
        if (!keys[key]) {
          output('用法：set bg|accent|sound|input <值>');
          return;
        }
        if (!value || !keys[key].includes(value)) {
          output(`可选值：${keys[key].join(' | ')}`);
          return;
        }
        setPref(key, value);
        output(`${key} → ${value}`, 'accent');
      },
    },
    history: {
      desc: '查看命令历史',
      run() {
        if (!history.length) {
          output('还没有历史记录');
          return;
        }
        history.forEach((line, i) => output(`  ${String(i + 1).padStart(3, ' ')}  ${line}`));
      },
    },
    whoami: {
      desc: '你是谁？',
      run() {
        output(CONFIG.prompt.user + '（一个在浏览器里跑来跑去的进程）');
      },
    },
    ping: {
      desc: '假装 ping 一下：ping [host]',
      async run(args) {
        const host = args[0] || location.hostname || 'zxecsm';
        for (let i = 1; i <= 3; i++) {
          await sleep(420);
          output(
            `64 bytes from ${host}: icmp_seq=${i} ttl=64 time=${(Math.random() * 12 + 3).toFixed(1)} ms`,
          );
        }
        await sleep(220);
        output(`--- ${host} ping statistics ---`, 'dim');
        output('3 packets transmitted, 3 received, 0% packet loss', 'dim');
      },
    },
    version: {
      desc: '查看当前版本',
      async run() {
        const latest = await checkVersion();
        if (!latest) {
          output(`当前版本 ${window.__APP_VERSION__}（版本检测不可用）`);
          return;
        }
        if (latest === window.__APP_VERSION__) {
          output(`当前版本 ${latest} · 已是最新`);
        } else {
          output(`当前版本 ${window.__APP_VERSION__} · 线上最新 ${latest}（输入 update 应用）`, 'accent');
        }
      },
    },
    update: {
      desc: '检查并拉取最新版本',
      async run() {
        output('正在检查更新…', 'dim');
        const latest = await checkVersion();
        if (!latest) {
          output('检查失败，可能是网络问题');
          return;
        }
        if (latest === window.__APP_VERSION__) {
          output('已是最新版本', 'accent');
          return;
        }
        output(`发现新版本 ${latest}，正在刷新…`, 'accent');
        await sleep(500);
        reloadApp(latest);
      },
    },
    clear: {
      desc: '清空屏幕',
      run() {
        clearTerm();
      },
    },
    sudo: {
      desc: '???',
      run(args) {
        if (!args.length) {
          output('usage: sudo <command>');
          return;
        }
        output('root 已经在跑了，别再 sudo 了 :)', 'accent');
      },
    },
    exit: {
      desc: '想跑？',
      run() {
        output('这里没有出口。试试关闭标签页 :)', 'accent');
      },
    },
  };

  // 别名：首页里那些脚本名也能直接敲
  const ALIASES = {
    './links.sh': 'links',
    'links.sh': 'links',
    './date.sh': 'date',
    'date.sh': 'date',
    './setting.sh': 'setting',
    'setting.sh': 'setting',
    './settinglist.sh': 'setting',
  };

  /* ---------------- 工具 ---------------- */
  function toResLink(item) {
    return { type: 'link', name: item.name, link: item.url, logo: item.icon, local: item.local };
  }

  /* ---------------- 首页内容块 ---------------- */
  function blocks() {
    return (CONFIG.blocks || []).filter((block) => block && !block.hidden);
  }

  function blockFiles() {
    return blocks()
      .map((block) => block.file)
      .filter(Boolean);
  }

  function blockRows(block) {
    const rows = [];
    const texts = block.text == null ? [] : [].concat(block.text);
    texts.forEach((text) => rows.push({ type: 'text', text: String(text) }));
    (block.items || []).forEach((item) => rows.push(toResLink(item)));
    return rows;
  }

  function findBlock(name) {
    const raw = String(name || '').toLowerCase().replace(/^\.\//, '');
    if (!raw) return null;
    const bare = raw.replace(/\.(txt|sh|md)$/, '');
    return blocks().find((block) => {
      const file = String(block.file || '').toLowerCase();
      return file === raw || file.replace(/\.(txt|sh|md)$/, '') === bare;
    });
  }

  function commandNames() {
    return Object.keys(COMMANDS).sort();
  }

  function lookup(name) {
    const raw = name.toLowerCase();
    if (ALIASES[raw]) return COMMANDS[ALIASES[raw]];
    if (ALIASES[raw + '.sh']) return COMMANDS[ALIASES[raw + '.sh']];
    return COMMANDS[raw] || null;
  }

  /* ---------------- 输出 ---------------- */
  async function submit() {
    if (!input) return;
    const line = input.value.trim();
    input.value = '';
    hideHints();

    // 首页动画没播完时，先把它快进结束，避免输出串到动画中间
    skipAll();
    await whenRenderIdle();

    echo(line);
    if (!line) return;
    if (history[history.length - 1] !== line) {
      history.push(line);
      if (history.length > 50) history.shift();
      try {
        _setData('cmdHistory', history);
      } catch (e) {}
    }
    hIdx = -1;
    exec(line);
  }

  async function exec(line) {
    const parts = line.trim().split(/\s+/);
    const raw = parts[0];

    // 首页里显示的文件名 / 脚本名可以原样敲
    if (raw && (raw.startsWith('./') || raw.includes('.'))) {
      const block = findBlock(raw);
      if (block) {
        await COMMANDS.cat.run([block.file]);
        return;
      }
    }

    const cmd = lookup(raw);
    if (!cmd) {
      output(`zxecsm-sh: command not found: ${parts[0]}`);
      output('输入 help 看看到底有哪些命令');
      return;
    }
    try {
      await cmd.run(parts.slice(1), line);
    } catch (e) {
      output('执行出错：' + (e && e.message ? e.message : e));
    }
  }

  /* ---------------- 命令提示 ---------------- */
  function renderHints() {
    if (!input || !hintsEl) return;
    const value = input.value;
    if (!value || /\s$/.test(value)) {
      // 参数补全
      const [cmd, partial] = value.trim().split(/\s+/);
      const argMap = {
        cat: blockFiles(),
        theme: ['dark', 'light', 'auto'],
        set: ['bg', 'accent', 'sound', 'input'],
        ping: [],
        sudo: [],
      };
      const args = (argMap[cmd] || []).filter((a) => a.startsWith(partial || ''));
      hintList = args;
    } else {
      const token = value.trim().split(/\s+/)[0].toLowerCase();
      hintList = commandNames().filter((n) => n.startsWith(token));
    }

    if (!hintList.length) {
      hideHints();
      return;
    }

    hintIdx = -1;
    hintsEl.innerHTML = '';
    hintList.slice(0, 7).forEach((name, i) => {
      const row = document.createElement('div');
      row.className = 'hint';
      const left = document.createElement('span');
      left.className = 'hint-name';
      left.textContent = name;
      const right = document.createElement('span');
      right.className = 'hint-desc';
      right.textContent = COMMANDS[name] ? COMMANDS[name].desc : '';
      row.append(left, right);
      row.addEventListener('mousedown', (e) => {
        e.preventDefault();
        fill(name);
        if (COMMANDS[name] && name !== 'cat' && name !== 'theme' && name !== 'set') {
          submit();
        }
      });
      if (i === 0) row.classList.add('active');
      hintsEl.appendChild(row);
    });
    hintsEl.hidden = false;
  }

  function hideHints() {
    if (hintsEl) {
      hintsEl.hidden = true;
      hintsEl.innerHTML = '';
    }
    hintList = [];
    hintIdx = -1;
  }

  function highlight(delta) {
    if (!hintList.length || !hintsEl) return;
    hintIdx = (hintIdx + delta + hintList.length) % hintList.length;
    [...hintsEl.children].forEach((row, i) => {
      row.classList.toggle('active', i === hintIdx);
    });
  }

  function fill(text) {
    if (!input) return;
    input.value = text;
    input.focus();
    const needsSpace = ['cat', 'theme', 'set', 'ping', 'sudo'].includes(text);
    if (needsSpace) input.value += ' ';
    renderHints();
  }

  /* ---------------- 事件 ---------------- */
  function onKeyDown(e) {
    if (!input) return;
    if (e.key === 'Tab') {
      e.preventDefault();
      if (hintList.length) {
        const text = hintList[Math.max(hintIdx, 0)];
        fill(text);
        if (!['cat', 'theme', 'set', 'ping', 'sudo'].includes(text)) hideHints();
      } else {
        renderHints();
      }
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (hintList.length) {
        highlight(-1);
        return;
      }
      if (!history.length) return;
      hIdx = hIdx <= 0 ? history.length - 1 : hIdx - 1;
      input.value = history[hIdx];
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (hintList.length) {
        highlight(1);
        return;
      }
      if (!history.length || hIdx === -1) return;
      hIdx = hIdx + 1;
      if (hIdx >= history.length) {
        hIdx = -1;
        input.value = '';
      } else {
        input.value = history[hIdx];
      }
      return;
    }
    if (e.key === 'Escape') {
      hideHints();
      input.blur();
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      submit();
    }
  }

  function init() {
    input = document.getElementById('cmd_input');
    form = document.getElementById('term_input');
    hintsEl = document.getElementById('cmd_hints');
    if (!input || !form) return;

    try {
      const saved = _getData('cmdHistory');
      if (Array.isArray(saved)) history = saved;
    } catch (e) {}

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      submit();
    });
    input.addEventListener('keydown', onKeyDown);
    input.addEventListener('input', renderHints);
    input.addEventListener('blur', () => setTimeout(hideHints, 120));
    input.addEventListener('keydown', () => Sound.tick('type'));
    booted = true;
  }

  function runHelp() {
    if (booted) echo('help');
    COMMANDS.help.run();
  }

  function focus() {
    if (!booted || !input) return;
    if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) return;
    input.focus({ preventScroll: true });
    hideHints();
  }

  return { init, focus, commandNames, runHelp };
})();
