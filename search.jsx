import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {dateAt,inventory,matches} from './inventory.js';

const airports={ICN:'Seoul Incheon',NRT:'Tokyo Narita',GMP:'Seoul Gimpo',CJU:'Jeju'};
const zone=code=>code==='NRT'?'JST':'KST';
const money=n=>'KRW '+n.toLocaleString('en-US');
function Airport({label,value,onChange,all=false}){
  return <label>{label}<select value={value} onChange={e=>onChange(e.target.value)}>
    {all&&<option value="ALL">All Regions</option>}
    {Object.entries(airports).map(([code,name])=><option key={code} value={code}>{name} ({code})</option>)}
  </select></label>;
}
function Results({title,rows,date}){
  return <section><h3>{title} · {date}</h3>{rows.length===0?<p>No flights match these criteria.</p>:
    rows.map(f=><article className="flight" key={f.number}><div><strong>{f.from} → {f.to}</strong><p>{f.start} {zone(f.from)} – {f.end} {zone(f.to)} · 150 min</p>
    <small>{f.number} · Boeing 737-800 · Economy</small></div><div><strong>{money(f.fare)}</strong><p>per passenger</p><small>{f.seats} seats available</small></div></article>)}</section>;
}
function Search(){
  const [clock]=useState(()=>Date.now()),[trip,setTrip]=useState('round'),[from,setFrom]=useState('ICN'),[to,setTo]=useState('NRT'),
    [out,setOut]=useState(dateAt(7,clock)),[back,setBack]=useState(dateAt(10,clock)),[count,setCount]=useState('2'),[result,show]=useState(null),[error,warn]=useState('');
  function submit(e){
    e.preventDefault();
    if(from===to){warn('Choose a destination different from your departure airport.');return;}
    const rows=inventory(clock), outbound=matches(rows,from,to,out,+count);
    show({outbound,out,back,returns:trip==='round'?[...new Set(to==='ALL'?outbound.map(f=>f.to):[to])].map(code=>({code,rows:matches(rows,code,from,back,+count)})):[]});
  }
  return <div className="wrap"><header className="mast"><b className="logo">ReSky</b><span>Flight reservations</span><small className="edition">Team 7 / Demo</small></header>
    <main><div className="title"><h1>Find flights</h1><p>Explore one-way and round-trip economy fares.</p></div>
    <div className="layout"><div className="frame searchpanel"><form onSubmit={submit} onChange={()=>{show(null);warn('')}}>
    <fieldset><legend>Trip type</legend>{[['round','Round trip'],['one','One way']].map(([v,label])=><label key={v}><input type="radio" name="trip" checked={trip===v} onChange={()=>setTrip(v)}/> {label}</label>)}</fieldset>
    <div className="fields"><Airport label="From" value={from} onChange={setFrom}/><Airport label="To" value={to} onChange={setTo} all/>
    <label>Departure date<input required type="date" min={dateAt(0)} value={out} onChange={e=>setOut(e.target.value)}/></label>
    {trip==='round'&&<label>Return date<input required type="date" min={out||dateAt(0)} value={back} onChange={e=>setBack(e.target.value)}/></label>}
    <label>Passengers<input required type="number" min="1" max="9" step="1" value={count} onChange={e=>setCount(e.target.value)}/></label></div>
    {error&&<p role="alert">{error}</p>}<button className="action">Search flights</button></form>
    <div aria-live="polite">{result&&<><h2>Flight results</h2><Results title="Outbound" rows={result.outbound} date={result.out}/>
    {result.returns.map(r=><Results key={r.code} title={'Return from '+r.code} rows={r.rows} date={result.back}/>)}</>}</div></div>
    <aside><small>DEMO SCHEDULE</small><h2>Seoul ⇄ Tokyo</h2><p>Try Incheon to Narita on {dateAt(7,clock)}, returning {dateAt(10,clock)}.</p><small>Fictional flights and fares. No reservations or payments are made.</small></aside></div></main></div>;
}
createRoot(document.getElementById('root')).render(<Search/>);
