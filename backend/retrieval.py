"""Adaptive hybrid retrieval, sparse evidence-graph traversal, and reranking."""
import os
import re
from collections import Counter, defaultdict

import numpy as np
from fastapi import HTTPException
from rank_bm25 import BM25Okapi

from backend.config import enabled
from backend.database import db
from backend.embeddings import cross_encoder, embedder, owner_index
from backend.text_processing import STOP, tokenise


def intent(question: str) -> str:
    query = question.lower()
    if any(term in query for term in ("compare", "difference", "versus", " vs ", "which is better", "both")):
        return "comparison"
    if any(term in query for term in ("and then", "before", "after", "relationship", "across")) or re.search(r"how does .+ affect", query):
        return "multi_hop"
    return "direct"


def query_plan(question: str, query_intent: str) -> list[str]:
    if not enabled("SALESASSIST_ENABLE_QUERY_PLANNER"):
        return [question]
    routes = [question]
    if query_intent == "comparison":
        match = re.search(
            r"(?:between|compare)\s+(.+?)\s+(?:and|with|versus|vs\.?|to)\s+(.+?)(?:\?|$)",
            question,
            re.I,
        )
        if match:
            routes.extend([match.group(1), match.group(2)])
    elif query_intent == "multi_hop":
        clauses = re.split(r"\b(?:and then|before|after|while|as well as)\b|[;?]", question, flags=re.I)
        routes.extend(clause.strip() for clause in clauses if len(tokenise(clause)) >= 3)
    return list(dict.fromkeys(route.strip() for route in routes if route.strip()))[:3]


def retrieve(owner: str, question: str, top_k: int = 8) -> tuple[list[dict], dict]:
    rows, bm25, vectors = owner_index(owner)
    if not rows or bm25 is None:
        return [], {"lexical_candidates": 0, "semantic_candidates": 0, "graph_expansions": 0}

    query_intent = intent(question)
    routes = query_plan(question, query_intent)
    route_vectors = embedder().encode(routes, normalize_embeddings=True, show_progress_bar=False)
    query_tokens = tokenise(question)
    lexical_scores = np.asarray(bm25.get_scores(query_tokens), dtype=float)
    semantic_scores = vectors @ np.asarray(route_vectors[0], dtype=np.float32)

    fused = defaultdict(float)
    lexical_orders, semantic_orders = [], []
    for route, vector in zip(routes, route_vectors):
        lexical = np.asarray(bm25.get_scores(tokenise(route)), dtype=float)
        semantic = vectors @ np.asarray(vector, dtype=np.float32)
        lexical_order = np.argsort(-lexical)[:min(30, len(rows))]
        semantic_order = np.argsort(-semantic)[:min(30, len(rows))]
        lexical_orders.append(lexical_order)
        semantic_orders.append(semantic_order)
        for rank, index in enumerate(lexical_order, 1):
            fused[int(index)] += 1 / (60 + rank)
        for rank, index in enumerate(semantic_order, 1):
            fused[int(index)] += 1 / (60 + rank)
    lexical_candidates = np.unique(np.concatenate(lexical_orders))
    semantic_candidates = np.unique(np.concatenate(semantic_orders))
    seeds = sorted(fused, key=fused.get, reverse=True)[:20]

    graph_boost, expanded = defaultdict(float), set()
    seed_ids = [rows[index]["id"] for index in seeds[:8]]
    if seed_ids and enabled("SALESASSIST_ENABLE_EVIDENCE_GRAPH"):
        placeholders = ",".join("?" for _ in seed_ids)
        with db() as conn:
            graph_rows = conn.execute(
                f"WITH rare(anchor) AS ("
                "SELECT a.anchor FROM evidence_anchors a "
                "JOIN chunks c ON c.id=a.chunk_id JOIN documents d ON d.id=c.document_id "
                "WHERE d.owner=? GROUP BY a.anchor HAVING COUNT(*)<=80) "
                "SELECT target.chunk_id,COUNT(DISTINCT source.anchor) shared "
                "FROM evidence_anchors source JOIN rare USING(anchor) "
                "JOIN evidence_anchors target ON target.anchor=source.anchor "
                "JOIN chunks sc ON sc.id=source.chunk_id JOIN documents sd ON sd.id=sc.document_id "
                "JOIN chunks tc ON tc.id=target.chunk_id JOIN documents td ON td.id=tc.document_id "
                f"WHERE source.chunk_id IN ({placeholders}) AND sd.owner=? AND td.owner=? "
                "GROUP BY target.chunk_id",
                (owner, *seed_ids, owner, owner),
            ).fetchall()
        index_by_id = {row["id"]: index for index, row in enumerate(rows)}
        for graph_row in graph_rows:
            index = index_by_id.get(graph_row["chunk_id"])
            if index is not None and index not in seeds:
                graph_boost[index] = min(.0035, graph_boost[index] + .001 * graph_row["shared"])
                expanded.add(index)
    for index, boost in graph_boost.items():
        fused[index] += boost

    rerank_pool = sorted(fused, key=fused.get, reverse=True)[:min(32, len(fused))]
    reranker_used, selected = "rrf_fallback", rerank_pool
    if rerank_pool and enabled("SALESASSIST_ENABLE_RERANKER"):
        try:
            pairs = [(question, rows[index]["text"][:1800]) for index in rerank_pool]
            scores = cross_encoder().predict(pairs, batch_size=16, show_progress_bar=False)
            score_by_id = {index: float(score) for index, score in zip(rerank_pool, scores)}
            selected = sorted(rerank_pool, key=lambda index: (score_by_id[index], fused[index]), reverse=True)
            reranker_used = "cross_encoder"
        except Exception:
            # Keep retrieval usable if the optional reranker model cannot be fetched or loaded.
            pass

    corpus = [tokenise(row["text"]) for row in rows]
    results, used_pages = [], Counter()
    query_terms = set(query_tokens)
    for index in selected:
        row = rows[index]
        page_key = (row["document_id"], row["page_start"])
        if used_pages[page_key] >= 2:
            continue
        used_pages[page_key] += 1
        coverage = len(query_terms & set(corpus[index])) / max(1, len(query_terms))
        results.append({
            "chunk_id": row["id"], "document_id": row["document_id"],
            "filename": row["filename"], "page": row["page_start"],
            "section": row["section"], "text": row["text"],
            "score": round(float(fused[index]), 6),
            "semantic_score": round(float(semantic_scores[index]), 4),
            "lexical_score": round(float(lexical_scores[index]), 4),
            "query_coverage": round(coverage, 3), "graph_linked": index in expanded,
        })
        if len(results) >= top_k:
            break
    return results, {
        "intent": query_intent,
        "query_routes": len(routes),
        "lexical_candidates": len(lexical_candidates),
        "semantic_candidates": len(semantic_candidates),
        "graph_expansions": len(expanded),
        "reranker": reranker_used,
    }


def support_signal(evidence: list[dict]) -> float:
    if not evidence:
        return 0.0
    return max(item["semantic_score"] + min(.15, item["query_coverage"] * .15) for item in evidence[:3])


def focused_query(question: str) -> str:
    """Remove conversational framing for at most one low-cost corrective search."""
    return " ".join(dict.fromkeys(word for word in tokenise(question) if word not in STOP))
