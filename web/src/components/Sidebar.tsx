import { BookOpen, CalendarDays, ChevronRight, Headphones, LayoutDashboard, Settings2, ShieldCheck, Users } from 'lucide-react';

const navItems = [
  { label: 'Overview', target: 'top', Icon: LayoutDashboard },
  { label: 'Call room', target: 'callroom', Icon: Headphones },
  { label: 'Calls', target: 'calllist', Icon: CalendarDays },
  { label: 'PDF library', target: 'library', Icon: BookOpen },
];

type Props = { active: string; onNavigate: (label: string, target: string) => void };

export function Sidebar({ active, onNavigate }: Props) {
  return (
    <aside className="sidebar">
      <div className="brand"><span className="brandicon">≋</span>salesassist<span className="brandai"> AI</span></div>
      <div className="workspace"><span className="avatar">MC</span><span><b>Maya Chen</b><small>Sales workspace</small></span><ChevronRight size={15}/></div>
      <small className="navlabel">WORKSPACE</small>
      <nav>{navItems.map(({ label, target, Icon }) => (
        <button className={active === label ? 'active' : ''} onClick={() => onNavigate(label, target)} key={label}>
          <Icon size={17}/>{label}
        </button>
      ))}</nav>
      <small className="navlabel">YOUR TEAM</small>
      <button className="navitem"><Users size={17}/>Team library</button>
      <button className="navitem"><Settings2 size={17}/>Settings</button>
      <div className="sidebarbottom"><ShieldCheck size={16}/><span>Private by design<small>Your documents stay yours.</small></span></div>
    </aside>
  );
}
