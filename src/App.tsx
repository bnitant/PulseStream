import React, { useEffect, useState } from 'react';
import { JoinConfig, Lobby } from './components/Lobby';
import { MeetingRoom } from './components/MeetingRoom';

export const App: React.FC = () => {
  const [joinConfig, setJoinConfig] = useState<JoinConfig | null>(null);
  const [urlRoomCode, setUrlRoomCode] = useState<string>('');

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
    window.history.replaceState({}, '', url.toString());
    setJoinConfig(cfg);
  };

  const handleLeave = () => {
    setJoinConfig(null);
  };

  if (joinConfig) {
    return <MeetingRoom joinConfig={joinConfig} onLeaveRoom={handleLeave} />;
  }

  return <Lobby initialRoomCode={urlRoomCode} onJoin={handleJoin} />;
};

export default App;
