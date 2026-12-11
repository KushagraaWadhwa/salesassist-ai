import { useEffect, useState } from 'react';
import { FileText, Search, ShieldCheck, Upload } from 'lucide-react';
import { askLibrary, listDocuments, uploadPdf } from '../api/client';
import type { AnswerResult, LibraryDocument } from '../types';

export function PdfLibrary() {
  const [token, setToken] = useState(localStorage.getItem('salesassist_token') || '');
  const [tokenDraft, setTokenDraft] = useState(token);
  const [file, setFile] = useState<File | null>(null);
  const [documents, setDocuments] = useState<LibraryDocument[]>([]);
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState<AnswerResult | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!token) { setDocuments([]); return; }
    listDocuments(token).then(setDocuments).catch((error: Error) => setMessage(error.message));
  }, [token]);

  function saveToken() {
    const next = tokenDraft.trim();
    localStorage.setItem('salesassist_token', next);
    setToken(next);
    setMessage('Workspace token saved in this browser.');
  }

  async function handleUpload() {
    if (!file || !token) { setMessage('Save a workspace access token first.'); return; }
    setBusy(true); setMessage('');
    try {
      const result = await uploadPdf(token, file);
      setMessage(`${result.filename} · ${result.pages} pages · ${result.chunks} passages indexed`);
      setFile(null);
      setDocuments(await listDocuments(token));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'PDF upload failed.');
    } finally { setBusy(false); }
  }

  async function handleQuestion() {
    if (!token) { setMessage('Save a workspace access token first.'); return; }
    setBusy(true); setAnswer(null); setMessage('');
    try { setAnswer(await askLibrary(token, question)); }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Search failed.'); }
    finally { setBusy(false); }
  }

  return (
    <section className="panel library" id="library">
      <div className="panelhead"><div><div className="eyebrow">GROUNDED ANSWERS</div><h2>PDF library</h2></div><span className="private"><ShieldCheck size={13}/>PRIVATE</span></div>
      <p className="helper">Upload approved material. Answers cite the source page.</p>
      <div className="tokenbox"><label htmlFor="workspace-token">Workspace access token</label><div><input id="workspace-token" type="password" autoComplete="off" value={tokenDraft} onChange={event => setTokenDraft(event.target.value)} placeholder="Paste server-issued token"/><button className="button" disabled={!tokenDraft.trim()} onClick={saveToken}>Save</button></div></div>
      <label className="dropzone"><Upload size={20}/><b>{file?.name || 'Choose a PDF to upload'}</b><small>PDF · Indexed to your account</small><input type="file" accept="application/pdf,.pdf" onChange={event => setFile(event.target.files?.[0] || null)}/></label>
      <button className="button uploadbutton" disabled={!file || busy} onClick={handleUpload}>{busy ? 'Working…' : 'Upload and index'}</button>
      <p className="status" role="status">{message}</p>
      {documents.map(document => <div className="docrow" key={document.id}><FileText size={16}/>{document.filename}<span>{document.pages} pages · {document.chunks} passages</span></div>)}
      <div className="askbox"><label htmlFor="question">Ask your library</label><textarea id="question" value={question} onChange={event => setQuestion(event.target.value)} placeholder="What are the pilot success criteria?"/><button className="button primary" disabled={!question.trim() || busy} onClick={handleQuestion}><Search size={15}/>Find cited answer</button>
        {answer && <div className="answer"><b>{answer.abstained ? 'Not enough source support' : 'Answer from your documents'}</b><p>{answer.answer}</p>
          {answer.retrieval && <small className="retrieval-meta">{answer.retrieval.intent} · {answer.retrieval.reranker || 'hybrid search'} · {answer.timings_ms.retrieval} ms retrieval</small>}
          {answer.conflicts.length > 0 && <div className="conflicts"><b>Potential source disagreement</b>{answer.conflicts.map((cue, index) => <p key={index}>{cue.source_a.filename} · p.{cue.source_a.page}: {cue.claim_a}<br/>{cue.source_b.filename} · p.{cue.source_b.page}: {cue.claim_b}</p>)}</div>}
          {answer.citations.map(citation => <small className="citation" key={citation.chunk_id}><FileText size={13}/>{citation.filename} · Page {citation.page}</small>)}
        </div>}
      </div>
    </section>
  );
}
