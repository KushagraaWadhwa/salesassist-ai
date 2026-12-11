import { BookOpen, Headphones, LayoutDashboard, Settings2, Sparkles } from 'lucide-react';

const items = [
  { label: 'Overview', Icon: LayoutDashboard },
  { label: 'Live call', Icon: Headphones },
  { label: 'Demo', Icon: Sparkles },
  { label: 'PDF library', Icon: BookOpen },
  { label: 'Settings', Icon: Settings2 },
];

type Props = { active: string; onNavigate: (page: string) => void };

export function Sidebar({ active, onNavigate }: Props) {
  return <aside className="sidebar">
    <button className="brand" onClick={() => onNavigate('Overview')}><span className="brand-mark">s</span><span>salesassist<span className="brand-ai"> AI</span></span></button>
    <div className="sidebar-workspace"><span className="avatar">SA</span><span><b>Sales team</b><small>Sales workspace</small></span></div>
    <small className="nav-label">WORKSPACE</small>
    <nav>{items.map(({ label, Icon }) => <button key={label} className={active === label ? 'active' : ''} onClick={() => onNavigate(label)}><Icon size={17}/>{label}{label === 'Demo' && <span className="demo-tag">DEMO</span>}</button>)}</nav>
    <div className="sidebar-bottom"><div className="sidebar-status"><i/>Local workspace</div></div>
  </aside>;
}
