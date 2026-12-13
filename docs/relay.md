# 六位房间与中继服务

[主页](../README.md) · [玩家操作图解](../使用说明.md)

直连失败时，可以让两台电脑分别连接同一个 WebSocket 中继。仓库内的中继程序是可选组件，默认不开启，项目没有公共服务地址。普通玩家只需知道可信服务的地址。

## 在一台电脑上试用

在项目根目录打开 PowerShell。以下服务只绑定本机，适合用两个窗口测试，不可将这个本地地址发给异地朋友。

```powershell
python -m venv .relay-env
.\.relay-env\Scripts\python.exe -m pip install -r relay\requirements.txt
.\.relay-env\Scripts\python.exe -B relay\server.py
```

看到 `Relay ready 8765` 后，打开两份游戏。双方都选择「好友 → 中继房间」，填写 `ws://127.0.0.1:8765/xiangqi`。一方创建房间，另一方加入。私下核对双方显示的核对码，再由邀请人确认连接。测试结束可按 Ctrl+C 关闭中继。

## 给异地朋友使用

1. 在自己管理的服务器上准备 Python 3.10 或更高版本，以及指向这台服务器的域名。使用独立的低权限用户运行服务。只需要上传 `relay` 目录，不需要上传任何模型凭据。
2. 在含有 `relay` 子目录的路径中建立 Python 环境并启动。下面是 Linux 示例。

   ```sh
   python3 -m venv .relay-env
   .relay-env/bin/python -m pip install -r relay/requirements.txt
   .relay-env/bin/python -B relay/server.py
   ```

3. 保持服务运行，在同一主机使用支持 WebSocket 的反向代理提供 TLS。若使用 Caddy，可在自己的配置中增加如下站点。将示例域名换成你管理的域名，先检查配置再加载。证书签发和反向代理条件参见 [Caddy 自动 HTTPS](https://caddyserver.com/docs/automatic-https) 与 [反向代理文档](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy)。

   ```caddyfile
   chess.example.com {
       reverse_proxy /xiangqi 127.0.0.1:8765
   }
   ```

4. 两边填写 `wss://chess.example.com/xiangqi`，把域名换成实际值。公网模式只接受 WSS。不要把本机游戏的 HTTP 端口、模型接口、浏览器地址或游戏令牌作为中继地址。不要在地址中附加口令或参数。
5. 先用两台处在不同网络的电脑下两步，不开共享。检查两端棋谱一致后，再决定是否开放模型。部署时可在反向代理限制连接频率和允许访问的来源网络。

## 运行边界

- 中继转发棋步、选手标签和状态，WSS 加密客户端到中继的连接。中继运营者有能力查看或修改传输内容，请仅使用可信服务。房间号和核对码由该服务生成，不能替代对运营者的信任。
- 只有邀请人确认后，游戏才会按所选型号和次数在邀请人的本机建立共享授权。本机令牌、共享授权票据及模型密钥不会写入房间消息。
- 服务没有玩家账号管理，适合朋友间小范围使用。默认最多同时存在 128 个房间，每个房间最多两人。等待加入上限 10 分钟，单个房间最长 4 小时。房间只存于内存，重启将清空。
- 短时断开后客户端在约 30 秒内尝试重连并补发未确认的消息。刷新、退出和长时间休眠不保证恢复。联机中注意保留棋谱。
- 服务仅接受从本机游戏页面发出的浏览器连接。只运行一个中继进程，不要将同一房间随机分配到互不共享状态的多个进程。
