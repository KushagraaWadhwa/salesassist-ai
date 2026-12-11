"""SQLite connection handling and schema initialization."""
import json
import sqlite3

from backend.config import DB_PATH


def db() -> sqlite3.Connection:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(DB_PATH, timeout=30)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys=ON")
    conn.execute("PRAGMA journal_mode=WAL")
    return conn


def initialize_database() -> None:
    with db() as conn:
        conn.executescript("""
          CREATE TABLE IF NOT EXISTS documents(
            id TEXT PRIMARY KEY, owner TEXT NOT NULL, filename TEXT NOT NULL,
            sha256 TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            UNIQUE(owner,sha256));
          CREATE TABLE IF NOT EXISTS chunks(
            id TEXT PRIMARY KEY, document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
            ordinal INTEGER NOT NULL, page_start INTEGER NOT NULL, page_end INTEGER NOT NULL,
            section TEXT NOT NULL, text TEXT NOT NULL, anchors TEXT NOT NULL,
            embedding BLOB NOT NULL, embedding_version TEXT NOT NULL, UNIQUE(document_id,ordinal));
          CREATE TABLE IF NOT EXISTS evidence_anchors(
            chunk_id TEXT NOT NULL REFERENCES chunks(id) ON DELETE CASCADE,
            anchor TEXT NOT NULL, weight REAL NOT NULL DEFAULT 1, PRIMARY KEY(chunk_id,anchor));
          CREATE INDEX IF NOT EXISTS documents_owner ON documents(owner);
          CREATE INDEX IF NOT EXISTS chunks_document ON chunks(document_id,ordinal);
          CREATE INDEX IF NOT EXISTS evidence_anchor_lookup ON evidence_anchors(anchor,chunk_id);
        """)
        # Backfill the sparse graph index if a previous process stopped after passage insertion.
        for row in conn.execute("SELECT id,anchors FROM chunks"):
            conn.executemany(
                "INSERT OR IGNORE INTO evidence_anchors(chunk_id,anchor) VALUES(?,?)",
                [(row["id"], anchor) for anchor in json.loads(row["anchors"])],
            )


initialize_database()
