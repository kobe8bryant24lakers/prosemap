"""Build the offline server archive from the Vite/Rolldown stage and official Node distribution."""
import argparse
import hashlib
import shutil
import tarfile
import tempfile
import urllib.request
import zipfile
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
ARTIFACTS = ROOT / "artifacts"
NODE_VERSION = "22.23.5"
# From Node's signed v22.23.5 SHASUMS256 manifest.
RUNTIMES = {
    "linux-x64": ("linux-x64.tar.xz", "cdeb8670a0c81f51b4dc4ac61919f9b1ad917b304bf8221eb939570663d240f8"),
    "windows-x64": ("win-x64.zip", "4a191082e9706866830379d577d2cc8a50c776fcd9436a8d061b063ed0d9a0e3"),
    "darwin-arm64": ("darwin-arm64.tar.gz", "e7131995759b61a0170b646010d2ad35a5d37b4cb0d471f3e8317eac6f742f3d"),
    "darwin-x64": ("darwin-x64.tar.gz", "c53383238206b9ae4db23c5d8a63645e2e753bec8ab51a49cc81939aa64e9422"),
}


def sha256(path):
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def runtime_archive(platform, directory=None):
    suffix, expected = RUNTIMES[platform]
    name = f"node-v{NODE_VERSION}-{suffix}"
    if directory is None:
        directory = ARTIFACTS / "server-runtime-cache"
    directory.mkdir(parents=True, exist_ok=True)
    target = directory / name
    if not target.exists() or sha256(target) != expected:
        with tempfile.TemporaryDirectory(dir=directory) as staging:
            temporary = Path(staging) / name
            with urllib.request.urlopen(f"https://nodejs.org/dist/v{NODE_VERSION}/{name}", timeout=120) as response:
                with temporary.open("wb") as stream:
                    shutil.copyfileobj(response, stream)
            if sha256(temporary) != expected:
                raise ValueError("Official Node runtime checksum mismatch")
            temporary.replace(target)
    return target


def assemble(platform):
    version = (ROOT / "collaboration/VERSION").read_text().strip()
    name = f"ProseMap-Server-v{version}"
    out = ARTIFACTS / "server"
    out.mkdir(parents=True, exist_ok=True)
    windows = platform == "windows-x64"
    runtime = runtime_archive(platform)
    with tempfile.TemporaryDirectory(dir=ARTIFACTS) as workspace:
        package = Path(workspace) / name
        shutil.copytree(ARTIFACTS / "server-stage", package)
        (package / "runtime").mkdir()
        if windows:
            (package / "start-server.sh").unlink()
            (package / "examples/prosemap-server.service").unlink()
            cmd = package / "start-server.cmd"
            cmd.write_bytes(cmd.read_bytes().replace(b"\r\n", b"\n").replace(b"\n", b"\r\n"))
            with zipfile.ZipFile(runtime) as upstream:
                prefix = f"node-v{NODE_VERSION}-win-x64/"
                (package / "runtime/node.exe").write_bytes(upstream.read(prefix + "node.exe"))
                (package / "licenses/Node-LICENSE.txt").write_bytes(upstream.read(prefix + "LICENSE"))
            archive = Path(workspace) / f"ProseMap-Server-Windows-x64-v{version}.zip"
            with zipfile.ZipFile(archive, "w", zipfile.ZIP_DEFLATED) as zipped:
                for file in sorted(package.rglob("*")):
                    if file.is_file():
                        zipped.write(file, file.relative_to(workspace))
        else:
            (package / "start-server.cmd").unlink()
            (package / "app/private-data.ps1").unlink()
            with tarfile.open(runtime, "r:xz") as upstream:
                prefix = f"node-v{NODE_VERSION}-linux-x64/"
                for original, dest in [("bin/node", "runtime/node"), ("LICENSE", "licenses/Node-LICENSE.txt")]:
                    with upstream.extractfile(prefix + original) as src, (package / dest).open("wb") as dst:
                        shutil.copyfileobj(src, dst)
            (package / "runtime/node").chmod(0o755)
            (package / "start-server.sh").chmod(0o755)
            archive = Path(workspace) / f"ProseMap-Server-Linux-x64-v{version}.tar.gz"
            def nominal_owner(info):
                info.uid = info.gid = 0
                info.uname = info.gname = ""
                return info
            with tarfile.open(archive, "w:gz") as tar:
                tar.add(package, name, filter=nominal_owner)
        digest = sha256(archive)
        archive.replace(out / archive.name)
        (out / f"SHA256SUMS-server-{platform}.txt").write_bytes(f"{digest}  {archive.name}\n".encode())
        print(archive.name, digest)


def desktop_runtime(platform, resources):
    targets = ["darwin-arm64", "darwin-x64"] if platform == "darwin" else [platform]
    for target in targets:
        archive = runtime_archive(target, ROOT / "src-tauri" / "target" / "host-runtime-cache")
        executable = resources / "runtime" / target / ("node.exe" if target == "windows-x64" else "node")
        executable.parent.mkdir(parents=True, exist_ok=True)
        license_file = resources / "licenses" / "Node-LICENSE.txt"
        if target == "windows-x64":
            prefix = f"node-v{NODE_VERSION}-win-x64/"
            with zipfile.ZipFile(archive) as package:
                for source, dest in [("node.exe", executable), ("LICENSE", license_file)]:
                    with package.open(prefix + source) as src, dest.open("wb") as dst:
                        shutil.copyfileobj(src, dst)
        else:
            prefix = f"node-v{NODE_VERSION}-{target}/"
            with tarfile.open(archive) as package:
                for source, dest in [("bin/node", executable), ("LICENSE", license_file)]:
                    with package.extractfile(prefix + source) as src, dest.open("wb") as dst:
                        shutil.copyfileobj(src, dst)
            executable.chmod(0o755)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("platform", choices=["linux-x64", "windows-x64", "darwin"])
    parser.add_argument("--desktop-resources", type=Path)
    args = parser.parse_args()
    if args.desktop_resources:
        desktop_runtime(args.platform, args.desktop_resources)
    elif args.platform == "darwin":
        parser.error("The standalone server is available for Windows and Linux.")
    else:
        assemble(args.platform)
