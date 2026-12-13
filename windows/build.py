"""Build from an explicit runtime allowlist. No user data or test fixtures."""
from pathlib import Path
import sys,subprocess,os,zipfile,hashlib
from PyInstaller.archive.readers import CArchiveReader
from PyInstaller import __version__

ROOT=Path(__file__).resolve().parents[1]
os.chdir(ROOT)
version="1.4.0"
out=ROOT/"release"/version
work=ROOT/".build"
web=ROOT/"web"
app="弈境中国象棋"
assets=["app.mjs","engine.mjs","index.html","landscape.mjs","materials.mjs","models.mjs",
        "rules.mjs","scene.mjs","seal.svg","style.css","ui.mjs","worker.mjs",
        "vendor/LICENSE","vendor/three.core.min.js","vendor/three.module.min.js"]
assets.extend(["share.mjs","share.css","relay.mjs"])
icon=ROOT/"windows"/"seal.ico"
if not icon.exists():
    subprocess.run(["node","windows/icon.cjs"],check=True)
args=[sys.executable,"-B","-m","PyInstaller","--noconfirm","--onefile","--windowed","--noupx",
      "--name",app,"--icon",str(icon),"--version-file",str(ROOT/"windows"/"version.txt"),
      "--log-level","WARN","--distpath",str(out),"--specpath",str(work),"--workpath",str(work/"pyi")]
for name in assets:
    path=web/name
    assert path.is_file() and path.resolve().is_relative_to(web.resolve())
    args+=["--add-data",str(path)+":"+path.parent.relative_to(ROOT).as_posix()]
lic=Path(sys.base_prefix)/"LICENSE.txt"
if lic.is_file():
    args+=["--add-data",str(lic)+":licenses"]
args.append(str(ROOT/"game.py"))
subprocess.run(args,check=True)
exe=out/(app+".exe")
bundle=CArchiveReader(str(exe))
items={name.replace("\\","/"):name for name in bundle.toc}
assert not any(k.endswith((".dpapi",".env",".sqlite",".log",".pem",".pfx",".key")) or k.startswith(("tests/","private/")) for k in items)
assert sorted(k[4:] for k in items if k.startswith("web/"))==sorted(assets)
for name in assets:
    assert bundle.extract(items["web/"+name])==(web/name).read_bytes()
print("Verified bundled resources:",len(assets),"PyInstaller",__version__,flush=True)
print("EXE",exe.stat().st_size,"bytes; SHA256",hashlib.sha256(exe.read_bytes()).hexdigest())
readme=ROOT/"windows"/"play.txt"
if not readme.is_file():
    raise FileNotFoundError(readme)
package=out/("弈境-免安装版-Windows-x64-"+version+".zip")
with zipfile.ZipFile(package,"w",zipfile.ZIP_DEFLATED) as z:
    z.write(exe,exe.name)
    z.writestr("使用说明.txt",readme.read_text(encoding="utf-8").replace("\n","\r\n").encode("utf-8-sig"))
    z.write(web/"vendor"/"LICENSE","licenses/Three.js.txt")
    if lic.is_file():
        z.write(lic,"licenses/Python.txt")
with zipfile.ZipFile(package) as z:
    assert z.testzip() is None and z.read(exe.name)==exe.read_bytes()
print("ZIP",package.stat().st_size,"bytes; SHA256",hashlib.sha256(package.read_bytes()).hexdigest())
