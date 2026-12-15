import React, { lazy, Suspense, useEffect, useState } from 'react';
import { JoinConfig, Lobby } from './components/Lobby';
import { MeetingRoom } from './components/MeetingRoom';
import { SignalingTransport } from './types';

const HouseTour = lazy(() =>
  import('./components/HouseTour').then((module) => ({ default: module.HouseTour }))
);

export const App: React.FC = () => {
  const [joinConfig, setJoinConfig] = useState<JoinConfig | null>(null);
  const [houseTourOpen, setHouseTourOpen] = useState(false);
  const [urlRoomCode, setUrlRoomCode] = useState<string>('');
  const [urlTransport, setUrlTransport] = useState<SignalingTransport>(() => {
    const value = new URLSearchParams(window.location.search).get('transport');
    return value === 'mqtt' || value === 'torrent' ? value : 'nostr';
  });

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const roomParam = params.get('room');
    if (roomParam) {
      setUrlRoomCode(roomParam.trim().toLowerCase());
    }
  }, []);

  const handleJoin = (cfg: JoinConfig) => {
    const url = new URL(window.location.href);
    url.searchParams.set('room', cfg.roomCode);
    url.searchParams.set('transport', cfg.transport);
    setUrlTransport(cfg.transport);
    window.history.replaceState({}, '', url.toString());
    setJoinConfig(cfg);
  };

  const handleLeave = () => {
    setJoinConfig(null);
  };

  if (joinConfig) {
    return <MeetingRoom joinConfig={joinConfig} onLeaveRoom={handleLeave} />;
  }

  if (houseTourOpen) {
    return (
      <Suspense fallback={<div className="fixed inset-0 z-[100] flex items-center justify-center bg-[#252b2f] text-sm text-white/80">Preparing the 3D house tour…</div>}>
        <HouseTour onClose={() => setHouseTourOpen(false)} />
      </Suspense>
    );
  }

  return <Lobby initialRoomCode={urlRoomCode} initialTransport={urlTransport} onJoin={handleJoin} onOpenHouseTour={() => setHouseTourOpen(true)} />;
};

export default App;
