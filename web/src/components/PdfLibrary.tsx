import { useEffect, useRef, useState } from 'react';
import { FileText, Search, ShieldCheck, Trash2, Upload } from 'lucide-react';
import { askLibrary, deleteDocument, listDocuments, uploadPdf } from '../api/client';
import type { AnswerResult, LibraryDocument } from '../types';

export function PdfLibrary({ token }: { token: string }) {
  const [file, setFile] = useState<File | null>(null);
  const [documents, setDocuments] = useState<LibraryDocument[]>([]);
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState<AnswerResult | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!token) { setDocuments([]); return; }
    listDocuments(token).then(setDocuments).catch((error: Error) => setMessage(error.message));
  }, [token]);

  async function handleUpload() {
    if (!file || !token) { setMessage('Add your workspace token in Settings first.'); return; }
    setBusy(true); setMessage('');
    try {
      const result = await uploadPdf(token, file);
      setMessage(`${result.filename} · ${result.pages} pages · ${result.chunks} passages indexed`);
      setFile(null);
      if (fileInput.current) fileInput.current.value = '';
      setDocuments(await listDocuments(token));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'PDF upload failed.');
    } finally { setBusy(false); }
  }

  async function handleDelete(document: LibraryDocument) {
    const confirmed = window.confirm(
      `Remove “${document.filename}” from your workspace library? It will no longer be used for future suggestions. This does not change transcripts from any call.`,
    );
    if (!confirmed) return;
    setBusy(true); setMessage('');
    try {
      await deleteDocument(token, document.id);
      setDocuments(current => current.filter(item => item.id !== document.id));
      setMessage(`${document.filename} removed from your library.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not remove the PDF.');
    } finally { setBusy(false); }
  }

  async function handleQuestion() {
    if (!token) { setMessage('Add your workspace token in Settings first.'); return; }
    setBusy(true); setAnswer(null); setMessage('');
    try { setAnswer(await askLibrary(token, question)); }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Search failed.'); }
    finally { setBusy(false); }
  }

  return <section className="panel library" id="library">
    <div className="panelhead"><div><div className="eyebrow">GROUNDED ANSWERS</div><h2>PDF library</h2></div><span className="private"><ShieldCheck size={13}/>PRIVATE</span></div>
    <p className="helper">Upload approved material. Indexed PDFs stay in this workspace across calls and restarts until you remove them.</p>
    {!token && <p className="setup-needed">Add your workspace token in Settings to upload PDFs and search your library.</p>}
    <label className="dropzone"><Upload size={20}/><b>{file?.name || 'Choose a PDF to upload'}</b><small>PDF · Up to 20 MB · Indexed to your account</small><input ref={fileInput} type="file" accept="application/pdf,.pdf" onChange={event => setFile(event.target.files?.[0] || null)}/></label>
    <button className="button uploadbutton" disabled={!token || !file || busy} onClick={handleUpload}>{busy ? 'Working…' : 'Upload and index'}</button>
    <p className="status" role="status">{message}</p>
    {documents.map(document => <div className="docrow" key={document.id}><FileText size={16}/><b>{document.filename}</b><span>{document.pages} pages · {document.chunks} passages</span><button className="remove-doc" aria-label={`Remove ${document.filename}`} title="Remove PDF" disabled={busy} onClick={() => void handleDelete(document)}><Trash2 size={14}/></button></div>)}
    <div className="askbox"><label htmlFor="question">Ask your library</label><textarea id="question" value={question} onChange={event => setQuestion(event.target.value)} placeholder="What are the pilot success criteria?"/><button className="button primary" disabled={!token || !question.trim() || busy} onClick={handleQuestion}><Search size={15}/>Find cited answer</button>
      {answer && <div className="answer"><b>{answer.abstained ? 'Not enough source support' : 'Answer from your documents'}</b><p>{answer.answer}</p>
        {answer.retrieval && <small className="retrieval-meta">{answer.retrieval.intent} · {answer.retrieval.reranker || 'hybrid search'} · {answer.timings_ms.retrieval} ms retrieval</small>}
        {answer.conflicts.length > 0 && <div className="conflicts"><b>Potential source disagreement</b>{answer.conflicts.map((cue, index) => <p key={index}>{cue.source_a.filename} · p.{cue.source_a.page}: {cue.claim_a}<br/>{cue.source_b.filename} · p.{cue.source_b.page}: {cue.claim_b}</p>)}</div>}
        {answer.citations.map(citation => <small className="citation" key={citation.chunk_id}><FileText size={13}/>{citation.filename} · Page {citation.page}</small>)}
      </div>}
    </div>
  </section>;
}
