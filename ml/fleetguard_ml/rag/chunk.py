"""Documents in, citable chunks out."""
import re
from dataclasses import dataclass
from pathlib import Path


@dataclass(frozen=True)
class Chunk:
    id: str  # stable, e.g. MAN-01#finding-an-air-leak
    doc_id: str
    title: str
    section: str
    type: str  # manual, policy, procedure, incident, anomaly, telemetry
    provenance: str
    text: str

    @property
    def searchable(self) -> str:
        return f"{self.title}. {self.section}. {self.text}"


slug = lambda s: re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")  # noqa: E731


def read_document(path: Path):
    _, head, body = path.read_text(encoding="utf-8").split("---\n", 2)
    return dict(line.split(": ", 1) for line in head.strip().splitlines()), body


def windows(words, size, overlap):
    step = max(1, size - overlap)
    return [words[i:i + size] for i in range(0, max(1, len(words) - overlap), step)]


def chunk_document(meta: dict, body: str, size: int = 140, overlap: int = 30) -> list[Chunk]:
    """One chunk per section; a long section is cut into overlapping windows of `size` words."""
    out = []
    for part in re.split(r"^## ", body, flags=re.M)[1:]:
        section, _, text = part.partition("\n")
        pieces = windows(text.split(), size, overlap)
        for i, w in enumerate(pieces):
            cid = f"{meta['id']}#{slug(section)}" + (f"-{i + 1}" if len(pieces) > 1 else "")
            out.append(Chunk(cid, meta["id"], meta["title"], section.strip(), meta["type"], meta["provenance"], " ".join(w)))
    return out


def chunk_fixed(meta: dict, body: str, size: int, overlap: int) -> list[tuple[Chunk, set[str]]]:
    """Ignores sections (used only by the chunking ablation). Also returns which sections each window touches."""
    words, owner = [], []
    for part in re.split(r"^## ", body, flags=re.M)[1:]:
        section, _, text = part.partition("\n")
        w = (section + ". " + text).split()
        words += w
        owner += [f"{meta['id']}#{slug(section)}"] * len(w)
    out, step = [], max(1, size - overlap)
    for n, i in enumerate(range(0, max(1, len(words) - overlap), step)):
        c = Chunk(f"{meta['id']}#w{n}", meta["id"], meta["title"], "", meta["type"], meta["provenance"], " ".join(words[i:i + size]))
        out.append((c, set(owner[i:i + size])))
    return out


def load_knowledge(folder: Path, **kw) -> list[Chunk]:
    return [c for path in sorted(folder.glob("*.md")) for c in chunk_document(*read_document(path), **kw)]
