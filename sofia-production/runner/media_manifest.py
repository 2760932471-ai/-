"""Pin deployable media from explicit, separate directories. No directory upload."""
import argparse
import hashlib
import json
from pathlib import Path

TYPES = {"mp4":"video/mp4", "mjs":"text/javascript; charset=utf-8", "wasm":"application/wasm",
         "onnx":"application/octet-stream", "gz":"application/gzip", "webp":"image/webp",
         "txt":"text/plain; charset=utf-8", "srt":"application/x-subrip; charset=utf-8",
         "wav":"audio/wav", "zip":"application/zip", "json":"application/json"}
COMPONENTS = ("voice.onnx","dict.gz","ort.mjs","ort-wasm-simd-threaded.mjs","ort-wasm-simd-threaded.wasm",
              "mediabunny.mjs","aac.mjs","licenses.txt")
DELIVERY = ("film.mp4","poster.webp","chapters.webp","evidence.json","story.srt","script.txt","models.zip","voice.wav")
CHUNK = 4*1024*1024


def pin(path, store, cache):
    digest = hashlib.sha256()
    length = 0
    parts = []
    with path.open("rb") as f:
        while block := f.read(CHUNK):
            d = hashlib.sha256(block).hexdigest()
            digest.update(block)
            target = store / d
            target.write_bytes(block)
            length += len(block)
            parts.append([len(block), d])
    if not 0 < len(parts) <= 30:
        raise ValueError("Item is empty or too large")
    return dict(type=TYPES[path.suffix[1:]], bytes=length, sha=digest.hexdigest(), parts=parts, cache=cache)


def main():
    p = argparse.ArgumentParser()
    for key in ("components", "chunks", "manifest"):
        p.add_argument(key, type=Path)
    p.add_argument("--delivery", type=Path)
    args = p.parse_args()
    args.chunks.mkdir(exist_ok=True,parents=True)
    items = {key:pin(args.components/key,args.chunks,True) for key in COMPONENTS}
    if args.delivery:
        for key in DELIVERY:
            path=args.delivery/key
            if not path.exists() and key in ("models.zip","voice.wav"):
                continue
            items[key] = pin(path, args.chunks, False)
    args.manifest.write_text(json.dumps(items,indent=2)+"\n")
    print(len(items), "files,", sum(v["bytes"] for v in items.values()), "bytes")


if __name__ == "__main__":
    main()
