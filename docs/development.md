# 开发、测试与打包

[返回主页](../README.md) · [联机服务](relay.md)

## 在本机运行

```powershell
git clone https://github.com/hbcom2023/Xiangqi3D.git
Set-Location Xiangqi3D
python -B game.py
```

日常游戏只需 Python 3.10+ 和支持 WebGL 2 的新版 Chrome 或 Edge。Windows 可双击「启动弈境.bat」。HTML、Three.js 和着法引擎都在项目内。不要直接双击网页文件。

| 位置 | 用途 |
| --- | --- |
| `game.py`、`vault.py` | 回环 HTTP 服务、模型接口、共享次数和 Windows 密钥保存 |
| `web/rules.mjs`、`web/engine.mjs` | 合法着法、胜负判定、本地棋力搜索 |
| `web/scene.mjs`、`web/materials.mjs` | 3D 场景和材质 |
| `web/app.mjs`、`web/models.mjs` | 对局状态和棋手配置 |
| `web/share.mjs`、`web/relay.mjs` | 好友配对、同盘联机、共享模型、直连和中继 |
| `relay/` | 单独运行的可选中继服务 |
| `tests/`、`windows/` | 自动化检查和免安装版构建 |

## 测试

浏览器测试使用 Chrome 和 Node.js，开发时使用 Node.js 24。测试按顺序运行，模型调用使用本地模拟服务。测试结果保存在忽略的 `tests/results` 中。

```powershell
python -B tests/bridge.py -v
node tests/rules.mjs
npm.cmd ci --prefix tests/tools --ignore-scripts
node tests/keys.cjs
node tests/models.cjs
node tests/play.cjs
node tests/share.cjs
```

如需测试中继，请在当前 Python 环境安装可选依赖。测试会启动临时回环服务，模拟掉线并核对双方棋谱和共享额度。

```powershell
python -m pip install -r relay/requirements.txt
node tests/relay.cjs
```

## Windows x64 免安装版

在 Windows x64 上使用 Python 3.12 x64 构建。仓库已有图标。仅在替换图标后需要安装上述浏览器测试依赖并运行 `node windows/icon.cjs`。

```powershell
py -3.12 -m venv .build\win64
.\.build\win64\Scripts\python.exe -m pip install pyinstaller==6.22.3
.\.build\win64\Scripts\python.exe -B windows\build.py
```

`release/1.4.0` 下会生成单文件 EXE 和含说明、许可证的 ZIP。构建脚本逐个核验嵌入的网页资源，也会校验压缩包中的程序与实际产物一致。可用下列命令让两个独立的 EXE 测试窗口互相走棋。

```powershell
$env:YIJING_EXE = (Resolve-Path -LiteralPath '.\release\1.4.0\弈境中国象棋.exe').Path
node tests/share.cjs --both-packed
Remove-Item Env:YIJING_EXE
```

构建目录、模型凭据、临时文件、下载的依赖、个人棋谱和测试输出均不属于源码。提交时显式选择变更，先检查 `git diff --cached`。如果新增了游戏源码或教程图片，请在审查后同步更新文件清单。

## 发布 Windows 下载文件

游戏主页和图文教程使用 [GitHub 的最新发行版直链](https://docs.github.com/zh/repositories/releasing-projects-on-github/linking-to-releases)。更新版本时，先在单独的发布目录中准备两份经过测试的文件，保持以下附件名不变。

| 构建产物 | GitHub Releases 附件名 |
| --- | --- |
| 单文件 EXE | `Yijing-Xiangqi-Windows-x64.exe` |
| 含 EXE、中文说明和许可文件的 ZIP | `Yijing-Xiangqi-Windows-x64.zip` |

版本号写在发行标签和说明中。创建草稿后先核对附件的 SHA-256，再发布为最新正式版。发布后从项目主页分别下载文件，核对哈希以及 ZIP 中的 EXE。GitHub 自动生成的 Source code 文件只包含版本所对应的源码。

```powershell
Get-FileHash -Algorithm SHA256 -LiteralPath '.\Yijing-Xiangqi-Windows-x64.exe'
Get-FileHash -Algorithm SHA256 -LiteralPath '.\Yijing-Xiangqi-Windows-x64.zip'
```
