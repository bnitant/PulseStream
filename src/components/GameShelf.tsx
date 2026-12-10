import React, { useEffect, useMemo, useState } from 'react';
import { Brain, Clock3, Gamepad2, Grid2X2, Lightbulb, Sparkles, Trophy, X } from 'lucide-react';
import type { PeerMediaState } from '../types';
import { PartyGameAction, PartyGameState, TRIVIA_QUESTIONS, makeMemoryDeck } from '../utils/partyGames';

interface GameShelfProps {
  open: boolean;
  onClose: () => void;
  state: PartyGameState | null;
  localPeerId: string;
  localName: string;
  peers: PeerMediaState[];
  onAction: (action: PartyGameAction) => void;
}

const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

export const GameShelf: React.FC<GameShelfProps> = ({ open, onClose, state, localPeerId, localName, peers, onAction }) => {
  const [guess, setGuess] = useState('');
  const [clock, setClock] = useState(Date.now());
  const players = useMemo(() => [{ id: localPeerId, name: `${localName} (you)` }, ...peers.map((p) => ({ id: p.peerId, name: p.meta.name }))], [localPeerId, localName, peers]);
  const getName = (id: string) => players.find((p) => p.id === id)?.name || 'A player';
  const opponent = peers[0];

  useEffect(() => {
    if (!open || state?.type !== 'reaction' && state?.type !== 'memory') return;
    const id = window.setInterval(() => setClock(Date.now()), 100);
    return () => window.clearInterval(id);
  }, [open, state?.type]);

  useEffect(() => {
    if (!open || state?.type !== 'memory' || state.resolveAt === null) return;
    const resolveAt = state.resolveAt;
    const timer = window.setTimeout(() => onAction({ type: 'memory:resolve', gameId: state.gameId, resolveAt }), Math.max(0, resolveAt - Date.now()));
    return () => window.clearTimeout(timer);
  }, [open, state, onAction]);

  if (!open) return null;

  const actionButton = 'rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 px-3.5 py-2.5 text-sm font-semibold text-slate-100 transition disabled:opacity-40 disabled:cursor-not-allowed';
  const startTtt = () => {
    if (!opponent) return;
    onAction({ type: 'ttt:start', gameId: newId(), hostId: localPeerId, players: [localPeerId, opponent.peerId] });
  };
  const startTrivia = () => onAction({ type: 'trivia:start', gameId: newId(), hostId: localPeerId, questionIndex: Math.floor(Math.random() * TRIVIA_QUESTIONS.length), playerIds: players.map((p) => p.id) });
  const startReaction = () => onAction({ type: 'reaction:start', gameId: newId(), hostId: localPeerId, targetAt: Date.now() + 2200 + Math.random() * 1800 });
  const startWord = () => onAction({ type: 'word:start', gameId: newId(), hostId: localPeerId, wordIndex: Math.floor(Math.random() * 5) });
  const startMemory = () => onAction({ type: 'memory:start', gameId: newId(), hostId: localPeerId, playerIds: players.map((p) => p.id), cards: makeMemoryDeck() });

  const gameTitle = state?.type === 'ttt' ? 'Tic-Tac-Toe' : state?.type === 'trivia' ? 'Quick-fire trivia' : state?.type === 'reaction' ? 'Reaction race' : state?.type === 'word' ? 'Word clues' : state?.type === 'memory' ? 'Memory match' : 'Pick a game';

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-[#050710]/75 p-3 sm:p-6 backdrop-blur-md" role="dialog" aria-modal="true" aria-label="Games to play together" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <section className="relative flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-[28px] border border-violet-300/15 bg-[#0d1221] shadow-[0_30px_100px_-30px_rgba(107,83,255,0.45)]">
        <div className="pointer-events-none absolute -right-20 -top-28 h-64 w-64 rounded-full bg-violet-500/15 blur-[90px]" />
        <header className="relative flex items-center justify-between border-b border-white/[0.08] px-5 py-4 sm:px-7">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-500 to-cyan-400 text-white shadow-lg shadow-violet-500/20"><Gamepad2 className="h-5 w-5" /></div>
            <div><div className="text-base font-bold tracking-tight text-white">Play together</div><div className="mt-0.5 text-xs text-slate-400">Games stay in sync while your call keeps going</div></div>
          </div>
          <button type="button" onClick={onClose} className="rounded-xl p-2 text-slate-400 transition hover:bg-white/10 hover:text-white" aria-label="Close games"><X className="h-5 w-5" /></button>
        </header>

        <div className="relative grid min-h-0 flex-1 md:grid-cols-[220px_1fr]">
          <nav className="border-b border-white/[0.08] p-3 md:border-b-0 md:border-r md:p-4">
            <div className="mb-2 px-2 text-[10px] font-bold uppercase tracking-[0.2em] text-slate-500">Party games</div>
            {[
              { icon: Grid2X2, title: 'Tic-Tac-Toe', type: 'ttt', start: startTtt, disabled: !opponent },
              { icon: Brain, title: 'Quick-fire trivia', type: 'trivia', start: startTrivia, disabled: false },
              { icon: Sparkles, title: 'Reaction race', type: 'reaction', start: startReaction, disabled: false },
              { icon: Lightbulb, title: 'Word clues', type: 'word', start: startWord, disabled: false },
              { icon: Grid2X2, title: 'Memory match', type: 'memory', start: startMemory, disabled: false },
            ].map((item) => (
              <button key={item.type} type="button" disabled={item.disabled} onClick={item.start} className={`mb-1 flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 ${state?.type === item.type ? 'bg-violet-400/15 text-violet-100 ring-1 ring-violet-300/20' : 'text-slate-400 hover:bg-white/[0.05] hover:text-slate-100'}`}><item.icon className="h-3.5 w-3.5" />{item.title}</button>
            ))}
            <div className="mt-4 rounded-xl border border-white/[0.07] bg-white/[0.025] p-3 text-[11px] leading-relaxed text-slate-400">{peers.length ? `${peers.length + 1} players in this call` : 'Invite a friend to start the multiplayer games.'}</div>
          </nav>

          <main className="min-h-0 overflow-y-auto p-4 sm:p-6">
            {!state ? (
              <>
                <div className="mb-5"><div className="text-xl font-bold text-white">Choose your next round</div><p className="mt-1 text-sm text-slate-400">Start a game here. Everyone in the room gets the same board and prompts.</p></div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <GameCard title="Tic-Tac-Toe" subtitle="Take turns. First to line up three wins." icon="✕" onClick={startTtt} disabled={!opponent} />
                  <GameCard title="Quick-fire trivia" subtitle="Answer a fun question and reveal scores." icon="✦" onClick={startTrivia} />
                  <GameCard title="Reaction race" subtitle="Wait for the cue, then be the quickest." icon="⚡" onClick={startReaction} />
                  <GameCard title="Word clues" subtitle="Guess the hidden word from one clue." icon="Aa" onClick={startWord} />
                  <GameCard title="Memory match" subtitle="Flip pairs of cards and collect matches." icon="▦" onClick={startMemory} />
                </div>
                {!opponent && <p className="mt-4 text-xs text-amber-200/80">Tic-Tac-Toe needs at least one friend in the room. Other games can be started while friends join.</p>}
              </>
            ) : (
              <>
                <div className="mb-4"><div className="text-[10px] font-bold uppercase tracking-[0.2em] text-cyan-300">Now playing</div><h2 className="mt-1 text-xl font-bold text-white">{gameTitle}</h2><p className="mt-1 text-xs text-slate-500">Choose a game on the left to start another round.</p></div>
                {state.type === 'ttt' && <div className="mx-auto max-w-sm"><div className="mb-3 flex items-center justify-between rounded-xl bg-white/[0.04] px-4 py-3 text-sm"><span className="font-semibold text-white">{state.winnerId ? `${getName(state.winnerId)} wins!` : state.draw ? 'It’s a draw!' : `${getName(state.turnId)}’s turn`}</span><span className="text-xs text-slate-400">You are {state.players[0] === localPeerId ? '✕' : '○'}</span></div><div className="grid grid-cols-3 gap-2">{state.board.map((value, index) => <button key={index} type="button" onClick={() => onAction({ type: 'ttt:move', gameId: state.gameId, playerId: localPeerId, cell: index })} className="aspect-square rounded-2xl border border-white/10 bg-white/[0.04] text-4xl font-light text-cyan-200 transition hover:border-violet-300/50 hover:bg-violet-400/10">{value ? value === state.players[0] ? '✕' : '○' : ''}</button>)}</div><button className={`${actionButton} mt-4 w-full`} onClick={startTtt} disabled={!opponent}>Play rematch</button></div>}
                {state.type === 'trivia' && <div className="mx-auto max-w-xl"><div className="rounded-2xl border border-white/10 bg-white/[0.035] p-5"><div className="mb-3 flex items-center gap-2 text-xs font-semibold text-cyan-300"><Brain className="h-4 w-4" /> ROUND · {Object.keys(state.votes).length}/{state.playerIds.length} ANSWERED</div><h3 className="text-lg font-bold leading-snug text-white">{TRIVIA_QUESTIONS[state.questionIndex].prompt}</h3><div className="mt-4 grid gap-2 sm:grid-cols-2">{TRIVIA_QUESTIONS[state.questionIndex].choices.map((choice, index) => <button key={choice} disabled={state.revealed || state.votes[localPeerId] !== undefined} onClick={() => onAction({ type: 'trivia:vote', gameId: state.gameId, playerId: localPeerId, choice: index })} className={`rounded-xl border px-4 py-3 text-left text-sm transition ${state.revealed && TRIVIA_QUESTIONS[state.questionIndex].answer === index ? 'border-emerald-400/50 bg-emerald-400/10 text-emerald-100' : state.votes[localPeerId] === index ? 'border-violet-300/50 bg-violet-400/10 text-white' : 'border-white/10 bg-white/[0.03] text-slate-200 hover:bg-white/[0.07]'}`}>{choice}</button>)}</div><div className="mt-4 flex items-center justify-between gap-3"><span className="text-xs text-slate-400">{state.revealed ? `Correct: ${TRIVIA_QUESTIONS[state.questionIndex].choices[TRIVIA_QUESTIONS[state.questionIndex].answer]}` : state.votes[localPeerId] !== undefined ? 'Answer locked in — waiting for reveal' : 'Choose your answer'}</span>{!state.revealed && state.hostId === localPeerId && <button className={actionButton} onClick={() => onAction({ type: 'trivia:reveal', gameId: state.gameId, hostId: localPeerId })}>Reveal</button>}</div></div>{state.revealed && <div className="mt-3 rounded-xl bg-white/[0.03] p-4"><div className="mb-2 flex items-center gap-2 text-sm font-bold text-white"><Trophy className="h-4 w-4 text-amber-300" />Scores</div>{players.map((p) => <div key={p.id} className="flex justify-between py-1 text-sm text-slate-300"><span>{p.name}</span><span className="font-bold text-cyan-200">{state.scores[p.id] || 0}</span></div>)}</div>}<button className={`${actionButton} mt-3 w-full`} onClick={startTrivia}>Next question</button></div>}
                {state.type === 'reaction' && <div className="mx-auto max-w-md text-center"><div className="rounded-3xl border border-white/10 bg-gradient-to-br from-violet-500/10 to-cyan-400/5 p-8"><div className="mb-4 flex items-center justify-center gap-2 text-xs font-bold uppercase tracking-widest text-slate-400"><Clock3 className="h-4 w-4" />{clock < state.targetAt ? 'Wait for the signal' : state.winnerId ? 'Round complete' : 'Go!'}</div><button type="button" onClick={() => onAction({ type: 'reaction:tap', gameId: state.gameId, playerId: localPeerId, at: Date.now() })} disabled={clock < state.targetAt || Boolean(state.taps[localPeerId])} className={`mx-auto flex h-36 w-36 items-center justify-center rounded-full text-4xl font-black shadow-2xl transition active:scale-95 disabled:cursor-not-allowed ${clock < state.targetAt ? 'bg-amber-300 text-slate-950 shadow-amber-300/20' : state.winnerId ? 'bg-white/10 text-slate-300' : 'bg-gradient-to-br from-emerald-300 to-cyan-400 text-slate-950 shadow-cyan-400/30'}`}>{clock < state.targetAt ? '…' : 'TAP'}</button><p className="mt-4 text-sm text-slate-300">{clock < state.targetAt ? `${Math.max(0, (state.targetAt - clock) / 1000).toFixed(1)}s` : state.winnerId ? `${getName(state.winnerId)} was first!` : state.taps[localPeerId] ? 'Nice reaction — waiting for everyone…' : 'Tap once the button turns teal.'}</p><div className="mt-5 flex flex-wrap justify-center gap-2">{Object.entries(state.taps).map(([id, at]) => <span key={id} className="rounded-full bg-white/10 px-3 py-1 text-xs text-slate-300">{getName(id)} · {Math.round(at - state.targetAt)} ms</span>)}</div></div><button className={`${actionButton} mt-4 w-full`} onClick={startReaction}>Play again</button></div>}
                {state.type === 'word' && <div className="mx-auto max-w-lg"><div className="rounded-2xl border border-white/10 bg-white/[0.035] p-5"><div className="mb-3 text-xs font-bold uppercase tracking-widest text-violet-200">Clue from {getName(state.hostId)}</div><p className="text-lg font-semibold text-white">{state.clue}</p><div className="mt-4 flex gap-2"><input value={guess} onChange={(e) => setGuess(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && guess.trim()) { onAction({ type: 'word:guess', gameId: state.gameId, playerId: localPeerId, guess }); setGuess(''); } }} placeholder="Type a guess…" disabled={Boolean(state.solvedBy)} className="min-w-0 flex-1 rounded-xl border border-white/10 bg-[#080c17] px-3 py-2.5 text-sm text-white outline-none placeholder:text-slate-500 focus:border-violet-300/50"/><button className={actionButton} disabled={!guess.trim() || Boolean(state.solvedBy)} onClick={() => { onAction({ type: 'word:guess', gameId: state.gameId, playerId: localPeerId, guess }); setGuess(''); }}>Guess</button></div><p className="mt-3 text-sm text-slate-300">{state.solvedBy ? `Solved by ${getName(state.solvedBy)} · ${state.word.toUpperCase()}` : `${state.word.length} letters · ${state.attempts.length} guesses so far`}</p>{state.attempts.slice(-5).map((attempt, i) => <div key={`${attempt.playerId}-${i}`} className="mt-1 text-xs text-slate-500">{getName(attempt.playerId)} guessed “{attempt.guess}”</div>)}</div><button className={`${actionButton} mt-3 w-full`} onClick={startWord}>New clue</button></div>}
                {state.type === 'memory' && <div className="mx-auto max-w-md"><div className="mb-3 flex justify-between rounded-xl bg-white/[0.04] px-4 py-3 text-sm"><span className="font-semibold text-white">{getName(state.turnId)}’s turn</span><span className="text-xs text-slate-400">{state.matched.length / 2}/{state.cards.length / 2} pairs</span></div><div className="grid grid-cols-4 gap-2">{state.cards.map((face, index) => { const visible = state.matched.includes(index) || state.open.includes(index); return <button type="button" key={index} onClick={() => onAction({ type: 'memory:flip', gameId: state.gameId, playerId: localPeerId, index, now: Date.now() })} className={`aspect-square rounded-xl border text-2xl transition ${visible ? 'border-cyan-300/30 bg-cyan-300/10' : 'border-white/10 bg-white/[0.04] hover:bg-violet-400/10'}`}>{visible ? face : '✦'}</button>; })}</div><div className="mt-3 flex flex-wrap gap-2">{players.map((p) => <span key={p.id} className="rounded-full bg-white/[0.05] px-3 py-1 text-xs text-slate-300">{p.name}: {state.scores[p.id] || 0}</span>)}</div><button className={`${actionButton} mt-4 w-full`} onClick={startMemory}>Shuffle & restart</button></div>}
              </>
            )}
          </main>
        </div>
        <footer className="relative flex items-center justify-between border-t border-white/[0.08] px-5 py-3 text-[11px] text-slate-500 sm:px-7"><span>{players.length} in the room · call audio/video stays active</span><button type="button" className="font-semibold text-slate-300 hover:text-white" onClick={onClose}>Back to call</button></footer>
      </section>
    </div>
  );
};

const GameCard: React.FC<{ title: string; subtitle: string; icon: string; onClick: () => void; disabled?: boolean }> = ({ title, subtitle, icon, onClick, disabled }) => (
  <button type="button" disabled={disabled} onClick={onClick} className="group rounded-2xl border border-white/[0.08] bg-white/[0.025] p-4 text-left transition hover:-translate-y-0.5 hover:border-violet-300/25 hover:bg-violet-400/[0.06] disabled:cursor-not-allowed disabled:opacity-45">
    <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500/20 to-cyan-400/15 text-lg font-bold text-cyan-100 ring-1 ring-white/10 transition group-hover:scale-105">{icon}</div><div className="font-bold text-white">{title}</div><div className="mt-1 text-xs leading-relaxed text-slate-400">{subtitle}</div>
  </button>
);
