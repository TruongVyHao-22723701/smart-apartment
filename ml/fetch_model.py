"""Download the pinned multilingual-e5-small ONNX model + tokenizer (MIT, intfloat) and verify SHA-256.

Run once (build time, or before train.py). The API image COPYs the same files; nothing is fetched at run time.
Usage: python ml/fetch_model.py [target_dir]   (default: models/e5-small at the repo root)
"""
import hashlib
import json
import sys
import urllib.request
from pathlib import Path

MANIFEST = json.loads((Path(__file__).parent / "model-manifest.json").read_text(encoding="utf-8"))


def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def main() -> None:
    target = Path(sys.argv[1] if len(sys.argv) > 1 else Path(__file__).resolve().parent.parent / "models" / "e5-small")
    target.mkdir(parents=True, exist_ok=True)
    for f in MANIFEST["files"]:
        remote, local, digest = f["remote"], f["local"], f["sha256"]
        out = target / local
        if out.exists() and sha256(out) == digest:
            print(f"ok {local}")
            continue
        url = f"https://huggingface.co/{MANIFEST['repo']}/resolve/{MANIFEST['revision']}/{remote}"
        print(f"get {url}")
        tmp = out.with_suffix(out.suffix + ".part")
        urllib.request.urlretrieve(url, tmp)
        got = sha256(tmp)
        if got != digest:
            tmp.unlink()
            raise SystemExit(f"sha256 mismatch for {local}: {got}")
        tmp.replace(out)
        print(f"ok {local}")


if __name__ == "__main__":
    main()
