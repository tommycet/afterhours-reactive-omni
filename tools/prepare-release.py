#!/usr/bin/env python3
"""Export reviewable source without local sessions, wallets, caches or research dumps."""
import argparse
import hashlib
import json
from pathlib import Path
import shutil

ROOT = Path(__file__).resolve().parents[1]
FILES = (
    "README.md", "SUBMISSION.md", "DEMO_SCRIPT.md", "VIDEO_SCRIPT.md", "LICENSE",
    "Makefile", "package.json", "bun.lock", "foundry.toml", "remappings.txt",
    "tsconfig.json", "vite.config.ts", "vercel.json", "echidna.yaml",
    "slither.config.json", ".gitignore", ".env.example", ".env.production",
    "web/index.html", "web/playwright.config.ts", "web/vite-env.d.ts",
    "research/iteration-9/novelty-demand.md",
    "research/iteration-9/timing-observation.json",
)
TREES = (
    "src", "test", "harness", "script", "tools", "config", "fixtures", "docs",
    "web/src", "web/tests", "web/scripts", "web/public",
    "evidence/live", "evidence/demo", "evidence/completion",
)
EXCLUDED = {"node_modules", "__pycache__", ".git", "test-results", "playwright-report"}


def export_release(destination: Path) -> dict:
    destination = destination.resolve()
    if destination.exists() or destination == ROOT or ROOT in destination.parents:
        raise ValueError("destination must be a new directory outside the source checkout")
    paths = [ROOT / name for name in FILES if (ROOT / name).is_file()]
    for name in TREES:
        directory = ROOT / name
        if directory.is_dir():
            paths.extend(p for p in directory.rglob("*") if p.is_file()
                         and not any(part in EXCLUDED for part in p.relative_to(directory).parts)
                         and p.suffix != ".pyc"
                         and (p.suffix != ".log" or name == "evidence/completion"))
    paths = sorted(set(paths))
    for path in paths:
        if path.is_symlink() or ROOT not in path.resolve().parents:
            raise ValueError(f"release input escapes checkout: {path.relative_to(ROOT)}")
        if path.name.startswith(".env") and str(path.relative_to(ROOT)) not in {".env.example", ".env.production"}:
            raise ValueError(f"unexpected environment file: {path.relative_to(ROOT)}")
    destination.mkdir(parents=True)
    hashes = {}
    for path in paths:
        relative = path.relative_to(ROOT)
        target = destination / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(path, target)
        hashes[str(relative)] = hashlib.sha256(target.read_bytes()).hexdigest()
    manifest = {"schemaVersion": 1, "files": hashes,
                "dependencies": "make deps; bun install --frozen-lockfile",
                "scope": "Current source and retained evidence; historical public receipts are not readiness deployment proof."}
    (destination / "SOURCE-MANIFEST.json").write_text(json.dumps(manifest, indent=2) + "\n")
    return {"directory": str(destination), "files": len(hashes)}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("destination", type=Path)
    args = parser.parse_args()
    print(json.dumps(export_release(args.destination)))
