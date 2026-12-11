"""HTTP routes: authentication, document library, and evidence-grounded answers."""
import os
import time

from fastapi import APIRouter, File, HTTPException, UploadFile, WebSocket, WebSocketDisconnect
from pydantic import BaseModel, Field

from backend.auth import CurrentUser, user_for_token
from backend.config import EMBEDDING_VERSION, RERANK_MODEL_NAME, enabled
from backend.database import db
from backend.embeddings import invalidate_owner
from backend.ingestion import ingest_pdf
from backend.question_detection import is_question_candidate
from backend.retrieval import focused_query, intent, retrieve, support_signal
from backend.synthesis import find_conflicts, synthesize

router = APIRouter(prefix="/api")

_local_transcriber = None


@router.websocket("/live-audio")
async def live_audio(websocket: WebSocket):
    """Transcribe explicitly shared meeting audio locally; audio never leaves this API."""
    await websocket.accept()
    try:
        first = await websocket.receive_json()
        token = first.get("token", "") if isinstance(first, dict) else ""
        if not token or not user_for_token(token):
            await websocket.send_json({"type": "error", "message": "Workspace token is invalid."})
            await websocket.close(code=4401)
            return

        import asyncio
        import numpy as np
        from faster_whisper import WhisperModel

        global _local_transcriber
        if _local_transcriber is None:
            await websocket.send_json({"type": "status", "message": "Loading local speech model…"})
            _local_transcriber = await asyncio.to_thread(
                WhisperModel, os.getenv("SALESASSIST_STT_MODEL", "tiny"),
                device="cpu", compute_type="int8",
            )
        await websocket.send_json({"type": "ready", "message": "Local transcription ready. Audio stays on this computer."})

        audio = bytearray()
        bytes_per_second = 16_000 * 2
        window_bytes = 5 * bytes_per_second
        while True:
            packet = await websocket.receive()
            if packet.get("type") == "websocket.disconnect":
                break
            data = packet.get("bytes")
            if not data:
                continue
            audio.extend(data)
            if len(audio) > window_bytes * 2:
                del audio[:-window_bytes]
            if len(audio) < window_bytes:
                continue

            pcm = bytes(audio[:window_bytes])
            del audio[:window_bytes]
            samples = np.frombuffer(pcm, dtype=np.int16).astype(np.float32) / 32768.0
            segments, _ = await asyncio.to_thread(
                _local_transcriber.transcribe, samples,
                beam_size=1, vad_filter=True, condition_on_previous_text=False,
            )
            text = " ".join(segment.text.strip() for segment in segments).strip()
            if text:
                await websocket.send_json({
                    "type": "transcript", "text": text, "final": True,
                    "question_candidate": is_question_candidate(text),
                })
    except WebSocketDisconnect:
        return
    except Exception as exc:
        try:
            await websocket.send_json({"type": "error", "message": f"Local transcription failed ({type(exc).__name__})."})
            await websocket.close(code=1011)
        except Exception:
            pass


class Question(BaseModel):
    question: str = Field(min_length=3, max_length=1000)


@router.get("/health")
def health():
    return {
        "status": "ok",
        "version": "2.1.0",
        "retrieval": "evidence-graph-hybrid-rrf-cross-encoder",
        "embedding_model": EMBEDDING_VERSION,
        "reranker_model": RERANK_MODEL_NAME,
        "reranker_enabled": enabled("SALESASSIST_ENABLE_RERANKER"),
        "evidence_graph_enabled": enabled("SALESASSIST_ENABLE_EVIDENCE_GRAPH"),
        "query_planner_enabled": enabled("SALESASSIST_ENABLE_QUERY_PLANNER"),
        "synthesis": "gemini" if os.getenv("GEMINI_API_KEY") else "extractive",
        "transcription": "faster-whisper-local",
        "device": os.getenv("SALESASSIST_EMBED_DEVICE", "cpu"),
    }


@router.get("/documents")
def list_documents(user: CurrentUser):
    with db() as conn:
        rows = conn.execute(
            "SELECT d.id,d.filename,d.created_at,COUNT(c.id) chunks,"
            "COUNT(DISTINCT c.page_start) pages FROM documents d "
            "LEFT JOIN chunks c ON c.document_id=d.id WHERE d.owner=? "
            "GROUP BY d.id ORDER BY d.created_at DESC", (user,),
        ).fetchall()
    return {"documents": [dict(row) for row in rows]}


@router.post("/documents", status_code=201)
async def upload_document(user: CurrentUser, file: UploadFile = File(...)):
    return await ingest_pdf(user, file)


@router.delete("/documents/{document_id}")
def delete_document(document_id: str, user: CurrentUser):
    with db() as conn:
        found = conn.execute(
            "SELECT 1 FROM documents WHERE id=? AND owner=?", (document_id, user)
        ).fetchone()
        if not found:
            raise HTTPException(404, "Document not found")
        conn.execute("DELETE FROM documents WHERE id=? AND owner=?", (document_id, user))
    invalidate_owner(user)
    return {"deleted": True, "document_id": document_id}


@router.post("/answer")
def answer_question(body: Question, user: CurrentUser):
    retrieval_started = time.perf_counter()
    query_intent = intent(body.question)
    try:
        evidence, stats = retrieve(user, body.question, top_k=10 if query_intent != "direct" else 7)
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(503, f"Retrieval unavailable: {type(exc).__name__}") from exc

    corrective_passes = 0
    if evidence and support_signal(evidence) < .42:
        focused = focused_query(body.question)
        if focused and focused.lower() != body.question.lower().strip():
            try:
                alternative, alternate_stats = retrieve(
                    user, focused, top_k=10 if query_intent != "direct" else 7
                )
            except Exception:
                alternative, alternate_stats = [], {}
            if support_signal(alternative) > support_signal(evidence):
                evidence, stats, corrective_passes = alternative, alternate_stats, 1

    retrieval_ms = (time.perf_counter() - retrieval_started) * 1000
    if not evidence:
        return {
            "answer": "No indexed source documents are available for your account.",
            "abstained": True, "citations": [], "conflicts": [],
            "retrieval": {**stats, "intent": query_intent, "corrective_passes": corrective_passes, "candidate_sources": []},
            "timings_ms": {"retrieval": round(retrieval_ms, 2), "generation": 0},
        }

    conflicts = find_conflicts(evidence)
    support = max(item["semantic_score"] for item in evidence[:3])
    coverage = max(item["query_coverage"] for item in evidence[:3])
    candidates = [{"filename": item["filename"], "page": item["page"]} for item in evidence[:5]]
    base_retrieval = {
        **stats, "intent": query_intent, "corrective_passes": corrective_passes,
        "support_score": round(support, 3), "candidate_sources": candidates,
    }
    if support < .2 and coverage < .18:
        return {
            "answer": "I couldn't find enough support in your documents. Please follow up with your team.",
            "abstained": True, "citations": [], "conflicts": [], "retrieval": base_retrieval,
            "timings_ms": {"retrieval": round(retrieval_ms, 2), "generation": 0},
        }

    generation_started = time.perf_counter()
    try:
        answer, cited_ids = synthesize(body.question, evidence, query_intent, conflicts)
    except Exception as exc:
        raise HTTPException(502, f"Answer synthesis failed: {type(exc).__name__}") from exc
    generation_ms = (time.perf_counter() - generation_started) * 1000
    if not answer or not cited_ids:
        return {
            "answer": "The sources did not provide enough supported evidence to answer confidently.",
            "abstained": True, "citations": [], "conflicts": conflicts, "retrieval": base_retrieval,
            "timings_ms": {"retrieval": round(retrieval_ms, 2), "generation": round(generation_ms, 2)},
        }

    cited = set(cited_ids)
    citations = [
        {"document_id": item["document_id"], "filename": item["filename"],
         "page": item["page"], "chunk_id": item["chunk_id"],
         "score": item["score"], "section": item["section"]}
        for item in evidence if item["chunk_id"] in cited
    ]
    return {
        "answer": answer, "abstained": False, "citations": citations,
        "conflicts": conflicts, "retrieval": base_retrieval,
        "timings_ms": {"retrieval": round(retrieval_ms, 2), "generation": round(generation_ms, 2)},
    }
