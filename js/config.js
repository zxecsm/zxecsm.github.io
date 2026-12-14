/**
 * ============================================================
 *  站点配置 —— 日常只改这一个文件就够了
 * ------------------------------------------------------------
 *  改完之后：把 /version.json 里的 version 加一，
 *  打开着的页面会自动发现新版本并热更新，无需手动刷新。
 * ============================================================
 */

const CONFIG = {
  /* ---------- 身份：决定提示符 root@zxecsm:~# 和 neofetch ---------- */
  prompt: {
    user: 'root',
    host: 'zxecsm',
    path: '~',
  },

  /* ---------- 首页文案 ---------- */
  endWord: 'Welcome to my homepage',

  /* ---------- 首页内容块 ----------
   * 首页按顺序执行这些“命令”，每个对象就是一段「命令 + 输出」。
   * 想加几块就加几块：复制一个对象，改 file / text / items 即可。
   *
   * file   必填，文件名：.txt 显示成 cat xxx.txt，.sh 显示成 ./xxx.sh
   * text   可选，字符串或字符串数组，显示成普通文字行（第一行会高亮）
   * items  可选，条目数组：{ name, url, icon?, local? }
   * cmd    可选，完全自定义显示的命令（优先于 file），比如 'watch ./status.sh'
   */
  blocks: [
    {
      file: 'me.txt',
      text: 'hakuna matata🪄',
      items: [
        {
          name: 'Github',
          url: 'https://github.com/zxecsm',
          icon: '/icon/github.png',
          local: 'http://127.0.0.1:55555',
        },
        {
          name: 'Email',
          url: 'mailto:zxecsm@outlook.com',
          icon: '/icon/email.png',
        },
      ],
    },
    {
      file: 'links.sh',
      items: [
        { name: '记事本', url: '/page/notepad', icon: '/icon/notepad.svg' },
        { name: '生成密码', url: '/page/getpd', icon: '/icon/pd.png' },
        { name: '2FA', url: '/page/2fa', icon: '/icon/2fa.svg' },
        { name: '数独', url: '/page/suduku', icon: '/icon/sudu.png' },
        { name: 'HTML转Markdown', url: '/page/htom', icon: '/icon/h.svg' },
        { name: '扫雷', url: '/page/bomb', icon: '/icon/bomb.svg' },
        { name: 'Bing', url: 'https://bing.com' },
      ],
    },
    // 再加一块的写法示例（取消注释就能用）：
    // {
    //   file: 'projects.txt',
    //   text: ['- zxecsm.github.io：你现在看到的这个终端主页', '- 更多项目还在写…'],
    //   items: [{ name: 'GitHub', url: 'https://github.com/zxecsm' }],
    // },
  ],

  /* ---------- 背景与强调色 ----------
   * 这里加一项，设置面板和 set 命令里就自动多一个选项
   */
  backgrounds: {
    matrix: '字符雨',
    stars: '星尘',
    grid: '网格',
    none: '关闭',
  },
  accents: {
    green: '#3ef07f',
    cyan: '#39d7ff',
    amber: '#ffb454',
  },
  accentNames: {
    green: '磷光绿',
    cyan: '电光蓝',
    amber: '琥珀',
  },

  /* ---------- 默认偏好（本地没有存档时使用）---------- */
  defaults: {
    dark: 1, // 0 随系统 / 1 开启 / 2 关闭（想跟随系统就改成 0）
    linkMode: 'row', // row 横向 / col 纵向
    inputEffect: true, // 打字机动画
    bg: 'matrix',
    accent: 'green',
    sound: false,
    visits: 0,
    firstSeen: 0,
  },

  /* ---------- 设置面板里出现的条目（顺序即显示顺序）---------- */
  settings: [
    { key: 'dark', label: '黑暗模式' },
    { key: 'linkMode', label: '排列模式' },
    { key: 'inputEffect', label: '模拟输入' },
    { key: 'sound', label: '键入音效' },
    { key: 'bg', label: '背景模式' },
    { key: 'accent', label: '强调色' },
  ],

  /* ---------- 打字机手感 ---------- */
  typing: {
    min: 16, // 单个字符最短间隔 ms
    max: 44, // 单个字符最长间隔 ms
    pauseChars: '，。、,.!?:;—',
    pauseMs: 130, // 遇到标点时的停顿
    lineGap: 200, // 每条命令之间的停顿
    typoRate: 0.08, // 每条命令打错一次的概率
    bootSpeed: 6, // boot 自检每字符间隔
  },

  /* ---------- boot 自检序列（按顺序逐行出现）---------- */
  boot: [
    'ZXECSM BIOS v{ver}',
    'CPU: virtual cortex @ 2.60GHz',
    'Memory check: 655360K',
    'Mounting /dev/homepage',
    'Loading /etc/zxecsm.conf',
    'Starting typing.service',
  ],

  /* ---------- neofetch 里的 ASCII 头图 ---------- */
  ascii: [
    '███████╗██╗  ██╗',
    '╚══███╔╝╚██╗██╔╝',
    '  ███╔╝  ╚███╔╝ ',
    ' ███╔╝   ██╔██╗ ',
    '███████╗██╔╝ ██╗',
    '╚══════╝╚═╝  ╚═╝',
  ],
};

// utils.js 里的 _getData 会读取这个兜底对象
const defaultLocalData = CONFIG.defaults;
