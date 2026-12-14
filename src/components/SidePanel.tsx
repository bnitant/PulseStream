import React, { useEffect, useRef, useState } from 'react';
import {
  Hand,
  MessageSquare,
  Mic,
  MicOff,
  Monitor,
  Send,
  Users,
  Video,
  VideoOff,
  X,
} from 'lucide-react';
import { ChatMessage, ParticipantMeta, PeerMediaState } from '../types';

interface SidePanelProps {
  activeTab: 'chat' | 'people' | null;
  onClose: () => void;
  onSwitchTab: (tab: 'chat' | 'people') => void;
  messages: ChatMessage[];
  onSendMessage: (text: string) => void;
  localMeta: ParticipantMeta;
  peers: PeerMediaState[];
}

export const SidePanel: React.FC<SidePanelProps> = ({
  activeTab,
  onClose,
  onSwitchTab,
  messages,
  onSendMessage,
  localMeta,
  peers,
}) => {
  const [draft, setDraft] = useState('');
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (activeTab === 'chat') {
      endRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, activeTab]);

  if (!activeTab) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed) return;
    onSendMessage(trimmed);
    setDraft('');
  };

  const quickChips = ['🔥 Crisp stream!', '😂', '🔊 Turn volume up?', '👍 Looks smooth!'];

  return (
    <aside className="absolute inset-0 sm:static w-full sm:w-80 lg:w-96 h-full min-h-0 bg-[#0d1221]/85 backdrop-blur-2xl border-l border-white/[0.08] flex flex-col shrink-0 z-30 shadow-2xl">
      {/* Header Tabs */}
      <div className="flex items-center justify-between px-3.5 py-3 border-b border-white/[0.08]">
        <div className="flex items-center gap-1 bg-white/[0.04] p-1 rounded-xl border border-white/[0.08]">
          <button
            type="button"
            onClick={() => onSwitchTab('chat')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
              activeTab === 'chat'
                ? 'bg-gradient-to-r from-violet-600 to-indigo-500 text-white shadow-lg shadow-violet-900/30'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5" />
            <span>In-Call Chat</span>
          </button>
          <button
            type="button"
            onClick={() => onSwitchTab('people')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
              activeTab === 'people'
                ? 'bg-gradient-to-r from-violet-600 to-indigo-500 text-white shadow-lg shadow-violet-900/30'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>Friends ({peers.length + 1})</span>
          </button>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
          aria-label="Close side panel"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* CHAT VIEW */}
      {activeTab === 'chat' && (
        <>
          <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
            <div className="rounded-xl bg-indigo-500/10 border border-indigo-500/20 px-3 py-2 text-[11px] text-indigo-200/90 leading-relaxed">
              Messages travel directly peer-to-peer over encrypted WebRTC DataChannels — zero lag & private to this room.
            </div>

            {messages.length === 0 && (
              <div className="py-12 text-center text-slate-500 text-xs">
                No messages yet. Say hi or drop a link for your friends!
              </div>
            )}

            {messages.map((msg) => {
              if (msg.system) {
                return (
                  <div
                    key={msg.id}
                    className="text-center text-[11px] text-slate-400 py-1 font-medium"
                  >
                    <span className="px-2.5 py-0.5 rounded-full bg-slate-800/70 border border-slate-700/60">
                      {msg.text}
                    </span>
                  </div>
                );
              }

              const isMe = msg.senderId === localMeta.peerId;
              const timeStr = new Date(msg.timestamp).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
              });

              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}
                >
                  <div className="flex items-center gap-1.5 mb-1 px-1">
                    <span
                      className="w-2 h-2 rounded-full"
                      style={{ backgroundColor: msg.senderColor }}
                    />
                    <span className="text-[11px] font-semibold text-slate-300">
                      {isMe ? 'You' : msg.senderName}
                    </span>
                    <span className="text-[10px] text-slate-500">{timeStr}</span>
                  </div>
                  <div
                    className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-sm break-words shadow-sm ${
                      isMe
                        ? 'bg-indigo-600 text-white rounded-br-sm'
                        : 'bg-slate-800/90 text-slate-100 border border-slate-700/60 rounded-bl-sm'
                    }`}
                  >
                    {msg.text}
                  </div>
                </div>
              );
            })}
            <div ref={endRef} />
          </div>

          {/* Quick Reaction / Message Chips */}
          <div className="px-3.5 pt-2 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {quickChips.map((chip) => (
              <button
                key={chip}
                type="button"
                onClick={() => onSendMessage(chip)}
                className="shrink-0 text-[11px] px-2.5 py-1 rounded-full bg-slate-800/80 hover:bg-slate-700 text-slate-300 border border-slate-700/70 transition"
              >
                {chip}
              </button>
            ))}
          </div>

          {/* Input Bar */}
          <form onSubmit={handleSubmit} className="p-3.5 border-t border-slate-800 mt-2">
            <div className="flex items-center gap-2 bg-obsidian-950 border border-slate-700/80 focus-within:border-indigo-500 rounded-xl px-3 py-1.5 transition">
              <input
                type="text"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                aria-label="Message everyone"
                placeholder="Send a message to everyone..."
                maxLength={800}
                className="flex-1 bg-transparent text-sm text-slate-100 placeholder-slate-500 focus:outline-none py-1"
              />
              <button
                type="submit"
                disabled={!draft.trim()}
                className="p-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 disabled:hover:bg-indigo-600 text-white transition"
                aria-label="Send chat message"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </div>
          </form>
        </>
      )}

      {/* PARTICIPANTS VIEW */}
      {activeTab === 'people' && (
        <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
          <div className="text-[11px] uppercase tracking-wider font-semibold text-slate-400 mb-2">
            In this room ({peers.length + 1})
          </div>

          {/* Local User */}
          <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-800/50 border border-slate-700/60">
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className="w-9 h-9 rounded-full flex items-center justify-center font-bold text-xs text-white shrink-0"
                style={{ backgroundColor: localMeta.avatarColor }}
              >
                {localMeta.name.slice(0, 2).toUpperCase()}
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold text-white truncate">
                  {localMeta.name} <span className="text-indigo-400 text-xs">(You)</span>
                </div>
                <div className="text-[11px] text-slate-400">
                  {localMeta.camEnabled ? 'Video + Voice' : 'Voice Call Mode'}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 text-slate-300">
              {localMeta.handRaised && <Hand className="w-4 h-4 text-amber-400" />}
              {localMeta.screenSharing && <Monitor className="w-4 h-4 text-indigo-400" />}
              {localMeta.micEnabled ? (
                <Mic className="w-4 h-4 text-emerald-400" />
              ) : (
                <MicOff className="w-4 h-4 text-rose-400" />
              )}
              {localMeta.camEnabled ? (
                <Video className="w-4 h-4 text-emerald-400" />
              ) : (
                <VideoOff className="w-4 h-4 text-slate-500" />
              )}
            </div>
          </div>

          {/* Connected Friends */}
          {peers.map((p) => (
            <div
              key={p.peerId}
              className="flex items-center justify-between p-2.5 rounded-xl bg-slate-900/80 border border-slate-800"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className="w-9 h-9 rounded-full flex items-center justify-center font-bold text-xs text-white shrink-0"
                  style={{ backgroundColor: p.meta.avatarColor }}
                >
                  {p.meta.name.slice(0, 2).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-100 truncate">
                    {p.meta.name}
                  </div>
                  <div className="text-[11px] text-slate-400 flex items-center gap-2">
                    <span>{p.meta.camEnabled ? 'Video + Voice' : 'Voice Only'}</span>
                    {p.pingMs !== null && (
                      <span className="font-mono text-emerald-400">· {Math.round(p.pingMs)}ms</span>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                {p.meta.handRaised && <Hand className="w-4 h-4 text-amber-400" />}
                {p.meta.screenSharing && <Monitor className="w-4 h-4 text-indigo-400" />}
                {p.meta.micEnabled ? (
                  <Mic className="w-4 h-4 text-emerald-400" />
                ) : (
                  <MicOff className="w-4 h-4 text-rose-400" />
                )}
                {p.meta.camEnabled ? (
                  <Video className="w-4 h-4 text-emerald-400" />
                ) : (
                  <VideoOff className="w-4 h-4 text-slate-500" />
                )}
              </div>
            </div>
          ))}

          {peers.length === 0 && (
            <div className="p-4 rounded-xl border border-dashed border-slate-800 text-center text-xs text-slate-400 leading-relaxed">
              Waiting for friends to join! Copy the invite link from the top bar and share it on WhatsApp or Discord.
            </div>
          )}
        </div>
      )}
    </aside>
  );
};
