import { ChevronRight } from 'lucide-react';
import { sampleCalls } from '../data';

export function CallsPanel() {
  return (
    <section className="panel" id="calllist">
      <div className="panelhead"><div><div className="eyebrow">ON YOUR CALENDAR</div><h2>Calls</h2></div><button className="textbutton">View all <ChevronRight size={15}/></button></div>
      <div className="callitems">{sampleCalls.map((call, index) => (
        <div className="callitem" key={call.company}>
          <div className="calltime">{call.time}<small>{index < 2 ? 'Today' : ''}</small></div>
          <div><b>{call.company}</b><small>{call.detail}</small></div><ChevronRight size={16}/>
        </div>
      ))}</div>
    </section>
  );
}
