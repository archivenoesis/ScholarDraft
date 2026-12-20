import React, {useEffect, useRef, useState} from 'react';
import {ChevronDown, Monitor, Search} from 'lucide-react';
import {topics} from '../utils/faq';

function words(text:string){
  return text.toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
}

function emphasis(text:string){
  return text.split('*').map((part,i)=>i%2?<strong className="font-semibold text-slate-950" key={i}>{part}</strong>:part);
}

const entries=topics.flatMap(topic=>topic.questions.map(question=>({
  topic,question,
  title:words(question.title),
  content:words([topic.name,question.title,...question.steps,question.result,question.tip,question.keywords].join(' ')),
})));

export default function FaqContents(){
  const [topic,select]=useState(topics[0].name);
  const [query,search]=useState('');
  const input=useRef<HTMLInputElement>(null);
  const results=useRef<HTMLDivElement>(null);
  useEffect(()=>{input.current?.focus()},[]);
  useEffect(()=>{results.current?.scrollTo(0,0)},[topic,query]);
  const terms=words(query).split(' ').filter(term=>term&&!['how','do','i','a','an','the','to','my','in','of','and','can'].includes(term));
  const searching=!!terms.length;
  const matches=searching?entries.filter(e=>terms.every(term=>e.content.includes(term)))
    .sort((a,b)=>terms.reduce((rank,t)=>rank+Number(b.title.includes(t))-Number(a.title.includes(t)),0))
    :entries.filter(e=>e.topic.name===topic);
  function browse(name:string){
    select(name);
    search('');
  }
  return <>
    <div className="space-y-3 border-b border-slate-200 px-5 py-3 sm:px-7 sm:pb-5">
      <div className="relative">
        <Search size={17} className="absolute left-3 top-3 text-slate-500" aria-hidden/>
        <input ref={input} type="search" aria-label="Search FAQ" placeholder="Search all topics"
          className="w-full rounded-lg border border-slate-300 py-2.5 pl-10 pr-3 text-sm outline-none focus:border-blue-800 focus:ring-2 focus:ring-blue-100"
          value={query} onChange={e=>search(e.target.value)}/>
      </div>
      <select aria-label="FAQ topic" value={searching?'':topic} onChange={e=>browse(e.target.value)}
        className="w-full rounded-lg border border-slate-300 bg-white p-2 text-sm sm:hidden">
        {searching&&<option value="" disabled>Search results</option>}
        {topics.map(t=><option key={t.name}>{t.name}</option>)}
      </select>
    </div>
    <div className="flex min-h-0 flex-1 text-sm">
      <nav aria-label="FAQ topics" className="hidden w-56 shrink-0 overflow-y-auto border-r border-slate-200 bg-slate-50 p-3 sm:block">
        {topics.map(t=><button key={t.name} type="button" aria-pressed={!searching&&topic===t.name} onClick={()=>browse(t.name)}
          className="mb-1 flex w-full items-center justify-between gap-1 rounded-lg px-3 py-2.5 text-left font-medium text-slate-700 hover:bg-blue-50 aria-pressed:bg-blue-950 aria-pressed:text-white">
          {t.name}{t.desktop&&<Monitor aria-hidden size={15}/>}
        </button>)}
      </nav>
      <div ref={results} className="min-w-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-6 sm:px-7">
        <div className="flex flex-wrap items-center justify-between gap-2 py-4">
          <h3 className="text-base font-semibold">{searching?'Search results':topic}</h3>
          <span role="status" className="text-xs text-slate-600">{matches.length} {matches.length===1?'question':'questions'}</span>
        </div>
        {!matches.length&&<p>Try a shorter term such as “figure”, “save” or “page”. <button type="button"
          className="font-semibold text-blue-900 underline" onClick={()=>{search('');input.current?.focus()}}>Clear search</button></p>}
        {matches.map(({topic:t,question:q})=><details key={q.title} className="group border-t border-slate-200">
          <summary className="flex cursor-pointer list-none items-center gap-4 py-3.5 font-medium text-slate-900 hover:text-blue-900">
            <span className="flex-1">
              {(searching||t.desktop)&&<span className="mb-0.5 block text-xs font-medium text-blue-800">{searching?t.name:''}{searching&&t.desktop?' · ':''}{t.desktop?'Desktop only':''}</span>}
              How do I {q.title}?
            </span>
            <ChevronDown size={16} aria-hidden className="text-slate-500 group-open:rotate-180"/>
          </summary>
          <div className="space-y-3 pb-5 leading-6 text-slate-700">
            <ol className="list-decimal space-y-1.5 pl-5 marker:font-semibold marker:text-blue-900">
              {q.steps.map(step=><li key={step} className="pl-1">{emphasis(step)}</li>)}
            </ol>
            <p>{emphasis(q.result)}</p>
            <p className="rounded-lg bg-blue-50 px-3 py-2 text-[13px] leading-5 text-blue-950"><b className="mr-2">Tip</b>{emphasis(q.tip)}</p>
          </div>
        </details>)}
      </div>
    </div>
  </>;
}
