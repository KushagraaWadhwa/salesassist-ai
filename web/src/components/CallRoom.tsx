import { FileText, Search } from 'lucide-react';
import { sampleTurns } from '../data';

type Props = { playing: boolean; visibleTurns: number; onToggleReplay: () => void };

export function CallRoom({ playing, visibleTurns, onToggleReplay }: Props) {
  return (
    <section className="panel callpanel" id="callroom">
      <div className="panelhead"><div><div className="eyebrow">LIVE WORKSPACE</div><h2>Call room</h2></div><span className="live"><i/>SAMPLE REPLAY</span></div>
      <div className="callidentity"><span className="company">A</span><div><b>Atlas Health · Pilot discussion</b><small>With Jordan Lee · Today, 10:30 AM</small></div><button className="iconbtn" aria-label="Search"><Search size={17}/></button></div>
      <div className="replay">
        <div className="replaytop"><span><i className={playing ? 'dot recording' : 'dot'}/>{playing ? 'Playing sample call' : 'Ready when you are'}</span><span>00:{String(visibleTurns * 8).padStart(2, '0')} <i>/</i> 12:48</span></div>
        <div className={`wave ${playing ? 'animated' : ''}`} aria-hidden="true">{Array.from({ length: 66 }, (_, index) => <i key={index} style={{ height: `${8 + Math.abs(Math.sin(index * 1.9) * Math.cos(index / 5)) * 29}px` }}/>)}</div>
        <div className="replaycontrols"><span>Sample call · Synthetic audio</span><button className="playbutton" onClick={onToggleReplay}>{playing ? 'Ⅱ Pause replay' : '▶ Play sample call'}</button></div>
      </div>
      <div className="transcripthead"><h3>Live transcript</h3><label>Translation <select defaultValue="Spanish"><option>Spanish</option><option>Hindi</option><option>Off</option></select></label></div>
      <div className="transcript">{visibleTurns === 0 ? <p className="empty">Play the sample replay to view the conversation.</p> : sampleTurns.slice(0, visibleTurns).map((turn, index) => (
        <div className="turn" key={turn.speaker + index}><span className={index === 1 ? 'speaker customer' : 'speaker'}>{index === 1 ? 'JL' : 'MC'}</span><div><small>{turn.speaker}<time>10:3{index * 2} AM</time></small><p>{turn.text}</p>{turn.translation && <p className="translation">{turn.translation}</p>}</div></div>
      ))}</div>
      {visibleTurns >= 2 && <div className="suggestion"><div className="suggesthead"><span>✦ Suggested response</span><span className="confidence">SAMPLE SOURCE</span></div><p>Start with one team, then review the agreed success criteria before expanding.</p><small><FileText size={13}/>Pilot guide.pdf · Demo · Page 2</small></div>}
    </section>
  );
}
