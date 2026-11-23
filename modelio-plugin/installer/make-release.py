#!/usr/bin/env python3
"""Modell-kiadas elokeszitese: a GGUF feldarabolasa (<2 GB / darab, a GitHub release-limit miatt), SHA-256 hash-ek,
a manifest frissitese, opcionalisan feltoltes a GitHub release-be (gh CLI).

  python installer/make-release.py --gguf uml-qwen3.5-4b-v4-q4km.gguf --repo OWNER/REPO [--tag model-v4] [--upload]
"""
import argparse
import hashlib
import json
import os
import subprocess
import sys

PART = 1_400_000_000


def sha256(path, buf=8 << 20):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        while True:
            b = f.read(buf)
            if not b:
                break
            h.update(b)
    return h.hexdigest()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--gguf", required=True)
    ap.add_argument("--repo", required=True, help="OWNER/REPO (a release helye)")
    ap.add_argument("--tag", default="model-v4")
    ap.add_argument("--out", default=os.path.join(os.path.dirname(__file__), "..", "dist", "model"))
    ap.add_argument("--upload", action="store_true")
    a = ap.parse_args()
    out = os.path.abspath(a.out)
    os.makedirs(out, exist_ok=True)
    name = os.path.basename(a.gguf)
    total = os.path.getsize(a.gguf)
    parts = []
    with open(a.gguf, "rb") as f:
        i = 1
        while True:
            chunk_path = os.path.join(out, "%s.part%d" % (name, i))
            written = 0
            with open(chunk_path, "wb") as o:
                while written < PART:
                    b = f.read(min(8 << 20, PART - written))
                    if not b:
                        break
                    o.write(b)
                    written += len(b)
            if written == 0:
                os.remove(chunk_path)
                break
            parts.append({"name": os.path.basename(chunk_path), "size": written, "sha256": sha256(chunk_path)})
            print("%s %d bajt" % (parts[-1]["name"], written))
            i += 1
    mpath = os.path.join(os.path.dirname(__file__), "manifest.json")
    m = json.load(open(mpath, encoding="utf-8"))
    m["model"].update({"file": name, "size": total, "sha256": sha256(a.gguf), "release_repo": a.repo,
                       "release_tag": a.tag, "parts": parts})
    json.dump(m, open(mpath, "w", encoding="utf-8", newline="\n"), indent=2)
    print("manifest frissitve:", mpath)
    if a.upload:
        files = [os.path.join(out, p["name"]) for p in parts]
        subprocess.check_call(["gh", "release", "create", a.tag, "--repo", a.repo, "--title", "UML model " + a.tag,
                               "--notes", "Finomhangolt UML-modell (GGUF, Q4_K_M), %d reszre bontva. A telepito osszefuzi es ellenorzi (SHA-256)." % len(parts)] + files)


if __name__ == "__main__":
    sys.exit(main())
