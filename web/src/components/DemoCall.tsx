import { useEffect, useState } from 'react';
import { FileText, Pause, Play, Sparkles } from 'lucide-react';
import { sampleTurns } from '../data';

export function DemoCall() {
  const [playing, setPlaying] = useState(false);
  const [visible, setVisible] = useState(0);

  useEffect(() => {
    if (!playing) return;
    const timer = window.setTimeout(() => setVisible(count => Math.min(count + 1, sampleTurns.length)), 1600);
    return () => window.clearTimeout(timer);
  }, [playing, visible]);
  useEffect(() => { if (visible >= sampleTurns.length) setPlaying(false); }, [visible]);

  return <div className="demo-page">
    <div className="page-title"><div><div className="eyebrow">SYNTHETIC EXAMPLE</div><h1>Sample call</h1><p>Explore how a live conversation and grounded suggestion can look.</p></div><span className="demo-banner"><Sparkles size={14}/>DEMO · NOT A REAL CALL</span></div>
    <div className="demo-layout">
      <section className="panel demo-conversation"><div className="demo-client"><span className="company-mark">A</span><div><b>Atlas Health · Pilot discussion</b><small>With Jordan Lee · Example conversation</small></div><span className="demo-label">SAMPLE</span></div>
        <div className="demo-player"><div><span className="demo-audio-dot"/>{playing ? 'Playing example' : 'Sample audio replay'}</div><div className="demo-wave" aria-hidden="true">{Array.from({length:46},(_,i)=><i key={i} style={{height:`${8+Math.abs(Math.sin(i*1.7)*Math.cos(i/5))*27}px`}}/>)}</div><div className="demo-player-bottom"><span>Audio is synthetic</span><button className="button" onClick={()=>{ if(visible>=sampleTurns.length) setVisible(0); setPlaying(value=>!value); }}>{playing ? <><Pause size={14}/>Pause</> : <><Play size={14}/>Play sample call</>}</button></div></div>
        <div className="demo-transcript"><div className="transcript-title"><div><div className="eyebrow">EXAMPLE TRANSCRIPT</div><h2>Conversation</h2></div><span>{visible} / {sampleTurns.length}</span></div>{visible === 0 ? <div className="transcript-placeholder"><div><b>Play the sample to reveal the conversation</b><p>This replay does not use your microphone or meeting audio.</p></div></div> : sampleTurns.slice(0,visible).map((turn,index)=><div className="demo-turn" key={`${turn.speaker}-${index}`}><span className={`demo-speaker ${index===1?'customer':''}`}>{index===1?'JL':'MC'}</span><div><small>{turn.speaker}</small><p>{turn.text}</p>{turn.translation&&<p className="translation">{turn.translation}</p>}</div></div>)}</div>
      </section>
      <aside className="panel demo-suggestion"><div className="eyebrow">EXAMPLE OUTPUT</div><h2>Suggested response</h2>{visible < 2 ? <div className="demo-waiting"><Sparkles size={18}/><b>Waiting for the customer’s question</b><p>The example response appears after Jordan asks about starting with one team.</p></div> : <><div className="demo-question"><small>JORDAN · CUSTOMER QUESTION</small><p>“Can we start with one team before expanding?”</p></div><div className="demo-response"><p>“We can start with one team, agree on success criteria, and review the results together before deciding whether to expand.”</p><small><FileText size={13}/>Pilot guide.pdf · Demo source · Page 2</small></div></>}<div className="demo-disclaimer">This is fixed sample content for preview only. Live suggestions are retrieved from your own PDF library when a possible question is detected.</div></aside>
    </div>
  </div>;
}
