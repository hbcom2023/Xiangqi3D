"""Optional per-user persistence. The game and its zip never contain API keys."""
import ctypes as ct
from ctypes import wintypes as wt
import os
from pathlib import Path
import tempfile


class Blob(ct.Structure):
    _fields_ = [("size", wt.DWORD), ("data", ct.c_void_p)]


def _dpapi(data, provider, decrypt=False):
    if os.name != "nt":
        raise OSError("Windows required")
    crypt = ct.WinDLL("crypt32", use_last_error=True)
    kernel = ct.WinDLL("kernel32", use_last_error=True)
    kernel.LocalFree.argtypes = [ct.c_void_p]
    kernel.LocalFree.restype = ct.c_void_p
    func = crypt.CryptUnprotectData if decrypt else crypt.CryptProtectData
    func.argtypes = [ct.POINTER(Blob), ct.c_void_p, ct.POINTER(Blob), ct.c_void_p,
                     ct.c_void_p, wt.DWORD, ct.POINTER(Blob)]
    func.restype = wt.BOOL
    buf = ct.create_string_buffer(data)
    entropy = ct.create_string_buffer(("Yijing-Xiangqi/" + provider).encode("ascii"))
    source, context, result = Blob(len(data), ct.addressof(buf)), Blob(len(entropy)-1, ct.addressof(entropy)), Blob()
    try:
        # CRYPTPROTECT_UI_FORBIDDEN, scoped to the current Windows user.
        if not func(ct.byref(source), None, ct.byref(context), None, None, 1, ct.byref(result)):
            raise ct.WinError(ct.get_last_error())
        return ct.string_at(result.data, result.size)
    finally:
        ct.memset(buf, 0, len(buf))
        if result.data:
            ct.memset(result.data, 0, result.size)
            kernel.LocalFree(result.data)


def default_directory():
    if os.name == "nt" and os.environ.get("LOCALAPPDATA"):
        return Path(os.environ["LOCALAPPDATA"]) / "YijingXiangqi" / "keys"
    return None


def load(folder, provider):
    path = folder / (provider + ".dpapi")
    if not path.is_file():
        return ""
    return _dpapi(path.read_bytes(), provider, True).decode("ascii")


def store(folder, provider, key):
    path = folder / (provider + ".dpapi")
    if not key:
        path.unlink(missing_ok=True)
        return
    encrypted = _dpapi(key.encode("ascii"), provider)
    folder.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=folder, delete=False) as stream:
        temp = Path(stream.name)
        stream.write(encrypted)
    try:
        temp.replace(path)
    finally:
        temp.unlink(missing_ok=True)
