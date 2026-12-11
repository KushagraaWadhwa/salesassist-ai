"""PDF validation, extraction, passage embedding, and graph-index persistence."""
import asyncio
import hashlib
import json
import re
import uuid
from pathlib import Path

import numpy as np
from fastapi import HTTPException, UploadFile
from pypdf import PdfReader

from backend.config import EMBEDDING_VERSION, MAX_BYTES
from backend.database import db
from backend.embeddings import embedder, invalidate_owner
from backend.text_processing import make_chunks


async def ingest_pdf(owner: str, file: UploadFile) -> dict:
    filename = Path(file.filename or "document.pdf").name
    if not filename.lower().endswith(".pdf"):
        raise HTTPException(415, "Only PDF files are supported")
    payload = await file.read(MAX_BYTES + 1)
    if len(payload) > MAX_BYTES:
        raise HTTPException(413, f"PDF exceeds the {MAX_BYTES // (1024 * 1024)} MB limit")
    if not payload.startswith(b"%PDF-"):
        raise HTTPException(415, "File does not have a valid PDF signature")
    digest = hashlib.sha256(payload).hexdigest()
    try:
        import io
        reader = PdfReader(io.BytesIO(payload), strict=True)
        pages = [
            (index + 1, re.sub(r"\s+", " ", page.extract_text() or "").strip())
            for index, page in enumerate(reader.pages)
        ]
    except Exception as exc:
        raise HTTPException(422, "PDF could not be parsed") from exc
    pages = [(number, text) for number, text in pages if text]
    if not pages:
        raise HTTPException(422, "PDF has no extractable text")
    passages = make_chunks(pages)
    if not passages:
        raise HTTPException(422, "PDF did not produce searchable text")
    try:
        vectors = await asyncio.to_thread(
            lambda: embedder().encode(
                [passage["text"] for passage in passages],
                normalize_embeddings=True,
                batch_size=32,
                show_progress_bar=False,
            )
        )
    except Exception as exc:
        raise HTTPException(503, f"Could not initialize local embedding model: {type(exc).__name__}") from exc

    document_id = str(uuid.uuid4())
    with db() as conn:
        prior = conn.execute(
            "SELECT id,filename FROM documents WHERE owner=? AND sha256=?", (owner, digest)
        ).fetchone()
        if prior:
            existing = conn.execute(
                "SELECT COUNT(*) FROM chunks WHERE document_id=?", (prior["id"],)
            ).fetchone()[0]
            current_version = conn.execute(
                "SELECT COUNT(*) FROM chunks WHERE document_id=? AND embedding_version=?",
                (prior["id"], EMBEDDING_VERSION),
            ).fetchone()[0]
            if existing and existing == current_version:
                return {
                    "document_id": prior["id"], "filename": prior["filename"],
                    "pages": len(pages), "chunks": existing, "duplicate": True,
                }
            if existing:
                conn.execute("DELETE FROM chunks WHERE document_id=?", (prior["id"],))
            # Upgrade legacy documents and reindex when the configured embedding version changes.
            document_id, filename = prior["id"], prior["filename"]
        else:
            conn.execute(
                "INSERT INTO documents(id,owner,filename,sha256) VALUES(?,?,?,?)",
                (document_id, owner, filename, digest),
            )

        chunk_rows = []
        for ordinal, (passage, vector) in enumerate(zip(passages, vectors)):
            passage_id = str(uuid.uuid4())
            passage["id"] = passage_id
            chunk_rows.append((
                passage_id, document_id, ordinal, passage["page_start"], passage["page_end"],
                passage["section"], passage["text"], json.dumps(passage["anchors"]),
                np.asarray(vector, dtype=np.float32).tobytes(), EMBEDDING_VERSION,
            ))
        conn.executemany(
            "INSERT INTO chunks(id,document_id,ordinal,page_start,page_end,section,text,anchors,embedding,embedding_version) "
            "VALUES(?,?,?,?,?,?,?,?,?,?)", chunk_rows,
        )
        anchor_rows = [
            (passage["id"], anchor, 1.0)
            for passage in passages for anchor in passage["anchors"]
        ]
        conn.executemany(
            "INSERT OR IGNORE INTO evidence_anchors(chunk_id,anchor,weight) VALUES(?,?,?)",
            anchor_rows,
        )

    invalidate_owner(owner)
    return {
        "document_id": document_id,
        "filename": filename,
        "pages": len(pages),
        "chunks": len(passages),
        "graph_anchor_postings": len(anchor_rows),
        "embedding_model": EMBEDDING_VERSION,
        "duplicate": False,
    }
