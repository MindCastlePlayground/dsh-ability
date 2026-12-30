"""Read-only DSH profile inspection. Never run the package manager here."""
import argparse
import hashlib
import json
from pathlib import Path
import re
import sys
import tarfile

REPO = "MindCastlePlayground/dsh-ability"
URL = "https://github.com/" + REPO
NAMES = ("dsh-session-workbench", "dsh-inkmotion", "dsh-longturn",
         "stop-that-shit-dsh", "dsh-sse-agent", "dsh-acp-bridge", "dsh-update-center")
OLD = {"dsh-display": "dsh-inkmotion", "dsh-persistent-mode": "dsh-longturn"}


def read(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def version_key(value):
    # Only the stable and hub.N releases published by this catalog.
    m = re.fullmatch(r"(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-hub\.(0|[1-9]\d*))?", value)
    if not m:
        raise ValueError("unsupported version")
    return (*map(int, m.groups()[:3]), m[4] is None, int(m[4] or 0))


def versions(index, name):
    item, = [p for p in index["plugins"] if p["name"] == name]
    targets = {}
    for v in item["versions"]:
        src, ver = v["source"], v["version"]
        version_key(ver)
        if (src["type"] != "git" or src["url"] != URL or src["path"] != "packages/" + name
                or not re.fullmatch("[0-9a-f]{40}", src["commit"]) or ver in targets):
            raise ValueError("invalid pin")
        targets[ver] = f"github:{REPO}#{src['commit']}&path:/packages/{name}"
    if not targets:
        raise ValueError("empty index entry")
    return targets


def archive_matches(path, name, version):
    with tarfile.open(path, "r:gz") as archive:
        entry = archive.getmember("package/package.json")
        if not entry.isfile() or entry.size > 1024 * 1024:
            return False
        pkg = json.load(archive.extractfile(entry))
        return pkg["name"] == name and pkg["version"] == version


def inspect(root, deps, bundles, index, name, args):
    spec = deps.get(name)
    if not spec:
        print(name, "未登记为直接依赖，跳过")
        return not args.verify
    manifest = read(root / "node_modules" / name / "package.json")
    current = manifest["version"]
    if manifest["name"] != name or not manifest.get("dsh", {}).get("bundle"):
        raise ValueError("unexpected bundle")
    version_key(current)
    pins = versions(index, name)
    latest = max(pins, key=version_key)
    print(name, current, "已选择" if name in bundles else "未选择", "索引最新", latest)
    if args.verify:
        ver, commit = args.verify
        if (current != ver or pins.get(ver) != spec
                or spec != f"github:{REPO}#{commit}&path:/packages/{name}"):
            raise ValueError("pin mismatch")
        print("  已核对直接依赖、安装版本和指定索引提交。另查锁文件与启动状态。")
        return True
    if pins.get(current) == spec:
        print("  已由该索引管理，无需换源")
        return True
    old_repo = "MindCastlePlayground/dsh-plugins"
    if current in pins:
        suffix = pins[current].split("#", 1)[1]
        if spec in (f"github:{old_repo}#{suffix}", f"git+https://github.com/{old_repo}.git#{suffix}"):
            print("  旧仓同版本换源", current)
            print("  Git", pins[current])
            return True
    if not (spec.startswith("file:") and spec.lower().endswith(".tgz")):
        print("  非本地 tgz，保留原来源，跳过")
        return True
    if not archive_matches(root / spec[5:], name, current):
        raise ValueError("archive mismatch")
    if any(new == name and old in bundles for old, new in OLD.items()):
        print("  旧包仍在启用列表，请先核实冲突")
        return False
    if version_key(current) > version_key(latest):
        print("  本地版本更高，禁止降级")
        return False
    target = latest if args.latest else current
    if target not in pins:
        print("  索引无同版本。需另行确认升级范围，允许升级后用 --latest 预览")
        return False
    print("  同版本换源" if target == current else "  换源并升级", target)
    print("  Git", pins[target])
    return True


def main():
    parser = argparse.ArgumentParser(description="只读检查 DSH 安装来源，不写配置、不联网。")
    parser.add_argument("--home", required=True, type=Path)
    parser.add_argument("--profile", required=True, choices=["desktop", "web"])
    parser.add_argument("--index", required=True, type=Path)
    parser.add_argument("--package", choices=NAMES)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--latest", action="store_true", help="允许预览版本升级")
    mode.add_argument("--verify", nargs=2, metavar=("VERSION", "COMMIT"))
    args = parser.parse_args()
    if args.verify and not args.package:
        parser.error("--verify 需要 --package")
    root = args.home.resolve(strict=True) / "profiles" / args.profile
    profile = read(root / "package.json")
    snapshot = args.index.read_bytes()
    index = json.loads(snapshot)
    print("索引 SHA256", hashlib.sha256(snapshot).hexdigest())
    deps = profile["dependencies"]
    bundles = profile["dsh"]["profile"]["bundles"]
    if not isinstance(deps, dict) or not isinstance(bundles, list):
        raise ValueError("invalid profile")
    ok = True
    for old, new in OLD.items():
        if (old in deps or old in bundles) and args.package in (None, new):
            print(old, "已选择" if old in bundles else "未选择", "→", new, "改名迁移，单独处理")
    for name in ([args.package] if args.package else NAMES):
        try:
            if not inspect(root, deps, bundles, index, name, args):
                ok = False
        except (OSError, EOFError, KeyError, TypeError, AttributeError, ValueError, tarfile.TarError):
            print(name, "核对失败，请检查安装清单、原包或索引固定提交", file=sys.stderr)
            ok = False
    return 0 if ok else 1


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (OSError, KeyError, TypeError, ValueError):
        sys.exit("无法读取指定的 DSH 配置或索引，请检查目录、文件与结构。")
