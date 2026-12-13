"""Local Xiangqi window and API bridge. Only Python's standard library is needed."""
import json
import os
import re
import secrets
import socket
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import vault

ROOT = Path(__file__).resolve().parent / "web"
PROVIDERS = {
    "deepseek": ("https://api.deepseek.com", ("DEEPSEEK_API_KEY",)),
    "kimi": ("https://api.moonshot.cn/v1", ("MOONSHOT_API_KEY", "KIMI_API_KEY")),
    "kimi-intl": ("https://api.moonshot.ai/v1", ("MOONSHOT_INTL_API_KEY",)),
    "openai": ("https://api.openai.com/v1", ("OPENAI_API_KEY",)),
}
STATIC = {".mjs": "text/javascript", ".js": "text/javascript", ".html": "text/html", ".css": "text/css", ".svg": "image/svg+xml"}
MODEL = re.compile(r"[a-zA-Z0-9][a-zA-Z0-9_./:-]{0,159}")
MOVE = re.compile(r"(?<![a-z0-9])[a-i][0-9][a-i][0-9](?![a-z0-9])", re.I)
PROMPT = """你是中国象棋棋手。轮到你了。目标是将死或困毙对手，同时避免失子与长将。
FEN 从黑方底线开始，大写为红，小写为黑。R车 N马 B相 A仕 K帅 C炮 P兵。
ICCS 坐标 a-i 从红方视角左到右，0 是红方底线，9 是黑方底线。必须从给出的合法列表中选择一着。
输出单个四字符坐标即可。不要复述列表，不要给出多种选择。"""


class UserError(Exception):
    pass


class AuthenticationError(UserError):
    pass


def normalize_key(provider, raw):
    """Accept common clipboard wrappers. Never include submitted text in errors."""
    value = re.sub(r"[\u200b-\u200d\u2060\ufeff]", "", raw).strip()
    quotes = {'"':'"', "'":"'", '\x60':'\x60', '“':'”', '‘':'’'}
    for _ in range(5):
        if not value:
            break
        if len(value) > 1 and quotes.get(value[0]) == value[-1]:
            value = value[1:-1].strip()
            continue
        assignment = re.fullmatch(r"(?i)(?:(?:export|set)\s+)?(?:\$env:)?([a-z_]+_api_key|api_key)\s*=\s*(.+)", value)
        if assignment:
            name, value = assignment.groups()
            if name.upper() not in (*PROVIDERS[provider][1], "API_KEY"):
                raise UserError("变量名与所选平台不符，请核对密钥来源。")
            value = value.strip()
            continue
        cleaned = re.sub(r"(?i)^(?:authorization\s*[:：]\s*|bearer\s+)", "", value).strip()
        if value == cleaned:
            break
        value = cleaned
    if re.search(r"\*|…|•|●|\.{3,}", value):
        raise UserError("粘贴的是遮挡或省略过的密钥。请使用创建时复制的完整原文。")
    if provider == "deepseek" and re.fullmatch(r"(?i)[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}", value):
        raise UserError("这串内容是 UUID，可能复制了密钥 ID。请粘贴创建 API Key 时弹窗里的完整密钥，通常以 sk- 开头。")
    if provider in ("kimi","kimi-intl") and re.fullmatch(r"(?i)(?:key[-_]|kid-|ak-|org-|proj-)[a-z0-9_-]{12,40}",value):
        raise UserError("这串内容像是控制台中的编号。请粘贴新建 API Key 时显示的完整密钥，通常以 sk- 开头。")
    if not re.fullmatch(r"[A-Za-z0-9_~+./=-]{8,2048}", value) or "://" in value:
        raise UserError("请只粘贴完整的 API Key，检查是否有空格、网址或多余标点。")
    return value


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def upstream(provider, key, path, body=None):
    url = PROVIDERS[provider][0] + path
    req = urllib.request.Request(url, data=json.dumps(body, ensure_ascii=False).encode() if body else None,
                                 headers={"Authorization": "Bearer " + key, "Content-Type": "application/json",
                                          "Accept": "application/json", "Cache-Control": "no-cache, no-store",
                                          "User-Agent": "Yijing-Xiangqi/1.4"})
    try:
        with urllib.request.build_opener(NoRedirect()).open(req, timeout=85 if body else 16) as response:
            return json.loads(response.read(3_000_000))
    except urllib.error.HTTPError as e:
        if e.code == 401:
            domain = PROVIDERS[provider][0].split("/")[2]
            hint = {"deepseek":"请核对 DeepSeek 开放平台创建时复制的完整密钥。",
                    "kimi":"请确认密钥来自 Kimi 国内开放平台，国际站密钥请填国际行。",
                    "kimi-intl":"请确认密钥来自 Kimi 国际开放平台，国内站密钥请填国内行。",
                    "openai":"请核对 OpenAI 开放平台的项目密钥。"}[provider]
            raise AuthenticationError(f"{domain} 返回 HTTP 401，认证未通过。{hint}") from None
        description = {400:"模型或参数不兼容，请核对模型名",
                       402:"账户余额不足", 403:"账户无此权限或区域不可用", 404:"接口或模型不存在",
                       429:"额度不足或请求过于频繁，请稍后再试"}.get(e.code, "服务暂不可用，请稍后再试")
        raise UserError(f"{description}（HTTP {e.code}）") from None
    except (socket.timeout, TimeoutError):
        raise UserError("模型响应超时，请重试或切换模型。") from None
    except (OSError, ValueError):
        raise UserError("未能连接模型服务或收到无效数据，请检查网络和接口。") from None


def choose(provider, key, data):
    model, legal = data["model"], data["legal"]
    if not MODEL.fullmatch(model) or not isinstance(legal, list) or not 1 <= len(legal) <= 160:
        raise UserError("请检查模型名与候选走法。")
    if any(not MOVE.fullmatch(m) for m in legal):
        raise UserError("候选走法无效。")
    text = "\n".join(["你执" + ("红" if data["side"] == 1 else "黑"), "当前 FEN " + data["fen"][:140],
                      "最近走法 " + " ".join(data.get("recent", [])[-12:]), "合法走法 " + " ".join(legal)])
    if provider == "openai":
        payload = {"model": model, "instructions": PROMPT, "input": text, "max_output_tokens": 2048, "store": False}
        if model.startswith(("gpt-6", "gpt-5")):
            payload["reasoning"] = {"effort": "low"}
        result = upstream(provider, key, "/responses", payload)
        answer = " ".join(item.get("text", "") for entry in result["output"] if entry.get("type") == "message"
                          for item in entry.get("content", []) if item.get("type") == "output_text")
    else:
        payload = {"model": model, "messages": [{"role":"system","content":PROMPT},{"role":"user","content":text}]}
        if provider == "deepseek" or model.startswith(("kimi-k2.5","kimi-k2.6")):
            payload.update(thinking={"type":"disabled"}, max_tokens=160)
        elif model.startswith("kimi-k3"):
            payload.update(reasoning_effort="low", max_completion_tokens=2048)
        else:
            payload["max_tokens"] = 2048
        result = upstream(provider, key, "/chat/completions", payload)
        answer = result["choices"][0]["message"]["content"] or ""
    matches = set(MOVE.findall(answer.lower()))
    if len(matches) != 1 or not matches.issubset(legal):
        raise UserError("模型没有给出唯一的合法走法。本局已暂停，可重试或换棋手。")
    return {"move": matches.pop(), "tokens": int((result.get("usage") or {}).get("total_tokens") or 0)}


class Keys:
    def __init__(self, directory=None, use_env=True):
        self.directory = directory
        self.lock = threading.RLock()
        self.values = {}
        self.env = {}
        self.info = {}
        for p, (_, names) in PROVIDERS.items():
            problem = ""
            value = ""
            if use_env:
                raw = next((os.getenv(n) for n in names if os.getenv(n, "").strip()), "")
                if raw:
                    try:
                        self.env[p] = normalize_key(p, raw)
                    except UserError:
                        problem = "环境变量格式异常，请手动填写。"
            if directory:
                try:
                    saved = vault.load(directory, p)
                    value = normalize_key(p, saved) if saved else ""
                except UserError as e:
                    problem = str(e)
                except (OSError, ValueError):
                    problem = "无法解密本机记录，请重新填写或清除。"
            self.reset(p, value, bool(value))
            if problem and not value:
                self.info[p]["problem"] = problem

    def reset(self, p, value, remember):
        effective = value or self.env.get(p, "")
        origin = "saved" if remember else "memory" if value else "env" if effective else "empty"
        self.values[p] = effective
        self.info[p] = {"length":len(effective), "source":origin, "status":"untested", "count":0,
                        "revision":self.info.get(p, {}).get("revision", 0)+1}

    def summary(self):
        with self.lock:
            return {"ready":[p for p in PROVIDERS if self.values[p]],
                    "keys":{p:dict(v) for p,v in self.info.items()},
                    "canRemember":self.directory is not None}

    def change(self, p, data):
        with self.lock:
            old = self.info[p]
            remember = data.get("remember") is True
            if "key" in data:
                raw = data["key"]
                value = normalize_key(p, raw) if raw != "" else ""
                remember = remember and bool(value)
            else:
                if old["source"] not in ("memory","saved"):
                    raise UserError("请先输入要保存的密钥。")
                value = self.values[p]
            if remember and not self.directory:
                raise UserError("当前环境无法使用 Windows 加密保存。")
            if self.directory and (remember or old["source"] == "saved" or not value):
                try:
                    vault.store(self.directory, p, value if remember else "")
                except OSError:
                    raise UserError("Windows 加密记录更新失败，原配置未变。") from None
            unchanged = value and value == self.values[p]
            self.reset(p, value, remember)
            if unchanged:
                for field in ("status", "count"):
                    self.info[p][field] = old[field]
            return {"ready":bool(self.values[p]), "state":dict(self.info[p]),
                    "cleaned":"key" in data and data["key"] != value}

    def current(self, p, revision=None):
        with self.lock:
            key = self.values[p]
            if not key:
                raise UserError("请先在模型设置中填写该平台的 API Key。")
            current = self.info[p]["revision"]
            if revision is not None and revision != current:
                raise UserError("密钥已变更，请重新检测。")
            return key, current

    def record(self, p, revision, status, count=0):
        with self.lock:
            if self.info[p]["revision"] != revision:
                raise UserError("密钥已变更，请重新检测。")
            self.info[p].update(status=status,count=count)


class Sponsorship:
    """One window, one guest. Keep the authority to charge only on the owner."""
    def __init__(self):
        self.lock = threading.Lock()
        self.ticket = None
        self.used = self.cap = 0
        self.until = 0
        self.choices = []

    def grant(self, data, keys):
        cap, minutes, seats = data.get("cap"), data.get("minutes"), data.get("choices")
        if type(cap) is not int or not 1 <= cap <= 500 or minutes not in (10, 30, 60, 120):
            raise UserError("请确认次数和时长。")
        if not isinstance(seats, list) or not 1 <= len(seats) <= 2:
            raise UserError("请选择一至两个型号。")
        selected = []
        for seat in seats:
            provider, model = seat["provider"], seat["model"]
            if provider not in ("deepseek","kimi","kimi-intl") or not MODEL.fullmatch(model):
                raise UserError("请重新选择要提供的型号。")
            _, revision = keys.current(provider, seat["revision"])
            selected.append((provider, model, revision))
        with self.lock:
            self.choices = selected
            self.ticket = secrets.token_urlsafe(24)
            self.used, self.cap, self.until = 0, cap, time.monotonic()+minutes*60
            return {"ticket":self.ticket,"left":cap}

    def revoke(self, ticket):
        with self.lock:
            if self.ticket == ticket:
                self.ticket = None
                self.choices = []

    def request(self, data, keys):
        # The host has already replayed the moves. Restrict the local bridge too.
        fen, side = data["fen"], data["side"]
        legal, recent = data["legal"], data["recent"]
        if (not isinstance(fen,str) or len(fen)>116 or not re.fullmatch(r"(?:[rnbakcpRNBAKCP1-9]+/){9}[rnbakcpRNBAKCP1-9]+ [wb]",fen)
                or type(side) is not int or side not in (1,-1)
                or not isinstance(legal,list) or not 1<=len(legal)<=160
                or not isinstance(recent,list) or len(recent)>12
                or any(not isinstance(m,str) or not MOVE.fullmatch(m) for m in legal+recent)):
            raise UserError("代下棋局格式错误。")
        with self.lock:
            if not self.ticket or data["ticket"] != self.ticket or time.monotonic() >= self.until:
                raise UserError("本次代下已结束。")
            if self.used >= self.cap:
                raise UserError("本次好友额度已用完。")
            idx = data["index"]
            if type(idx) is not int or not 0 <= idx < len(self.choices):
                raise UserError("此型号未开放。")
            provider, model, revision = self.choices[idx]
            key, _ = keys.current(provider, revision)
            self.used += 1
            left = self.cap - self.used
        try:
            result = choose(provider,key,dict(model=model,fen=fen,side=side,legal=legal,recent=recent))
            return {"left":left, "move":result["move"]}
        except (UserError,KeyError,ValueError,TypeError,AttributeError,IndexError,OSError) as e:
            return {"left":left,"error":str(e) if isinstance(e,UserError) else "模型返回异常。"}


class LocalServer(ThreadingHTTPServer):
    # Windows otherwise allows two HTTP servers to bind the same listening
    # address. Each game window needs its own authentication and key state.
    allow_reuse_address = False
    allow_reuse_port = False

    def server_bind(self):
        if hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        super().server_bind()


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def reply(self, data, code=200, kind="application/json"):
        if not isinstance(data, bytes):
            data = json.dumps(data, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header("Content-Type", kind+"; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Content-Security-Policy", "default-src 'self'; connect-src 'self' wss: ws://127.0.0.1:*; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'; style-src 'self' 'unsafe-inline'")
        self.end_headers()
        try:
            self.wfile.write(data)
        except OSError:
            pass

    def do_GET(self):
        if self.headers.get("Host") != self.server.authority:
            return self.reply({},403)
        path = self.path.split("?",1)[0]
        filename = "index.html" if path == "/" else path[1:]
        if not re.fullmatch(r"(?:vendor/)?[\w.-]+", filename):
            return self.reply({},404)
        file = ROOT / filename
        if not file.is_file() or file.suffix not in STATIC:
            return self.reply({},404)
        self.reply(file.read_bytes(), kind=STATIC[file.suffix])

    def do_POST(self):
        srv = self.server
        if (self.headers.get("Host") != srv.authority or self.headers.get("Origin") != "http://"+srv.authority
                or not secrets.compare_digest(self.headers.get("X-Game", "").encode(),srv.secret.encode())
                or self.headers.get_content_type() != "application/json"):
            return self.reply({"error":"请通过游戏启动程序重新打开窗口。"},403)
        srv.seen = time.monotonic()
        try:
            n=int(self.headers.get("Content-Length","0"))
            if not 1 <= n <= 24000:
                return self.reply({},413)
            data=json.loads(self.rfile.read(n))
            if self.path == "/api/exit" and getattr(srv,"test",False):
                srv.seen = -1e10
                return self.reply({})
            if self.path == "/api/ping":
                return self.reply(srv.keys.summary())
            if self.path == "/api/grant":
                return self.reply(srv.sponsor.grant(data, srv.keys))
            if self.path == "/api/revoke":
                srv.sponsor.revoke(data.get("ticket"))
                return self.reply({})
            if self.path == "/api/sponsored":
                if not srv.slot.acquire(blocking=False):
                    raise UserError("本机棋手正在忙。")
                try:
                    return self.reply(srv.sponsor.request(data, srv.keys))
                finally:
                    srv.slot.release()
            provider=data["provider"]
            if provider not in PROVIDERS:
                raise UserError("未知平台。")
            if self.path == "/api/key":
                return self.reply(srv.keys.change(provider,data))
            key,revision=srv.keys.current(provider,data.get("revision"))
            if self.path == "/api/models":
                try:
                    result=upstream(provider,key,"/models")
                    names=sorted({d["id"] for d in result["data"] if MODEL.fullmatch(d["id"])})
                except AuthenticationError:
                    srv.keys.record(provider,revision,"auth")
                    raise
                except (UserError, KeyError, TypeError, ValueError):
                    srv.keys.record(provider,revision,"error")
                    raise
                srv.keys.record(provider,revision,"ok",len(names))
                return self.reply({"models":names})
            if self.path == "/api/move":
                if not srv.slot.acquire(blocking=False):
                    raise UserError("上一着请求仍在处理，请稍后再继续。")
                try:
                    self.reply(choose(provider,key,data))
                except AuthenticationError:
                    srv.keys.record(provider,revision,"auth")
                    raise
                finally:
                    srv.slot.release()
                return
            self.reply({},404)
        except UserError as e:
            self.reply({"error":str(e)},400)
        except (KeyError, ValueError, IndexError, TypeError, AttributeError, OSError):
            self.reply({"error":"接口数据格式异常。请确认模型支持文本对话。"},400)


def create(port=0, *, directory=None, use_env=False):
    srv=LocalServer(("127.0.0.1",port),Handler)
    srv.authority="127.0.0.1:"+str(srv.server_port)
    srv.secret=secrets.token_urlsafe(32)
    srv.url=f"http://{srv.authority}/#{srv.secret}"
    srv.keys=Keys(directory,use_env)
    srv.seen=time.monotonic()
    srv.slot=threading.Lock()
    srv.sponsor=Sponsorship()
    srv.timeout=2
    return srv


def launch_window(url):
    if sys.platform == "win32":
        for root in ("ProgramFiles", "ProgramFiles(x86)", "LOCALAPPDATA"):
            if root not in os.environ:
                continue
            for app in ("Google/Chrome/Application/chrome.exe", "Microsoft/Edge/Application/msedge.exe"):
                exe=Path(os.environ[root]) / app
                if exe.is_file():
                    try:
                        subprocess.Popen([str(exe),"--app="+url,"--start-maximized"],close_fds=True)
                        return True
                    except OSError:
                        continue
    return webbrowser.open(url,new=1)


def report_test_url(url):
    # Only used with --test, which never loads the Windows vault or environment keys.
    if sys.stdout is not None:
        print(url,flush=True)
    elif sys.platform == "win32":
        import ctypes as ct
        k = ct.WinDLL("kernel32")
        k.GetStdHandle.restype = ct.c_void_p
        output = (url+"\n").encode("ascii")
        count = ct.c_uint()
        k.WriteFile(ct.c_void_p(k.GetStdHandle(-11)), output, len(output), ct.byref(count), None)


def main():
    test = "--test" in sys.argv
    if sys.platform == "win32" and getattr(sys, "frozen",False):
        import ctypes as ct
        ct.windll.kernel32.SetDllDirectoryW(None)
    options = {"directory":vault.default_directory(), "use_env":True} if not test else {}
    try:
        srv=create(0 if test else 18768, **options)
    except OSError:
        srv=create(**options)
    with srv:
        srv.test = test
        if test:
            report_test_url(srv.url)
        else:
            view = "settings" if "--settings" in sys.argv else "duel" if "--duel" in sys.argv else ""
            url = srv.url.replace("/#", "/?" + view + "#") if view else srv.url
            if not launch_window(url):
                if sys.platform == "win32":
                    import ctypes as ct
                    ct.windll.user32.MessageBoxW(None,"请安装或启用 Chrome 或 Edge 再打开游戏。","弈境",0x30)
                    return
                print("请在浏览器中打开",url,flush=True)
        while time.monotonic()-srv.seen < (75 if test else 180):
            srv.handle_request()


if __name__=="__main__":
    main()
