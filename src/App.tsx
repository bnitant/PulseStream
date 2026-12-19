import React, { lazy, Suspense, useEffect, useState } from 'react';
import { JoinConfig, Lobby } from './components/Lobby';
import { MeetingRoom } from './components/MeetingRoom';
import { SignalingTransport } from './types';

const HouseExperience = lazy(() => import('./house3d/Experience'));
const PlansView = lazy(() => import('./house3d/PlansView'));
type Page='home'|'pulse'|'house'|'plans';

export const App: React.FC = () => {
  const [joinConfig,setJoinConfig]=useState<JoinConfig|null>(null);
  const [page,setPage]=useState<Page>(()=>{const q=new URLSearchParams(window.location.search);const app=q.get('app');return app==='house'?'house':app==='pulse'||q.has('room')?'pulse':'home';});
  const [startAt,setStartAt]=useState<'arrival'|'skylounge'|null>(null);
  const [urlRoomCode,setUrlRoomCode]=useState('');
  const [urlTransport,setUrlTransport]=useState<SignalingTransport>(()=>{const value=new URLSearchParams(window.location.search).get('transport');return value==='mqtt'||value==='torrent'?value:'nostr';});
  useEffect(()=>{const room=new URLSearchParams(window.location.search).get('room');if(room)setUrlRoomCode(room.trim().toLowerCase());},[]);
  const handleJoin=(cfg:JoinConfig)=>{const url=new URL(window.location.href);url.searchParams.set('room',cfg.roomCode);url.searchParams.set('transport',cfg.transport);setUrlTransport(cfg.transport);window.history.replaceState({},'',url.toString());setJoinConfig(cfg);};
  const handleLeave=()=>{setJoinConfig(null);const url=new URL(window.location.href);url.searchParams.delete('room');url.searchParams.delete('transport');window.history.replaceState({},'',url.toString());setPage('pulse');};
  const goHome=()=>{const url=new URL(window.location.href);url.searchParams.delete('app');url.searchParams.delete('room');url.searchParams.delete('transport');window.history.replaceState({},'',url.toString());setStartAt(null);setPage('home');};
  if(joinConfig)return <MeetingRoom joinConfig={joinConfig} onLeaveRoom={handleLeave}/>;
  if(page==='home')return <main className="fixed inset-0 bg-[#071022]"><iframe title="Something magical for Jadu" src="/love.html" className="h-full w-full border-0" allow="autoplay"/></main>;
  if(page==='pulse')return <Lobby initialRoomCode={urlRoomCode} initialTransport={urlTransport} onJoin={handleJoin} onOpenHouseTour={()=>{setStartAt(null);setPage('house');}} onBackHome={goHome}/>;
  if(page==='plans')return <Suspense fallback={<div className="grid min-h-dvh place-items-center bg-[#f3eee5] font-serif text-xl text-[#6f5a3d]">Preparing the house plans…</div>}><PlansView onBack={()=>setPage('house')} onEnter3D={()=>{setStartAt('arrival');setPage('house');}}/></Suspense>;
  return <Suspense fallback={<div className="grid h-dvh place-items-center bg-[#14110e] font-serif text-xl text-[#f0e2c6]">Preparing your house…</div>}><HouseExperience onOpenPlans={()=>setPage('plans')} onHome={goHome} startAt={startAt} onAutoStartConsumed={()=>setStartAt(null)}/></Suspense>;
};
export default App;
