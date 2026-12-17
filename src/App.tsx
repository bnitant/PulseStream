import React, { lazy, Suspense, useEffect, useState } from 'react';
import { JoinConfig, Lobby } from './components/Lobby';
import Home from './components/Home';
import { MeetingRoom } from './components/MeetingRoom';
import { SignalingTransport } from './types';
import HouseExperience from './house3d/Experience';
import PlansView from './house3d/PlansView';

type Page='home'|'pulse'|'house'|'plans';

export const App: React.FC = () => {
  const [joinConfig,setJoinConfig]=useState<JoinConfig|null>(null);
  const [page,setPage]=useState<Page>(()=>new URLSearchParams(window.location.search).has('room')?'pulse':'home');
  const [houseAutoStart,setHouseAutoStart]=useState(false);
  const [urlRoomCode,setUrlRoomCode]=useState('');
  const [urlTransport,setUrlTransport]=useState<SignalingTransport>(()=>{const value=new URLSearchParams(window.location.search).get('transport');return value==='mqtt'||value==='torrent'?value:'nostr';});
  useEffect(()=>{const room=new URLSearchParams(window.location.search).get('room');if(room)setUrlRoomCode(room.trim().toLowerCase());},[]);
  const handleJoin=(cfg:JoinConfig)=>{const url=new URL(window.location.href);url.searchParams.set('room',cfg.roomCode);url.searchParams.set('transport',cfg.transport);setUrlTransport(cfg.transport);window.history.replaceState({},'',url.toString());setJoinConfig(cfg);};
  const handleLeave=()=>{setJoinConfig(null);const url=new URL(window.location.href);url.searchParams.delete('room');url.searchParams.delete('transport');window.history.replaceState({},'',url.toString());setPage('pulse');};
  if(joinConfig)return <MeetingRoom joinConfig={joinConfig} onLeaveRoom={handleLeave}/>;
  if(page==='home')return <Home onPulse={()=>setPage('pulse')} onHouse={()=>{setHouseAutoStart(false);setPage('house');}}/>;
  if(page==='pulse')return <Lobby initialRoomCode={urlRoomCode} initialTransport={urlTransport} onJoin={handleJoin} onOpenHouseTour={()=>{setHouseAutoStart(false);setPage('house');}} onBackHome={()=>setPage('home')}/>;
  if(page==='plans')return <PlansView onBack={()=>setPage('house')} onEnter3D={()=>{setHouseAutoStart(true);setPage('house');}}/>;
  return <HouseExperience onOpenPlans={()=>setPage('plans')} onHome={()=>{setHouseAutoStart(false);setPage('home');}} autoStart={houseAutoStart} onAutoStartConsumed={()=>setHouseAutoStart(false)}/>;
};
export default App;
