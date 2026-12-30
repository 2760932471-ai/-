"""Build an offline, on-device Mandarin option from the MIT MeloTTS export.

No audio or user content is an input to this step. Weights stay out of git.
Use a verified sherpa-onnx vits-melo-tts-zh_en release (see README).
"""
import gzip
import json
import sys
from pathlib import Path

import numpy as np
import onnx
from onnx import helper, numpy_helper


def package(source: Path, target: Path):
    target.mkdir(parents=True, exist_ok=True)
    model = onnx.load(source / "model.onnx", load_external_data=False)
    metadata = {m.key: m.value for m in model.metadata_props}
    if (metadata.get("license") != "MIT license" or metadata.get("model_type") != "melo-vits"
            or metadata.get("speaker_id") != "1" or metadata.get("sample_rate") != "44100"):
        raise ValueError("Unexpected model")
    weights = {p.name: p for p in model.graph.initializer}
    # Per-channel symmetric quantization for transfers. DequantizeLinear
    # feeds FP32 to the original ops so no integer convolution kernel or
    # calibration on users' recordings is required.
    axes = {n.input[1]: int(n.op_type == "ConvTranspose")
            for n in model.graph.node if n.op_type in ("Conv", "ConvTranspose")}
    init, nodes = [], []
    for name, p in weights.items():
        if name not in axes or len(p.raw_data) < 8192:
            init.append(p)
            continue
        w = numpy_helper.to_array(p)
        axis = axes[name]
        reduce = tuple(i for i in range(w.ndim) if i != axis)
        peak = np.max(np.abs(w), axis=reduce, keepdims=True)
        scale = np.maximum(peak / 127, 1e-10).astype("float32")
        q = np.rint(w / scale).clip(-127, 127).astype("int8")
        args = [name + suffix for suffix in (".q8", ".scale", ".zero")]
        values = [q, scale.reshape(-1), np.zeros(scale.size, dtype="int8")]
        init.extend(numpy_helper.from_array(x, key) for x, key in zip(values, args))
        nodes.append(helper.make_node("DequantizeLinear", args, [name], axis=axis))
    del model.graph.initializer[:]
    model.graph.initializer.extend(init)
    nodes.extend(list(model.graph.node))
    del model.graph.node[:]
    model.graph.node.extend(nodes)
    onnx.checker.check_model(model)
    onnx.save(model, target / "voice.onnx")
    phones = {k: int(v) for k, v in (ln.split() for ln in (source / "tokens.txt").read_text().splitlines())}
    words = {}
    for ln in (source / "lexicon.txt").read_text().splitlines():
        word, *rest = ln.split()
        n = len(rest) // 2
        if len(word) > 30 or not word.isalnum() or not n or n * 2 != len(rest):
            continue
        if any(s not in phones for s in rest[:n]):
            continue
        words.setdefault(word, [phones[t] for t in rest[:n]] + list(map(int, rest[n:])))
    data = json.dumps({"phones": phones, "words": words}, ensure_ascii=False, separators=(",", ":")).encode()
    (target / "dict.gz").write_bytes(gzip.compress(data, compresslevel=7, mtime=0))
    print("voice package:", (target / "voice.onnx").stat().st_size, len(words), "entries")


if __name__ == "__main__":
    package(Path(sys.argv[1]), Path(sys.argv[2]))
