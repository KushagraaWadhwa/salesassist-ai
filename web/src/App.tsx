import { useEffect, useState } from 'react';
import { Activity, CalendarDays, ChevronRight, BookOpen, Mic2, ShieldCheck } from 'lucide-react';
import { CallRoom } from './components/CallRoom';
import { CallsPanel } from './components/CallsPanel';
import { PdfLibrary } from './components/PdfLibrary';
import { Sidebar } from './components/Sidebar';
import { sampleTurns } from './data';

export default function App() {
  const [active, setActive] = useState('Overview');
  const [playing, setPlaying] = useState(false);
  const [visibleTurns, setVisibleTurns] = useState(0);

  useEffect(() => {
    if (!playing) return;
    const timer = window.setTimeout(() => setVisibleTurns(count => Math.min(count + 1, sampleTurns.length)), 1300);
    return () => window.clearTimeout(timer);
  }, [playing, visibleTurns]);

  useEffect(() => {
    if (visibleTurns >= sampleTurns.length) setPlaying(false);
  }, [visibleTurns]);

  function navigate(label: string, target: string) {
    setActive(label);
    document.getElementById(target)?.scrollIntoView({ behavior: 'smooth' });
  }

  function toggleReplay() {
    if (playing) { setPlaying(false); return; }
    if (visibleTurns >= sampleTurns.length) setVisibleTurns(0);
    setPlaying(true);
  }

  return (
    <div className="app">
      <Sidebar active={active} onNavigate={navigate}/>
      <main id="top">
        <header className="topbar"><div className="crumb">Workspace <ChevronRight size={14}/><b>{active}</b></div><div className="topright"><span className="avatar">MC</span></div></header>
        <div className="content">
          <div className="heading"><div><div className="kicker">YOUR SALES DAY</div><h1>Good morning, Maya <span>✳</span></h1><p>Your calls, context, and next steps in one place.</p></div><button className="button primary" onClick={() => navigate('Call room', 'callroom')}><Mic2 size={16}/>Open call room</button></div>
          <section className="metrics" aria-label="Workspace summary">
            <div><span className="metricicon violet"><CalendarDays size={17}/></span><small>UPCOMING CALLS</small><b>2</b><em>On your calendar today</em></div>
            <div><span className="metricicon green"><Activity size={17}/></span><small>FOLLOW-UPS DUE</small><b>2</b><em>From recent conversations</em></div>
            <div><span className="metricicon amber"><BookOpen size={17}/></span><small>LIBRARY DOCUMENTS</small><b>Private</b><em>Search your approved material</em></div>
          </section>
          <div className="layout">
            <CallRoom playing={playing} visibleTurns={visibleTurns} onToggleReplay={toggleReplay}/>
            <div className="rightcol"><CallsPanel/><PdfLibrary/></div>
          </div>
          <footer><span>DEMO WORKSPACE · Sample call content is synthetic</span><span><ShieldCheck size={14}/>Documents scoped to your account</span></footer>
        </div>
      </main>
    </div>
  );
}
