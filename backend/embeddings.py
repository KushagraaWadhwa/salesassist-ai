"""Local embedding and reranking models plus the per-owner retrieval cache."""
import threading
from collections import OrderedDict
from functools import lru_cache

import numpy as np
from rank_bm25 import BM25Okapi
from sentence_transformers import CrossEncoder, SentenceTransformer
from fastapi import HTTPException

from backend.config import EMBEDDING_VERSION, EMBED_MODEL_NAME, RERANK_MODEL_NAME
from backend.database import db
from backend.text_processing import tokenise

OwnerIndex = tuple[list[dict], BM25Okapi | None, np.ndarray]
INDEX_CACHE: OrderedDict[str, OwnerIndex] = OrderedDict()
INDEX_LOCK = threading.RLock()


@lru_cache(maxsize=1)
def embedder() -> SentenceTransformer:
    import os
    return SentenceTransformer(EMBED_MODEL_NAME, device=os.getenv("SALESASSIST_EMBED_DEVICE", "cpu"))


@lru_cache(maxsize=1)
def cross_encoder() -> CrossEncoder:
    import os
    return CrossEncoder(RERANK_MODEL_NAME, device=os.getenv("SALESASSIST_EMBED_DEVICE", "cpu"))


def invalidate_owner(owner: str) -> None:
    with INDEX_LOCK:
        INDEX_CACHE.pop(owner, None)


def owner_index(owner: str) -> OwnerIndex:
    with INDEX_LOCK:
        cached = INDEX_CACHE.get(owner)
        if cached is not None:
            INDEX_CACHE.move_to_end(owner)
            return cached

    with db() as conn:
        rows = conn.execute(
            "SELECT c.id,c.document_id,d.filename,c.ordinal,c.page_start,c.page_end,"
            "c.section,c.text,c.anchors,c.embedding,c.embedding_version "
            "FROM chunks c JOIN documents d ON d.id=c.document_id "
            "WHERE d.owner=? ORDER BY c.id", (owner,),
        ).fetchall()
    if not rows:
        return [], None, np.empty((0, 0), dtype=np.float32)
    if any(row["embedding_version"] != EMBEDDING_VERSION for row in rows):
        raise HTTPException(409, "Stored embeddings use another model version; reindex this user's PDFs")

    records = [dict(row) for row in rows]
    corpus = [tokenise(row["text"]) for row in records]
    index: OwnerIndex = (
        records,
        BM25Okapi(corpus),
        np.vstack([np.frombuffer(row["embedding"], dtype=np.float32) for row in records]),
    )
    with INDEX_LOCK:
        INDEX_CACHE[owner] = index
        INDEX_CACHE.move_to_end(owner)
        while len(INDEX_CACHE) > 32:
            INDEX_CACHE.popitem(last=False)
    return index
