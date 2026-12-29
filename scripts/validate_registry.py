#!/usr/bin/env python3
"""Validate Scena plugin registry.json and all referenced plugin manifests/digests."""
from __future__ import annotations

import hashlib
import json
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parents[1]
VALID_ID = re.compile(r"^[a-z0-9][a-z0-9._-]{1,63}$")
RESERVED = ("posoco_ext_", "scena_", "cetas_")


def fail(msg: str) -> None:
    print(f"ERROR: {msg}", file=sys.stderr)
    raise SystemExit(1)


def sha256_file(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def main() -> None:
    reg_path = ROOT / "registry.json"
    if not reg_path.is_file():
        fail("registry.json not found")
    reg = json.loads(reg_path.read_text(encoding="utf-8"))
    if reg.get("schema") != 1:
        fail(f"unsupported registry schema: {reg.get('schema')}")
    plugins = reg.get("plugins")
    if not isinstance(plugins, list) or not plugins:
        fail("registry.plugins must be a non-empty list")

    seen: set[str] = set()
    for entry in plugins:
        pid = entry.get("plugin_id", "")
        if not VALID_ID.match(pid):
            fail(f"invalid plugin_id: {pid!r}")
        if any(pid.startswith(p) for p in RESERVED):
            fail(f"reserved plugin_id prefix: {pid!r}")
        if pid in seen:
            fail(f"duplicate plugin_id: {pid!r}")
        seen.add(pid)

        pdir = ROOT / "plugins" / pid
        if not pdir.is_dir():
            fail(f"missing plugin directory: {pdir.relative_to(ROOT)}")

        files = entry.get("files") or []
        if not files:
            fail(f"{pid}: missing files list")

        seen_paths: set[str] = set()
        for f in files:
            rel = f.get("path", "")
            if not rel or rel.startswith("/") or ".." in rel.split("/"):
                fail(f"{pid}: unsafe file path {rel!r}")
            fpath = pdir / rel
            if not fpath.is_file():
                fail(f"{pid}: missing file {fpath.relative_to(ROOT)}")
            want = f.get("sha256", "").lower()
            got = sha256_file(fpath)
            if got != want:
                fail(f"{pid}/{rel}: sha256 mismatch (got {got}, want {want})")
            seen_paths.add(rel)

        if "manifest.json" not in seen_paths:
            fail(f"{pid}: registry files must include manifest.json")
        mf = json.loads((pdir / "manifest.json").read_text(encoding="utf-8"))
        if mf.get("plugin_id") != pid:
            fail(f"{pid}: manifest plugin_id mismatch ({mf.get('plugin_id')})")
        entry_obj = mf.get("entry") or {}
        if "js" not in entry_obj and "wasm" not in entry_obj:
            fail(f"{pid}: manifest must declare entry.js or entry.wasm")
        if "js" in entry_obj:
            js_ref = entry_obj["js"].get("script_ref", "")
            if js_ref not in seen_paths:
                fail(f"{pid}: entry.js.script_ref {js_ref!r} missing from registry files")
        if "wasm" in entry_obj:
            w_ref = entry_obj["wasm"].get("component_ref", "")
            if w_ref not in seen_paths:
                fail(f"{pid}: entry.wasm.component_ref {w_ref!r} missing from registry files")

    print(f"OK: {len(plugins)} plugin(s) validated")


if __name__ == "__main__":
    main()
