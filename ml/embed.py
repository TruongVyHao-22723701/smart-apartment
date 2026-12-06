"""e5-small embedding with onnxruntime + tokenizers: the exact computation the Node service repeats.

`query: ` prefix, one text per run (the int8 model quantises activations per call, so batch padding would
shift vectors), max 128 tokens, mean pooling over the attention mask, L2 normalisation (e5 model card).
"""
from pathlib import Path

import numpy as np
import onnxruntime as ort
from tokenizers import Tokenizer

MODEL_DIR = Path(__file__).resolve().parent.parent / "models" / "e5-small"
MAX_TOKENS = 128
PREFIX = "query: "


class E5:
    def __init__(self, model_dir: Path = MODEL_DIR) -> None:
        opts = ort.SessionOptions()
        opts.intra_op_num_threads = 2
        self.session = ort.InferenceSession(str(model_dir / "model.onnx"), opts, providers=["CPUExecutionProvider"])
        self.inputs = {i.name for i in self.session.get_inputs()}
        self.tok = Tokenizer.from_file(str(model_dir / "tokenizer.json"))
        self.tok.enable_truncation(MAX_TOKENS)

    def embed(self, texts: list[str], batch: int = 1, prefix: str = PREFIX) -> np.ndarray:
        out = []
        for i in range(0, len(texts), batch):
            enc = self.tok.encode_batch([prefix + t for t in texts[i : i + batch]])
            width = max(len(e.ids) for e in enc)
            ids = np.zeros((len(enc), width), dtype=np.int64)
            mask = np.zeros((len(enc), width), dtype=np.int64)
            for r, e in enumerate(enc):
                ids[r, : len(e.ids)] = e.ids
                mask[r, : len(e.ids)] = 1
            feed = {"input_ids": ids, "attention_mask": mask}
            if "token_type_ids" in self.inputs:
                feed["token_type_ids"] = np.zeros_like(ids)
            hidden = self.session.run(None, feed)[0]  # (n, width, 384)
            m = mask[..., None].astype(np.float32)
            v = (hidden * m).sum(1) / np.maximum(m.sum(1), 1e-9)
            out.append(v / np.linalg.norm(v, axis=1, keepdims=True))
        return np.vstack(out).astype(np.float32)


if __name__ == "__main__":
    e = E5()
    print([i.name for i in e.session.get_inputs()], [o.name for o in e.session.get_outputs()])
    v = e.embed(["Thang máy bị kẹt giữa tầng 5", "thang may ket tang 5 roi", "Hàng xóm hát karaoke ồn quá"])
    print(np.round(v @ v.T, 3))
