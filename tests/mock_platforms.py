"""Loopback-only integration fixture. No access to keys or public model services."""
import json
import sys
import threading
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import game


class FakeAPI(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_POST(self):
        expected={"/deepseek/chat/completions":"Bearer sk-test-deepseek-11111",
                  "/kimi/v1/chat/completions":"Bearer sk-test-kimi-22222"}.get(self.path)
        if not expected or self.headers.get_all("Authorization") != [expected]:
            self.send_error(401)
            return
        data=json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        assert data["model"].startswith("deepseek" if "deepseek" in self.path else "kimi")
        move=data["messages"][1]["content"].splitlines()[-1].split()[1]
        self.send_response(200)
        self.send_header("Content-Type","application/json")
        self.end_headers()
        self.wfile.write(json.dumps({"choices":[{"message":{"content":move}}]}).encode())

    def do_GET(self):
        targets = {
            "/deepseek/models": ("Bearer sk-test-deepseek-11111", ["deepseek-flash", "deepseek-test-pro"]),
            "/kimi/v1/models": ("Bearer sk-test-kimi-22222", ["kimi-k2.6", "kimi-k3", "kimi-k3.1-pro",
                "kimi-test-4", "kimi-test-5", "kimi-test-6"])
        }
        expected, models = targets.get(self.path, ("invalid", []))
        authorized = bool(models and self.headers.get_all("Authorization") == [expected])
        self.send_response(200 if authorized else 401)
        self.send_header("Content-Type","application/json")
        self.end_headers()
        payload = {"data":[{"id":model} for model in models]} if authorized else {"error":{"message":"DO-NOT-ECHO"}}
        self.wfile.write(json.dumps(payload).encode())


if __name__ == "__main__":
    urllib.request.getproxies = lambda: {}
    with ThreadingHTTPServer(("127.0.0.1",0),FakeAPI) as fixture:
        threading.Thread(target=fixture.serve_forever,daemon=True).start()
        for name in game.PROVIDERS:
            prefix = "/deepseek" if name == "deepseek" else "/" + name + "/v1"
            game.PROVIDERS[name] = (f"http://127.0.0.1:{fixture.server_port}"+prefix, ())
        with game.create(directory=Path(__file__).parent / "results" / "mock-vault") as server:
            print(server.url.replace("/#", "/?settings#"),flush=True)
            server.serve_forever()
