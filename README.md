# 弈境 · 3D 中国象棋

## [下载 Windows 免安装版 EXE（推荐）](https://github.com/hbcom2023/Xiangqi3D/releases/latest/download/Yijing-Xiangqi-Windows-x64.exe)

**Windows 10 / 11 x64 · 约 9 MB · 无需安装 Python**

下载后双击 `Yijing-Xiangqi-Windows-x64.exe` 即可开局。电脑需要支持 WebGL 2 的新版 Edge 或 Chrome。

[下载免安装 ZIP（含中文说明）](https://github.com/hbcom2023/Xiangqi3D/releases/latest/download/Yijing-Xiangqi-Windows-x64.zip) · [查看发行说明与文件校验值](https://github.com/hbcom2023/Xiangqi3D/releases/latest) · [图文教程](使用说明.md)

如果选择 ZIP，请先解压，再双击里面的 **弈境中国象棋.exe**。两个下载入口提供同一个游戏程序。

> GitHub 的 **Code → Download ZIP** 和 **Source code** 都是源码包，不含 EXE。想直接玩，请用上面的下载链接。

我做的第一款游戏。可以和电脑下棋，和朋友各执一方，也可以让两个大模型坐到棋盘两端，看看谁先走出妙手。

![弈境实机画面，红方选中左炮，棋盘显示合法落点](docs/board.jpg)

## 第一次玩

默认你执红先行，对手是本地电脑。点选一枚棋子，再点击亮起的落点。可以先把左炮平到中路。按 **M** 开关音效。离线人机和双人同屏都不需要 API Key。

## 选一局来下

| 想怎么玩 | 在哪里选 | 条件 |
| --- | --- | --- |
| 和本地电脑对弈 | 新对局 → 人机对弈 | 离线可玩，有三档难度 |
| 两人轮流下 | 新对局 → 双人同屏 | 一台电脑即可 |
| 观战电脑对弈 | 红黑双方都选本地电脑 | 离线可玩 |
| 和云模型下，或看两种模型对弈 | 模型设置 → 检测 → 新对局 | 有相应 API 权限，可能产生费用 |
| 和异地朋友对弈 | 好友 → 好友直连 | 两人各选自己的棋手，网络需允许直连 |
| 用六位房间号加入 | 好友 → 中继房间 | 双方使用同一个已部署的可信中继 |

## 好友没有 API Key 怎么玩

邀请人可以在「好友」里勾选共享，开放一到两个 DeepSeek 或 Kimi 型号。双方可以同盘对弈，朋友也可以单独开局。共享默认关闭，开启后初始额度为 20 次、30 分钟，可自行调整。用完额度可以接手亲自下。

- 邀请人的电脑负责请求模型，双方须保持游戏在线。朋友收到走法，密钥保存在邀请人一侧。
- 共享模型的费用由邀请人承担。请求次数跨局累计，失败也扣次数。平台按实际用量计费。
- 直连通过 WebRTC 建立，异地连接会查询 Cloudflare STUN。直连受网络条件影响，双方可能获知对方的 IP。
- 项目提供可选的中继程序，未提供公共中继。房间模式需要信任服务运营者，服务端能看到走法和型号。

## 给开发者

[下载源码 ZIP](https://github.com/hbcom2023/Xiangqi3D/archive/refs/heads/main.zip) · [开发与打包](docs/development.md) · [好友中继部署](docs/relay.md) · [更新记录](CHANGELOG.md)

源码版需要 Python 3.10 或更高版本。完整解压后双击 **启动弈境.bat**，或在项目目录运行 `python -B game.py`。游戏本体使用 Python 标准库，三维资源已随源码提供。

## 对局与反馈

支持悔棋、提示、旋转视角、走棋音效、复盘和导出棋谱。联机中的对局会限制悔棋和回放。规则采用休闲判定，复杂长捉判例和导入棋谱暂未实现。

欢迎通过 [Issues](https://github.com/hbcom2023/Xiangqi3D/issues) 反馈问题。请附上版本、玩法、复现步骤和错误提示，发图前请遮住密钥、完整游戏网址、配对码和个人资料。

三维渲染使用 [Three.js](https://threejs.org/)，其 [MIT 许可](web/vendor/LICENSE) 随源码保留。
