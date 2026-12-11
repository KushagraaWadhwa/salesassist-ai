import { useEffect, useRef, useState } from 'react';
import { Check, ExternalLink, FileText, Headphones, Library, Mic, MicOff, ShieldCheck, Sparkles, Square } from 'lucide-react';
import { askLibrary, listDocuments } from '../api/client';
import type { AnswerResult, LibraryDocument } from '../types';

type Props = { token: string; onOpenLibrary: () => void };
type TranscriptItem = { text: string; questionCandidate: boolean };

export function CallRoom({ token, onOpenLibrary }: Props) {
  const [meetingUrl, setMeetingUrl] = useState('');
  const [status, setStatus] = useState('idle');
  const [message, setMessage] = useState('');
  const [transcript, setTranscript] = useState<TranscriptItem[]>([]);
  const [documents, setDocuments] = useState<LibraryDocument[]>([]);
  const [suggestion, setSuggestion] = useState<AnswerResult | null>(null);
  const [suggestionFor, setSuggestionFor] = useState('');
  const [thinking, setThinking] = useState(false);
  const [shareLink, setShareLink] = useState(false);
  const socketRef = useRef<WebSocket | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const contextRef = useRef<AudioContext | null>(null);
  const nodeRef = useRef<AudioWorkletNode | null>(null);
  const sourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const gainRef = useRef<GainNode | null>(null);
  const workletUrlRef = useRef('');
  const transcriptRef = useRef<TranscriptItem[]>([]);
  const requestRef = useRef(0);

  useEffect(() => {
    if (!token) { setDocuments([]); return; }
    listDocuments(token).then(setDocuments).catch((error: Error) => setMessage(`Could not load the workspace library: ${error.message}`));
  }, [token]);
  useEffect(() => () => stopAudio(), []);

  function stopAudio() {
    nodeRef.current?.disconnect(); sourceRef.current?.disconnect(); gainRef.current?.disconnect();
    streamRef.current?.getTracks().forEach(track => { track.onended = null; track.stop(); });
    if (contextRef.current && contextRef.current.state !== 'closed') void contextRef.current.close();
    if (workletUrlRef.current) URL.revokeObjectURL(workletUrlRef.current);
    socketRef.current?.close();
    nodeRef.current = null; sourceRef.current = null; gainRef.current = null; streamRef.current = null; contextRef.current = null; socketRef.current = null; workletUrlRef.current = '';
  }

  async function requestSuggestion(text: string) {
    if (!token) { setMessage('Add the workspace access token in Settings to get a cited response.'); return; }
    if (!documents.length) { setSuggestion(null); setSuggestionFor(text); setMessage('Upload an approved PDF in PDF library first. The workspace library stays available across calls.'); return; }
    const question = text.trim().slice(-700);
    const id = ++requestRef.current;
    setSuggestion(null); setSuggestionFor(question); setThinking(true); setMessage('');
    try {
      const result = await askLibrary(token, `A possible customer question from a live sales call is: "${question}". Draft one concise response the salesperson can say aloud. Use only the approved PDF sources. If they do not answer this question, say so clearly.`);
      if (id === requestRef.current) setSuggestion(result);
    } catch (error) {
      if (id === requestRef.current) setMessage(error instanceof Error ? error.message : 'Could not retrieve a grounded suggestion.');
    } finally { if (id === requestRef.current) setThinking(false); }
  }

  async function startSharing() {
    if (!token) { setMessage('Add your workspace access token in Settings first.'); return; }
    if (!navigator.mediaDevices?.getDisplayMedia) { setMessage('Tab audio sharing is unavailable in this browser. Use the latest Chrome or Edge.'); return; }
    let stream: MediaStream | null = null;
    try {
      stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true, preferCurrentTab: true } as DisplayMediaStreamOptions);
      if (!stream.getAudioTracks().length) { stream.getTracks().forEach(track => track.stop()); setMessage('No tab audio was shared. Select your Google Meet tab and enable “Share tab audio” in the browser picker.'); return; }
      transcriptRef.current = []; setTranscript([]); setSuggestion(null); setSuggestionFor(''); setMessage(''); requestRef.current++;
      streamRef.current = stream;
      stream.getVideoTracks().forEach(track => { track.enabled = false; track.onended = () => { stopAudio(); setStatus('idle'); setMessage('Meeting tab sharing stopped. This call transcript remains until you leave or start another call.'); }; });
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const socket = new WebSocket(`${protocol}//${window.location.host}/api/live-audio`);
      socket.binaryType = 'arraybuffer'; socketRef.current = socket;
      setStatus('connecting'); setMessage('Connecting to local speech recognition…'); setShareLink(false);
      socket.onopen = () => socket.send(JSON.stringify({ token }));
      socket.onerror = () => setMessage('Could not connect to the local transcription service. Check that the API is running.');
      socket.onclose = () => { stopAudio(); setStatus('idle'); setMessage(current => current === 'Listening to the shared meeting tab. Audio stays on this computer.' ? 'The transcription connection ended. Share the meeting tab again to continue.' : current); };
      socket.onmessage = async event => {
        const data = JSON.parse(event.data) as { type: string; message?: string; text?: string; question_candidate?: boolean };
        if (data.type === 'status') setMessage(data.message || 'Preparing local transcription…');
        if (data.type === 'error') { setMessage(data.message || 'Transcription stopped.'); stopAudio(); setStatus('idle'); }
        if (data.type === 'ready') {
          setStatus('live'); setMessage('Listening to the shared meeting tab. Audio stays on this computer.');
          try {
            const audioContext = new AudioContext({ sampleRate: 16000 }); contextRef.current = audioContext;
            const worklet = `class PcmCapture extends AudioWorkletProcessor { constructor(){ super(); this.samples=[]; this.position=0; } process(inputs){ const channels=inputs[0]; if(!channels || !channels.length || !channels[0].length) return true; const n=channels[0].length, step=sampleRate/16000; while(this.position<n){ const i=Math.floor(this.position); let v=0; for(let c=0;c<channels.length;c++) v+=channels[c][i]||0; v/=channels.length; const x=Math.max(-1,Math.min(1,v)); this.samples.push(x<0?x*32768:x*32767); this.position+=step; } this.position-=n; while(this.samples.length>=1600){ const chunk=this.samples.splice(0,1600); const pcm=new Int16Array(chunk); this.port.postMessage(pcm.buffer,[pcm.buffer]); } return true; } } registerProcessor('salesassist-pcm',PcmCapture);`;
            const blobUrl = URL.createObjectURL(new Blob([worklet], { type: 'text/javascript' })); workletUrlRef.current = blobUrl;
            await audioContext.audioWorklet.addModule(blobUrl);
            const source = audioContext.createMediaStreamSource(stream!); sourceRef.current = source;
            const node = new AudioWorkletNode(audioContext, 'salesassist-pcm', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1] }); nodeRef.current = node;
            const gain = audioContext.createGain(); gain.gain.value = 0; gainRef.current = gain;
            node.port.onmessage = messageEvent => { if (socket.readyState === WebSocket.OPEN) socket.send(messageEvent.data); };
            source.connect(node); node.connect(gain); gain.connect(audioContext.destination);
            await audioContext.resume();
          } catch { setMessage('Audio capture could not start. Try sharing the Meet tab again in Chrome or Edge.'); stopAudio(); setStatus('idle'); }
        }
        if (data.type === 'transcript' && data.text?.trim()) {
          const item = { text: data.text.trim(), questionCandidate: Boolean(data.question_candidate) };
          const items = [...transcriptRef.current, item]; transcriptRef.current = items; setTranscript(items);
          if (item.questionCandidate) void requestSuggestion(item.text);
        }
      };
    } catch (error) {
      stream?.getTracks().forEach(track => track.stop());
      setStatus('idle');
      setMessage(error instanceof Error ? `Audio sharing was cancelled or unavailable: ${error.message}` : 'Audio sharing was cancelled or unavailable.');
    }
  }

  function endCall() {
    requestRef.current++; stopAudio(); setStatus('idle'); setMessage('Audio sharing stopped. Transcript remains in this browser until you leave or start another call.');
  }

  const validMeetUrl = /^https:\/\/(meet\.google\.com|[\w.-]+\.zoom\.us)\//i.test(meetingUrl.trim());

  return <div className="live-page">
    <div className="page-title"><div><div className="eyebrow">LIVE SALES COPILOT</div><h1>Live call</h1><p>Keep your meeting and source grounded guidance together.</p></div><span className={`session-state ${status === 'live' ? 'is-live' : ''}`}><i/>{status === 'live' ? 'LISTENING' : status === 'connecting' ? 'CONNECTING' : 'NOT CONNECTED'}</span></div>
    <div className="live-grid">
      <section className="panel join-panel">
        <div className="section-title"><span className="section-number">01</span><div><h2>Join your meeting</h2><p>Paste a Google Meet or Zoom link to open it in a separate tab.</p></div></div>
        <label htmlFor="meeting-url">Meeting link</label><div className="meeting-entry"><input id="meeting-url" value={meetingUrl} onChange={event => { setMeetingUrl(event.target.value); setShareLink(false); }} placeholder="https://meet.google.com/…"/><button className="button" disabled={!validMeetUrl} onClick={() => { window.open(meetingUrl.trim(), '_blank', 'noopener,noreferrer'); setShareLink(true); }}><ExternalLink size={15}/>Open meeting</button></div>
        {shareLink && <p className="inline-hint"><Check size={14}/>Meeting opened. Return here and share its tab audio when ready.</p>}
        <div className="audio-consent"><ShieldCheck size={17}/><div><b>Audio sharing is opt in</b><p>Choose the meeting tab in the browser picker and turn on <b>Share tab audio</b>. SalesAssist transcribes it locally; no call audio is uploaded.</p></div></div>
        <div className="audio-actions">{status === 'idle' ? <button className="button primary large" onClick={startSharing}><Mic size={16}/>Share meeting audio</button> : <button className="button stop-button" onClick={endCall}><Square size={14} fill="currentColor"/>Stop listening</button>}<span><MicOff size={14}/>You can stop sharing at any time</span></div>
        <div className={`call-status ${status === 'live' ? 'call-status-live' : ''}`} role="status">{message || 'Waiting for you to share a meeting tab.'}</div>
      </section>

      <section className="panel response-panel">
        <div className="response-heading"><div><div className="eyebrow">SOURCE GROUNDED</div><h2>Suggested response</h2></div><span className="response-spark"><Sparkles size={16}/></span></div>
        {!token ? <div className="response-empty"><ShieldCheck size={20}/><p>Add the workspace token in Settings to retrieve answers from your approved PDFs.</p></div> : !documents.length ? <div className="response-empty"><Library size={20}/><p>No PDFs are indexed yet. Add approved material in your library to enable cited call suggestions.</p><button className="textbutton" onClick={onOpenLibrary}>Open PDF library →</button></div> : suggestion ? <div className="suggestion-live"><small className="question-context">Possible question · “{suggestionFor}”</small><p>{suggestion.answer}</p>{suggestion.abstained && <div className="abstain-note">The library doesn’t support a confident response. Ask a follow-up or answer from approved material.</div>}{suggestion.citations.map(citation => <small className="citation" key={citation.chunk_id}><FileText size={13}/>{citation.filename} · Page {citation.page}</small>)}{suggestion.conflicts.length > 0 && <div className="conflict-note">Source documents may disagree. Review the citations before responding.</div>}</div> : <div className="response-empty"><Headphones size={20}/><p>{thinking ? 'Searching your sources for a grounded response…' : 'A suggestion appears when a possible question is heard. You can also ask for a response from any transcript segment.'}</p></div>}
        {thinking && <div className="thinking-indicator"><i/>Searching your library</div>}
        <div className="response-foot"><ShieldCheck size={13}/>{documents.length} indexed {documents.length === 1 ? 'PDF' : 'PDFs'} · Shared across calls</div>
      </section>
    </div>
    <section className="panel library-context"><div><Library size={16}/><span><b>Workspace library</b><small>{documents.length ? `${documents.length} indexed PDF${documents.length === 1 ? '' : 's'} available to this call` : 'No PDFs uploaded yet'}</small></span></div><button className="textbutton" onClick={onOpenLibrary}>Manage PDFs →</button></section>
    <section className="panel transcript-panel"><div className="transcript-title"><div><div className="eyebrow">MEETING AUDIO</div><h2>Transcript</h2></div><span>{transcript.length} {transcript.length === 1 ? 'segment' : 'segments'}</span></div>
      {transcript.length ? <div className="transcript-lines">{transcript.map((item, index) => <div className="transcript-line" key={`${index}-${item.text}`}><span className="transcript-dot"/><div className="transcript-line-content">{item.questionCandidate && <small className="question-flag">Possible question · speaker not identified</small>}<p>{item.text}</p><button className="textbutton" disabled={!documents.length || thinking} onClick={() => void requestSuggestion(item.text)}>Suggest response</button></div></div>)}</div> : <div className="transcript-placeholder"><span className="wave-symbol">〰</span><div><b>Your call transcript will appear here</b><p>Audio is processed locally after you choose a meeting tab.</p></div></div>}
      <div className="transcript-privacy"><ShieldCheck size={14}/>Local speech recognition · Transcript is temporary and not saved as a call record</div>
    </section>
    <div className="live-footnote">Question cues are detected from words and punctuation. The shared meeting audio mixes speakers, so SalesAssist cannot verify who asked; confirm the flagged speaker. Transcripts clear when you start a new call.</div>
  </div>;
}
