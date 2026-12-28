"""
Text to vectors without a neural network: TF-IDF over word stems and character n-grams, then a truncated SVD (latent
semantic analysis). It is fitted on the knowledge base in well under a second and needs only NumPy, which is what lets
the whole service run inside a 512 MB free instance.
"""
import re
from collections import Counter

import numpy as np

STOP = set("a an the and or of to in on at for from by with without is are was were be been being it its this that these those as if then than so do does did can could should would may might will not no i my we our you your he she they them their what which who when where why how there here about into over under up down out off more most very just also any all some each has have had get got go going me us only after before while during".split())
SUFFIX = ("ations", "ation", "ingly", "ments", "ment", "ness", "ings", "ing", "edly", "ies", "ied", "ers", "est", "ed", "er", "es", "ly", "s", "e")


def stem(w: str) -> str:
    for s in SUFFIX:
        if w.endswith(s) and len(w) - len(s) >= 3:
            w = w[: -len(s)] + ("y" if s in ("ies", "ied") else "")
            break
    return w[:-1] if len(w) > 3 and w[-1] == w[-2] else w


def words(text: str) -> list[str]:
    text = text.lower().replace("tire", "tyre").replace("colour", "color")
    return [stem(w) for w in re.findall(r"[a-z]+(?:-[a-z]+)?|\d+(?:\.\d+)?", text) if w not in STOP and len(w) > 1]


def grams(text: str) -> list[str]:
    return [f"#{t[i:i + 4]}" for w in re.findall(r"[a-z]{4,}", text.lower()) if w not in STOP for t in (f"<{w}>",) for i in range(len(t) - 3)]


class LsaEmbedder:
    def __init__(self, texts: list[str], dim: int = 48, use_grams: bool = True):
        self.use_grams = use_grams
        docs = [self.tokens(t) for t in texts]
        df = Counter(w for d in docs for w in set(d))
        self.vocab = {w: i for i, w in enumerate(sorted(df))}
        self.idf = np.array([np.log((1 + len(docs)) / (1 + df[w])) + 1 for w in self.vocab], np.float32)
        m = np.stack([self._tfidf(d) for d in docs])
        _, s, vt = np.linalg.svd(m, full_matrices=False)
        k = min(dim, int((s > 1e-6).sum()))
        self.basis = vt[:k].astype(np.float32)
        self.dim = k

    def tokens(self, text):
        return words(text) + (grams(text) if self.use_grams else [])

    def _tfidf(self, tokens):
        v = np.zeros(len(self.vocab), np.float32)
        for w, n in Counter(tokens).items():
            if w in self.vocab:
                v[self.vocab[w]] = (1 + np.log(n)) * (0.35 if w[0] == "#" else 1.0)
        v *= self.idf
        return v / (np.linalg.norm(v) or 1)

    def tfidf(self, texts):
        return np.stack([self._tfidf(self.tokens(t)) for t in texts])

    def embed(self, texts):
        e = self.tfidf(texts) @ self.basis.T
        return (e / np.maximum(np.linalg.norm(e, axis=1, keepdims=True), 1e-9)).astype(np.float32)
