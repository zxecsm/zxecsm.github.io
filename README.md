# zxecsm.github.io

一个终端 / 极客风格的个人主页：开机自检、打字机输出、可交互的命令行、矩阵字符雨背景、neofetch。

## 视觉 / 性能

- 背景是 canvas 实时绘制：字符雨 / 星尘 / 透视网格，颜色跟随强调色；
- 全局 CRT 扫描线 + 噪点 + 暗角，终端窗口内还有一条缓慢扫过的发光线和四角 HUD 框线；
- 为了不“抖”：背景字形预烘焙成图集、限制 30fps；终端**没有用** `backdrop-filter`（背后是每帧重绘的 canvas，全屏模糊会拖垮渲染）；打字动画每帧最多写一次 DOM、滚动跟随也按帧合并；
- 页面切到后台会自动停掉背景和打字，切回来继续；
- 系统开了“减少动态效果”（`prefers-reduced-motion`）时，会关掉打字机、扫描线和闪烁光标。

## 改内容只改一个文件

```
js/config.js
```

里面按块写好了注释：

| 配置 | 作用 |
| --- | --- |
| `prompt` | 提示符 `root@zxecsm:~#` 和 neofetch 里的 user@host |
| `blocks` | **首页内容块**：每块一段「命令 + 输出」，想加几块加几块 |
| `endWord` | 首页结尾那句话 |
| `backgrounds` / `accents` | 背景和强调色选项，加一项设置面板和 `set` 命令里就多一个 |
| `defaults` | 首次访问时的默认偏好（深色、排列、动画、背景、音色、音效） |
| `settings` | 设置面板里显示哪些条目、什么顺序 |
| `typing` | 打字机手感：速度、标点停顿、打错字概率、boot 速度 |
| `boot` | 开机自检那几行（`{ver}` 会替换成当前版本号） |
| `ascii` | neofetch 左边的 ASCII 头图 |

### 首页内容块 `blocks`

一个对象 = 首页上一屏「命令 + 输出」，按数组顺序往下播，复制粘贴就能加：

```js
blocks: [
  {
    file: 'me.txt', // .txt 显示为 cat me.txt；.sh 显示为 ./xxx.sh
    text: 'hakuna matata🪄', // 可选，字符串或字符串数组；第一行会高亮
    items: [
      // 可选，链接/条目：name、url、icon?、local?
      { name: 'Github', url: 'https://github.com/zxecsm', icon: '/icon/github.png' },
    ],
  },
  {
    file: 'projects.txt',
    text: ['- 项目一：……', '- 项目二：……'],
  },
]
```

- `cmd` 可选，完全自定义显示的命令（比如 `'watch ./status.sh'`），优先级高于 `file`；
- `hidden: true` 可以让某块暂时不显示；
- 块里的文件名在终端里也能用：`ls` 会列出来，`cat projects.txt`、`./links.sh` 都能直接敲；
- `links` 命令会汇总所有块里的链接。

## 版本与“改了马上生效”

`version.json` 是唯一需要额外动的地方：

```json
{ "version": "2.12.0", "build": "2026-12-14" }
```

- 页面所有 `css` / `js` / 图标都由 `index.html` 里的加载器带上 `?v=<version>`，绕过浏览器强缓存；
- 已打开的页面每 60 秒、以及切回标签页时会重新读一次 `version.json`，发现版本变了就提示“发现新版本，正在热更新”并自动刷新；
- 所以流程是：**改 `js/config.js` → 把 `version.json` 里的 version 加一 → 打开着的页面自己就更新了**，不用手动强刷；
- 读不到 `version.json` 时会退化成时间戳，保证也拿到最新代码；
- 想在页面里手动查：命令行敲 `version` / `update`，或点右下角状态栏的版本号。

## 本地预览

路径都是绝对路径（`/css/index.css`），所以要用根目录起静态服务，不能直接双击 html：

```bash
npx serve .          # 或者
python -m http.server 5501
```

VS Code 里用 Live Server，端口已配在 `.vscode/settings.json`（5501）。

## 目录

```
index.html          终端外壳 + 版本化资源加载器
version.json        版本号（改这里触发热更新）
css/index.css       全部样式（已弃用 less，只维护这一份）
js/config.js        站点内容配置 ← 日常只改这个
js/index.js         渲染逻辑：打字机 / boot / 设置 / 版本检测
js/term.js          交互式命令行：命令表 / 历史 / Tab 补全 / 提示
js/bg.js            canvas 背景：字符雨 / 星尘 / 网格
js/audio.js         WebAudio 合成键击音
js/utils.js         通用工具函数
page/               各个子页面（记事本、2FA、数独……）
favicon.ico         站点图标（16–256 多尺寸，由 img/favicon.svg 渲染）
img/favicon.svg     图标源文件（矢量，改图标从这里改）
img/apple-touch-icon.png  iOS 添加到主屏幕用的图标
```

## 图标

图标是深色圆角底 + 霓虹 `>_` + HUD 角标 / 字符雨纹理，源文件是 `img/favicon.svg`。
改完矢量图后重新导出 `favicon.ico`（多尺寸）和 `img/apple-touch-icon.png`（180×180），再把 `version.json` 的版本加一即可。

## 快捷键

| 键 | 作用 |
| --- | --- |
| `/` 或 `Ctrl+K` | 聚焦命令输入框 |
| `↑` `↓` | 翻命令历史（有提示时上下选提示） |
| `Tab` | 补全命令 / 参数 |
| `Ctrl+L` 或 `Esc` | 清屏 |
| `C` | 切换本地 / 远程模式 |
| `D` | 切换深浅色 |
| `N` | 打印 neofetch |
| `?` | 命令列表 |
