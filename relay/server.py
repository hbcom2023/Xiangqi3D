"""Optional two-seat relay. Bind only to loopback, put a TLS reverse proxy in front.
No provider credentials or files. Each side keeps its own queue until acknowledged.
"""
import argparse
import asyncio
import json
import re
import secrets
import time
from dataclasses import dataclass, field

from websockets.asyncio.server import serve
from websockets.exceptions import ConnectionClosed

MAX_ROOMS = 128
GRACE = 35
rooms = {}


@dataclass
class Seat:
    token: str = field(default_factory=lambda: secrets.token_urlsafe(32))
    socket: object = None
    missing: float = 0


@dataclass
class Room:
    code: str
    pin: str = field(default_factory=lambda: f"{secrets.randbelow(1000000):06d}")
    created: float = field(default_factory=time.monotonic)
    seats: list = field(default_factory=list)


async def tell(ws, **msg):
    if ws is None:
        return
    try:
        await asyncio.wait_for(ws.send(json.dumps(msg, ensure_ascii=False)), 4)
    except (ConnectionClosed, TimeoutError, asyncio.TimeoutError):
        pass


async def remove(room):
    if rooms.get(room.code) is not room:
        return
    del rooms[room.code]
    for member in room.seats:
        await tell(member.socket, op="end")


def decode(raw):
    if not isinstance(raw, str) or len(raw) > 8192:
        raise ValueError
    data = json.loads(raw)
    if not isinstance(data, dict):
        raise ValueError
    return data


def register(ws, hello):
    op, code = hello.get("op"), hello.get("code")
    if op == "create":
        if len(rooms) >= MAX_ROOMS:
            raise ValueError
        code = f"{secrets.randbelow(900000)+100000}"
        while code in rooms:
            code = f"{secrets.randbelow(900000)+100000}"
        room = rooms[code] = Room(code)
    else:
        if not isinstance(code, str) or code not in rooms:
            raise ValueError
        room = rooms[code]
    if op == "resume":
        key = hello.get("token")
        if not isinstance(key, str) or not key.isascii():
            raise ValueError
        seat = next((s for s in room.seats if secrets.compare_digest(s.token, key)), None)
        if not seat or (seat.missing and time.monotonic()-seat.missing >= GRACE):
            raise ValueError
    elif op == "create" or (op == "join" and len(room.seats) == 1):
        seat = Seat()
        room.seats.append(seat)
    else:
        raise ValueError
    old = seat.socket
    seat.socket = ws
    seat.missing = 0
    return room, seat, old


async def handle(ws):
    if ws.request.path != "/xiangqi":
        return await ws.close(1008)
    try:
        room, me, old = register(ws, decode(await asyncio.wait_for(ws.recv(), 8)))
    except (ValueError, RecursionError, ConnectionClosed, asyncio.TimeoutError):
        return await tell(ws, op="refused")
    try:
        if old:
            await old.close()
        await tell(ws, op="welcome", code=room.code, token=me.token)
        if len(room.seats) == 2 and all(s.socket is not None for s in room.seats):
            # Welcome must precede linked on each socket.
            for s in room.seats:
                await tell(s.socket, op="linked", pin=room.pin)
        last = time.monotonic()
        allowance = 50
        async for raw in ws:
            if rooms.get(room.code) is not room or me.socket is not ws:
                break
            now = time.monotonic()
            allowance = min(50, allowance+10*(now-last))-1
            last = now
            if allowance < 0:
                raise ValueError
            data = decode(raw)
            op, n = data.get("op"), data.get("n")
            if op == "leave":
                return await remove(room)
            if op not in ("packet", "ack") or type(n) is not int or not 0 < n < 10**9:
                raise ValueError
            payload = {}
            if op == "packet":
                body = data.get("body")
                if not isinstance(body, str) or len(body) > 5500:
                    raise ValueError
                payload["body"] = body
            for other in room.seats:
                if other is not me:
                    await tell(other.socket, op=op, n=n, **payload)
    except ConnectionClosed:
        pass
    except (ValueError, RecursionError):
        await remove(room)
    finally:
        if me.socket is ws:
            me.socket = None
            me.missing = time.monotonic()
            if rooms.get(room.code) is room:
                for other in room.seats:
                    await tell(other.socket, op="wait")


async def serve_rooms(port):
    async with serve(handle, "127.0.0.1", port, compression=None, max_size=16384, max_queue=12,
                     origins=[re.compile(r"http://127\.0\.0\.1:\d{1,5}")],
                     ping_interval=10, ping_timeout=10, close_timeout=2, server_header=None) as server:
        print("Relay ready", server.sockets[0].getsockname()[1], flush=True)
        while True:
            await asyncio.sleep(2)
            now = time.monotonic()
            for room in list(rooms.values()):
                age = now-room.created
                if (age > 14400 or (len(room.seats) < 2 and age > 600)
                        or any(s.missing and now-s.missing > GRACE for s in room.seats)):
                    await remove(room)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=8765)
    try:
        asyncio.run(serve_rooms(parser.parse_args().port))
    except KeyboardInterrupt:
        pass
