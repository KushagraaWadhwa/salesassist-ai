# SalesAssist AI · Evidence Graph RAG

SalesAssist is a salesperson workspace with a source-grounded PDF copilot. Its retrieval system is designed as a demonstrable project contribution: an **owner-scoped evidence graph** links passages across a salesperson's PDFs, while hybrid retrieval gathers support and the answer carries traceable source citations. This is a project-specific combination of established research directions, not a claim that any individual technique is new to the research field.

## Retrieval design

1. **Structure-aware ingestion:** PDFs are extracted page by page and split into overlapping, page-addressable passages. Each passage retains document ID, source page, section hint, and normalized concept anchors.
2. **Local semantic index:** `sentence-transformers/all-MiniLM-L6-v2` embeds passages at ingestion. Embeddings are normalized, persisted in SQLite, and reused. PDF text and embeddings stay local.
3. **Hybrid candidate generation:** lexical BM25 and semantic similarity each produce ranked candidates; reciprocal-rank fusion combines them, so exact product terms and paraphrased questions can both retrieve evidence.
4. **Cross-encoder reranking:** the best 32 hybrid/graph candidates are reranked with `cross-encoder/ms-marco-MiniLM-L-6-v2`; if that model cannot load, reciprocal-rank fusion remains available and the response reports the fallback. Set `SALESASSIST_ENABLE_RERANKER=0` to disable it.
5. **Evidence graph expansion:** a sparse inverted graph connects passages through shared high-information anchors across the current user's documents. Retrieval traverses one bounded hop from initial candidates, helping multi-document and indirect questions without materializing quadratic all-pairs edges. Graph traversal is account-scoped.
6. **Adaptive query path:** direct questions use one search route. Comparison and multi-hop questions receive up to three deterministic query routes. Weak results get at most one focused-query correction. The API reports the intent, route count, graph expansions, reranker used, and corrective pass count.
7. **Conflict-aware cited synthesis:** candidate passages are checked for possible opposite-polarity overlap and then supplied with source IDs. When `GEMINI_API_KEY` is configured, Gemini generates a concise answer from those passages and returned source IDs are checked against the request's evidence allowlist. Without that key, the system uses an extractive answer. Both paths abstain when evidence is weak.

The contradiction detector is a lightweight heuristic and reports **potential** conflicts for human review; it is not a fact-level entailment model. Gemini citation validation confirms that cited IDs came from retrieved evidence; it does not mathematically prove every generated claim is entailed. This remains an explicit evaluation target.

## Project research angle

The working hypothesis is that cross-document concept traversal plus a cross-encoder will improve Recall@5 and citation support on multi-hop sales questions, while the bounded query planner avoids the unbounded cost of multi-agent retrieval. This is a hypothesis to test, not a result. Recent TREC RAG systems evaluate combinations such as BM25, query expansion, dense reranking, and query decomposition, which makes controlled ablations more useful than describing a stack of components as novel ([NIST TREC RAG 2025 proceedings](https://pages.nist.gov/trec-browser/trec34/rag/proceedings/)).

Compare graph, reranker, and query planner independently by setting `SALESASSIST_ENABLE_EVIDENCE_GRAPH=0`, `SALESASSIST_ENABLE_RERANKER=0`, and `SALESASSIST_ENABLE_QUERY_PLANNER=0`. Keep the same corpus and questions for every run.

## Local setup

Use Python 3.11+ and Node 20+. Install API dependencies from the repository root and web dependencies under `web/`:

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
cd web
npm install
cd ..
```

On Windows, double-click `Open SalesAssist.cmd` to start the API and UI in separate PowerShell windows and open the workspace in your browser. The API launcher uses this project's `.venv` Python.

Configure a long random bearer token mapped to a stable user identity in the API process environment. Do not commit it:

```powershell
$env:SALESASSIST_TOKENS='{"replace-with-a-long-random-token":"maya@example.test"}'
python -m uvicorn backend.app:app --reload --host 127.0.0.1 --port 8000
```

The first PDF upload downloads the configured local embedding model if it is not already cached; the first query also loads the local cross-encoder reranker. Set `SALESASSIST_EMBED_MODEL`, `SALESASSIST_EMBEDDING_VERSION`, `SALESASSIST_EMBED_DEVICE`, and `SALESASSIST_RERANK_MODEL` to configure these components. Reuploading a PDF after changing the embedding version rebuilds its index. Set `SALESASSIST_ENABLE_RERANKER=0` to skip the reranker. The pilot uses SQLite; set `SALESASSIST_DB` and `SALESASSIST_MAX_PDF_BYTES` to configure storage and upload size.

For a live call, open the meeting link in another browser tab, return to SalesAssist, and choose **Share meeting audio**. In the browser picker select the Meet tab and enable **Share tab audio**. The browser streams PCM to the local API, where `faster-whisper` transcribes it on CPU using the multilingual `tiny` model by default. The model is downloaded from Hugging Face on first use and cached locally. Meeting audio is not sent to Gemini or saved by SalesAssist. The app sends transcript text to its own `/api/answer` endpoint to produce source-grounded suggestions. Transcription currently does not identify speakers; use the transcript and cited sources as a prompt, not an automatic action. Configure `SALESASSIST_STT_MODEL` to select another faster-whisper model. The WebSocket requires the same workspace bearer token as the document API.

PDFs belong to the authenticated workspace library, not an individual call. Uploading stores extracted passages, embeddings, and document metadata in `backend/salesassist.sqlite3`; the original PDF bytes are not retained. Indexed material persists across calls and restarts until removed from the PDF library. Call transcripts exist only in the open browser session and are cleared when a new call starts or the page is left. The current question detector flags likely questions from wording and punctuation, then searches the PDF library. Because Meet audio is mixed and speaker diarization is not implemented, a flagged question may have come from the salesperson; the UI labels it as a possible question and lets the salesperson request a response from any transcript segment.

In another terminal:

```powershell
cd web
npm run dev
```

The Vite server proxies `/api` to localhost. Paste the server-issued token under **Settings**. The current local token map is for a pilot only; deployment requires HTTPS and a real identity provider. When `GEMINI_API_KEY` is set, retrieved PDF passages are sent to Google's Gemini API for answer synthesis. Leave it unset for fully local extractive answers.

## API

- `GET /api/health` reports retrieval version, embedding version, synthesis mode, and device.
- `GET /api/documents` lists documents and indexed passage counts for the authenticated user.
- `POST /api/documents` validates and extracts a PDF, embeds page-level passages, persists vectors, and adds sparse concept anchors within that user's library. Reuploading a legacy document upgrades it; reupload after an embedding-version change reindexes it.
- `DELETE /api/documents/{document_id}` removes that owner's indexed PDF and its passages and vectors. The UI asks for confirmation first.
- `POST /api/answer` returns an answer, abstention state, cited document/page/chunk IDs, potential conflict cues, retrieval diagnostics, and retrieval/generation timings.
- `WS /api/live-audio` accepts authenticated PCM audio from the browser tab-share flow and returns local faster-whisper transcript segments.

The React/TypeScript workspace separates the live meeting flow, synthetic demo, PDF library, and settings. Live response suggestions call the PDF RAG endpoint with transcript text; the demo suggestion is fixed synthetic content. Historical voice prototype scripts are preserved under `archive/legacy-voice-prototype/` and are not part of the maintained application.

## Code layout

- `backend/api.py` defines the HTTP routes and coordinates requests.
- `backend/auth.py` handles the pilot bearer-token dependency.
- `backend/config.py` owns environment-backed settings; `backend/database.py` owns SQLite setup.
- `backend/ingestion.py` validates PDFs, extracts passages, embeds them, and persists passage/anchor rows.
- `backend/text_processing.py` owns chunking and graph-anchor extraction.
- `backend/embeddings.py` owns local model loading and per-owner search-index caching.
- `backend/retrieval.py` owns query planning, hybrid search, graph expansion, and reranking.
- `backend/synthesis.py` owns conflict cues and answer synthesis.
- `backend/app.py` is the small ASGI entry point.
- `web/src/App.tsx` composes the workspace. `components/` contains the call room, calls panel, PDF library, and sidebar; `api/client.ts` owns HTTP calls; `data.ts` contains synthetic sample content.

## Evaluation before optimization claims

`benchmarks/replay.py` replays an approved JSONL corpus and reports environment, warm-up count, measured sample count, end-to-end p50/p95, per-stage p50/p95, expected-term recall, retrieval Recall@5, citation support, supported-answer rate, and corrective-pass counts. Default warm-up excludes model loading from the latency sample. Use `--warmup 0` to include first-request model loading. A dataset row supports an `id`, `question`, optional `expected_terms`, and optional `expected_sources` containing exact `filename` and 1-based `page`:

```powershell
python benchmarks/replay.py benchmarks/approved-cases.jsonl --token $env:SALESASSIST_BENCH_TOKEN
```

`benchmarks/sample.jsonl` only documents the format and is not a valid quality or latency baseline. Compare hybrid search against the old keyword/vector intersection on the same documents and questions; report sample count, model, device, synthesis mode, warm/cold conditions, retrieval quality, and citation support with any latency claim. The proposed under-3-second p95 target is not yet measured. Add approved replay cases for multi-hop retrieval, contradictory source versions, abstentions, and cross-user document isolation before calling this production-ready.
