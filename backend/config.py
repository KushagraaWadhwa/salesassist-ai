"""Runtime configuration for the SalesAssist API."""
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DB_PATH = Path(os.getenv("SALESASSIST_DB", ROOT / "salesassist.sqlite3"))
MAX_BYTES = int(os.getenv("SALESASSIST_MAX_PDF_BYTES", 20 * 1024 * 1024))
EMBED_MODEL_NAME = os.getenv("SALESASSIST_EMBED_MODEL", "sentence-transformers/all-MiniLM-L6-v2")
EMBEDDING_VERSION = os.getenv("SALESASSIST_EMBEDDING_VERSION", "minilm-l6-v2-v1")
RERANK_MODEL_NAME = os.getenv("SALESASSIST_RERANK_MODEL", "cross-encoder/ms-marco-MiniLM-L-6-v2")
CHUNK_WORDS = int(os.getenv("SALESASSIST_CHUNK_WORDS", "300"))
CHUNK_OVERLAP = int(os.getenv("SALESASSIST_CHUNK_OVERLAP", "60"))


def enabled(name: str, default: bool = True) -> bool:
    raw = os.getenv(name)
    return default if raw is None else raw.lower() not in {"0", "false", "no"}
