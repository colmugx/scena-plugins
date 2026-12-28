#!/usr/bin/env python3
"""Validate plugins/ against registry.json (schema, safety, checksums)."""
import hashlib, json, re, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ID_RE = re.compile(r"^[a-z0-9][a-z0-9._-]{1,63}$")
RESERVED = ("posoco_ext_", "scena_", "cetas_")


def main() -> int:
    errors: list[str] = []
    registry = json.loads((ROOT / "registry.json").read_text(encoding="utf-8"))
    entries = registry.get("plugins", {})
    dirs = sorted(p for p in (ROOT / "plugins").iterdir() if p.is_dir())
    if sorted(d.name for d in dirs) != sorted(entries):
        errors.append("registry.json and plugins/ directories differ")
    for d in dirs:
        try:
            mf = json.loads((d / "manifest.json").read_text(encoding="utf-8"))
        except Exception as e:
            errors.append(f"{d.name}: bad manifest.json: {e}")
            continue
        pid = mf.get("plugin_id", "")
        if pid != d.name or not ID_RE.match(pid) or pid.startswith(RESERVED):
            errors.append(f"{d.name}: invalid or mismatched plugin_id {pid!r}")
        ref = ((mf.get("entry") or {}).get("js") or {}).get("script_ref", "")
        entry = d / ref
        if not ref or ref.startswith("/") or ".." in Path(ref).parts or entry.is_symlink() or not entry.is_file():
            errors.append(f"{d.name}: invalid entry.js.script_ref {ref!r}")
            continue
        reg = entries.get(d.name, {})
        if reg.get("version") != mf.get("version"):
            errors.append(f"{d.name}: registry version mismatch")
        for rel in ("manifest.json", ref):
            digest = hashlib.sha256((d / rel).read_bytes()).hexdigest()
            if reg.get("files", {}).get(rel) != digest:
                errors.append(f"{d.name}/{rel}: sha256 mismatch (got {digest})")
    for e in errors:
        print("ERROR:", e, file=sys.stderr)
    if not errors:
        print(f"OK: {len(dirs)} plugin(s) validated")
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
