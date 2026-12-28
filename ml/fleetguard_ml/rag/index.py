"""Hybrid search: BM25 for exact terms and FAISS over LSA vectors for related wording, joined by rank."""
from collections import Counter
from dataclasses import dataclass

import numpy as np

from .chunk import Chunk
from .embed import LsaEmbedder, words

try:
    import faiss
except ImportError:  # the same exact search in NumPy, so a missing wheel never stops the service
    faiss = None

K1, B, RRF_K = 1.5, 0.75, 60


@dataclass
class Hit:
    chunk: Chunk
    similarity: float  # cosine between LSA vectors
    bm25: float
    score: float  # reciprocal rank fusion
    coverage: float  # share of the question's words, weighted by rarity, that this chunk contains
    pinned: bool = False  # added because it is about the chosen vehicle, not because it matched


class HybridIndex:
    def __init__(self, chunks: list[Chunk], dim: int = 48, embedder: LsaEmbedder | None = None):
        self.chunks = chunks
        texts = [c.searchable for c in chunks]
        self.embedder = embedder or LsaEmbedder(texts, dim)
        self.vectors = self.embedder.embed(texts)
        self.bags = [Counter(words(t)) for t in texts]
        self.avg = float(np.mean([sum(b.values()) for b in self.bags]))
        df = Counter(w for b in self.bags for w in b)
        n = len(chunks)
        self.idf = {w: float(np.log(1 + (n - d + 0.5) / (d + 0.5))) for w, d in df.items()}
        self.unseen = float(np.log(1 + (n + 0.5) / 0.5))
        self.faiss = None
        if faiss is not None:
            self.faiss = faiss.IndexFlatIP(self.vectors.shape[1])
            self.faiss.add(self.vectors)

    @property
    def backend(self):
        return "faiss IndexFlatIP" if self.faiss is not None else "numpy"

    def _bm25(self, terms, bag):
        size = sum(bag.values())
        return sum(self.idf.get(t, self.unseen) * bag[t] * (K1 + 1) / (bag[t] + K1 * (1 - B + B * size / self.avg)) for t in terms if t in bag)

    def _coverage(self, terms, bag):
        total = sum(self.idf.get(t, self.unseen) for t in terms)
        return sum(self.idf.get(t, self.unseen) for t in terms if t in bag) / total if total else 0.0

    def _dense(self, q):
        if self.faiss is None:
            return self.vectors @ q[0]
        d, i = self.faiss.search(q, len(self.chunks))
        out = np.empty(len(self.chunks), np.float32)
        out[i[0]] = d[0]
        return out

    def search(self, query: str, k: int = 5, extra: list[Chunk] = (), mode: str = "hybrid") -> list[Hit]:
        """`extra` holds live records (telemetry, incidents) that are ranked together with the knowledge base."""
        terms = set(words(query))
        q = self.embedder.embed([query])
        dense, bags, chunks = self._dense(q), self.bags, self.chunks
        if extra:
            texts = [c.searchable for c in extra]
            dense = np.concatenate([dense, self.embedder.embed(texts) @ q[0]])
            bags = bags + [Counter(words(t)) for t in texts]
            chunks = chunks + list(extra)
        sparse = np.array([self._bm25(terms, b) for b in bags])
        rank = lambda s: np.argsort(np.argsort(-s, kind="stable"), kind="stable")  # noqa: E731
        fused = {"bm25": sparse, "dense": dense}.get(mode)
        if fused is None:
            fused = 1 / (RRF_K + 1 + rank(dense)) + np.where(sparse > 0, 1 / (RRF_K + 1 + rank(sparse)), 0)
        top = np.argsort(-fused, kind="stable")[:k]
        return [Hit(chunks[i], float(dense[i]), float(sparse[i]), float(fused[i]), self._coverage(terms, bags[i])) for i in top]
