import { useState } from 'react';
import { ArrowUpRight, BookOpen, Headphones, LayoutDashboard, Settings2, ShieldCheck, Sparkles } from 'lucide-react';
import { CallRoom } from './components/CallRoom';
import { DemoCall } from './components/DemoCall';
import { PdfLibrary } from './components/PdfLibrary';
import { Sidebar } from './components/Sidebar';

type Page = 'Overview' | 'Live call' | 'Demo' | 'PDF library' | 'Settings';

export default function App() {
  const [active, setActive] = useState<Page>('Overview');
  const [token, setToken] = useState(localStorage.getItem('salesassist_token') || '');
  const [tokenDraft, setTokenDraft] = useState(token);

  return (
    <div className="app-shell">
      <Sidebar active={active} onNavigate={page => setActive(page as Page)} />
      <main className="main-area">
        <header className="topbar">
          <div><span className="crumb-root">Sales workspace</span><span className="crumb-divider">/</span><b>{active}</b></div>
          <div className="account-pill"><span className="avatar">SA</span><span>Sales team</span></div>
        </header>
        <div className="page-content">
          {active === 'Overview' && <>
            <section className="welcome">
              <div><div className="eyebrow">SALESASSIST WORKSPACE</div><h1>Be present in every conversation.</h1><p>Get a live transcript and source grounded suggestions while you talk.</p></div>
              <button className="button primary large" onClick={() => setActive('Live call')}><Headphones size={17}/>Start a live call</button>
            </section>
            <section className="overview-grid">
              <button className="overview-card live-card" onClick={() => setActive('Live call')}>
                <span className="card-icon"><Headphones size={19}/></span><span className="card-arrow"><ArrowUpRight size={17}/></span>
                <small>LIVE WORKSPACE</small><b>Bring a meeting into focus</b><p>Open Google Meet, share its tab audio, and keep cited response guidance beside the call.</p><strong>Set up a live call <span>→</span></strong>
              </button>
              <button className="overview-card" onClick={() => setActive('Demo')}>
                <span className="card-icon demo-icon"><Sparkles size={19}/></span><span className="card-arrow"><ArrowUpRight size={17}/></span>
                <small>SEPARATE DEMO</small><b>Explore a sample call</b><p>See how the transcript and suggested response appear. All names and content are synthetic.</p><strong>Open demo <span>→</span></strong>
              </button>
              <button className="overview-card" onClick={() => setActive('PDF library')}>
                <span className="card-icon docs-icon"><BookOpen size={19}/></span><span className="card-arrow"><ArrowUpRight size={17}/></span>
                <small>YOUR KNOWLEDGE</small><b>Prepare your source library</b><p>Add approved product and policy PDFs to ground answers with citations.</p><strong>Manage PDFs <span>→</span></strong>
              </button>
            </section>
            <section className="next-step panel">
              <div className="next-step-icon"><ShieldCheck size={18}/></div><div><b>Your call stays in control</b><p>Audio sharing starts only after you choose a meeting tab. Transcription runs locally on this computer.</p></div><button className="textbutton" onClick={() => setActive('Settings')}>Workspace setup <span>→</span></button>
            </section>
          </>}
          {active === 'Live call' && <CallRoom token={token} onOpenLibrary={() => setActive('PDF library')}/>}
          {active === 'Demo' && <DemoCall/>}
          {active === 'PDF library' && <PdfLibrary token={token}/>}
          {active === 'Settings' && <section className="settings-page panel">
            <div className="eyebrow">WORKSPACE ACCESS</div><h1>Settings</h1><p>Connect this browser to your private SalesAssist workspace.</p>
            <label htmlFor="workspace-token">Workspace access token</label><div className="settings-token"><input id="workspace-token" type="password" autoComplete="off" value={tokenDraft} onChange={event => setTokenDraft(event.target.value)} placeholder="Paste the token from your local .env file"/><button className="button primary" disabled={!tokenDraft.trim()} onClick={() => { const value = tokenDraft.trim(); localStorage.setItem('salesassist_token', value); setToken(value); setTokenDraft(value); }}>Save token</button></div>
            <div className="privacy-note"><ShieldCheck size={16}/><span><b>Audio remains local</b><small>Meeting audio is transcribed by the local Whisper model. Only transcript text is sent to your SalesAssist API to retrieve cited suggestions.</small></span></div>
          </section>}
        </div>
      </main>
    </div>
  );
}
