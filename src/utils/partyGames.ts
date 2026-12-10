export type TriviaQuestion = { prompt: string; choices: string[]; answer: number };

export const TRIVIA_QUESTIONS: TriviaQuestion[] = [
  { prompt: 'Which planet has the most confirmed moons?', choices: ['Mars', 'Jupiter', 'Saturn', 'Neptune'], answer: 2 },
  { prompt: 'What is the largest ocean on Earth?', choices: ['Atlantic', 'Indian', 'Arctic', 'Pacific'], answer: 3 },
  { prompt: 'How many sides does a hexagon have?', choices: ['5', '6', '7', '8'], answer: 1 },
  { prompt: 'Which animal is the tallest in the world?', choices: ['Elephant', 'Giraffe', 'Ostrich', 'Camel'], answer: 1 },
  { prompt: 'What is the chemical symbol for gold?', choices: ['Ag', 'Gd', 'Au', 'Go'], answer: 2 },
];

const WORDS = [
  { word: 'volcano', clue: 'A mountain that can erupt with lava' },
  { word: 'astronaut', clue: 'A person trained to travel in space' },
  { word: 'waterfall', clue: 'A river dropping over a steep edge' },
  { word: 'jazz', clue: 'A music style known for improvisation' },
  { word: 'telescope', clue: 'An instrument for looking at distant stars' },
];

type Base = { gameId: string; hostId: string };
export type PartyGameState =
  | (Base & { type: 'ttt'; players: [string, string]; board: (string | null)[]; turnId: string; winnerId: string | null; draw: boolean })
  | (Base & { type: 'trivia'; questionIndex: number; playerIds: string[]; votes: Record<string, number>; revealed: boolean; scores: Record<string, number> })
  | (Base & { type: 'reaction'; targetAt: number; taps: Record<string, number>; winnerId: string | null; winnerAt: number | null })
  | (Base & { type: 'word'; word: string; clue: string; attempts: { playerId: string; guess: string }[]; solvedBy: string | null })
  | (Base & { type: 'memory'; cards: string[]; playerIds: string[]; matched: number[]; open: number[]; turnId: string; scores: Record<string, number>; resolveAt: number | null });

export type PartyGameAction =
  | { type: 'game:sync'; state: PartyGameState }
  | { type: 'ttt:start'; gameId: string; hostId: string; players: [string, string] }
  | { type: 'ttt:move'; gameId: string; playerId: string; cell: number }
  | { type: 'trivia:start'; gameId: string; hostId: string; questionIndex: number; playerIds: string[] }
  | { type: 'trivia:vote'; gameId: string; playerId: string; choice: number }
  | { type: 'trivia:reveal'; gameId: string; hostId: string }
  | { type: 'reaction:start'; gameId: string; hostId: string; targetAt: number }
  | { type: 'reaction:tap'; gameId: string; playerId: string; at: number }
  | { type: 'word:start'; gameId: string; hostId: string; wordIndex: number }
  | { type: 'word:guess'; gameId: string; playerId: string; guess: string }
  | { type: 'memory:start'; gameId: string; hostId: string; playerIds: string[]; cards: string[] }
  | { type: 'memory:flip'; gameId: string; playerId: string; index: number; now: number }
  | { type: 'memory:resolve'; gameId: string; resolveAt: number };

const winningLines = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
const rotatePlayer = (players: string[], current: string) => {
  const index = players.indexOf(current);
  return players[(index + 1 + players.length) % players.length] || current;
};

export function reducePartyGame(state: PartyGameState | null, action: PartyGameAction): PartyGameState | null {
  if (action.type === 'game:sync') return action.state;
  if (action.type === 'ttt:start') return { type: 'ttt', gameId: action.gameId, hostId: action.hostId, players: action.players, board: Array(9).fill(null), turnId: action.players[0], winnerId: null, draw: false };
  if (action.type === 'trivia:start') return { type: 'trivia', gameId: action.gameId, hostId: action.hostId, questionIndex: action.questionIndex, playerIds: action.playerIds, votes: {}, revealed: false, scores: {} };
  if (action.type === 'reaction:start') return { type: 'reaction', gameId: action.gameId, hostId: action.hostId, targetAt: action.targetAt, taps: {}, winnerId: null, winnerAt: null };
  if (action.type === 'word:start') {
    const selected = WORDS[action.wordIndex % WORDS.length];
    return { type: 'word', gameId: action.gameId, hostId: action.hostId, ...selected, attempts: [], solvedBy: null };
  }
  if (action.type === 'memory:start') return { type: 'memory', gameId: action.gameId, hostId: action.hostId, playerIds: action.playerIds, cards: action.cards, matched: [], open: [], turnId: action.playerIds[0], scores: {}, resolveAt: null };
  if (!state || state.gameId !== action.gameId) return state;

  switch (action.type) {
    case 'ttt:move': {
      if (state.type !== 'ttt' || state.turnId !== action.playerId || state.winnerId || state.draw || !Number.isInteger(action.cell) || action.cell < 0 || action.cell > 8 || state.board[action.cell]) return state;
      const board = [...state.board]; board[action.cell] = action.playerId;
      const won = winningLines.some(([a,b,c]) => Boolean(board[a] && board[a] === board[b] && board[b] === board[c]));
      return { ...state, board, turnId: rotatePlayer(state.players, action.playerId), winnerId: won ? action.playerId : null, draw: !won && board.every(Boolean) };
    }
    case 'trivia:vote': {
      if (state.type !== 'trivia' || state.revealed || !state.playerIds.includes(action.playerId) || state.votes[action.playerId] !== undefined || action.choice < 0 || action.choice > 3) return state;
      return { ...state, votes: { ...state.votes, [action.playerId]: action.choice } };
    }
    case 'trivia:reveal': {
      if (state.type !== 'trivia' || state.revealed || action.hostId !== state.hostId) return state;
      const answer = TRIVIA_QUESTIONS[state.questionIndex].answer;
      const scores = { ...state.scores };
      Object.entries(state.votes).forEach(([id, choice]) => { if (choice === answer) scores[id] = (scores[id] || 0) + 1; });
      return { ...state, scores, revealed: true };
    }
    case 'reaction:tap': {
      if (state.type !== 'reaction' || action.at < state.targetAt || state.taps[action.playerId] !== undefined) return state;
      const taps = { ...state.taps, [action.playerId]: action.at };
      const isEarlier = state.winnerAt === null || action.at < state.winnerAt;
      return { ...state, taps, winnerId: isEarlier ? action.playerId : state.winnerId, winnerAt: isEarlier ? action.at : state.winnerAt };
    }
    case 'word:guess': {
      if (state.type !== 'word' || state.solvedBy || !action.guess.trim()) return state;
      const guess = action.guess.trim().slice(0, 40);
      const attempts = [...state.attempts, { playerId: action.playerId, guess }];
      const solvedBy = guess.toLocaleLowerCase() === state.word.toLocaleLowerCase() ? action.playerId : null;
      return { ...state, attempts, solvedBy };
    }
    case 'memory:flip': {
      if (state.type !== 'memory' || state.turnId !== action.playerId || state.resolveAt !== null || state.open.includes(action.index) || state.matched.includes(action.index) || action.index < 0 || action.index >= state.cards.length) return state;
      const open = [...state.open, action.index];
      if (open.length < 2) return { ...state, open };
      if (state.cards[open[0]] === state.cards[open[1]]) {
        return { ...state, open: [], matched: [...state.matched, ...open], scores: { ...state.scores, [action.playerId]: (state.scores[action.playerId] || 0) + 1 } };
      }
      return { ...state, open, turnId: rotatePlayer(state.playerIds, action.playerId), resolveAt: action.now + 1000 };
    }
    case 'memory:resolve':
      if (state.type !== 'memory' || state.resolveAt !== action.resolveAt) return state;
      return { ...state, open: [], resolveAt: null };
    default: return state;
  }
}

export function makeMemoryDeck() {
  const faces = ['🌙','⭐','🌊','🍀','🔥','🎈','🪐','🎧'];
  return [...faces, ...faces].sort(() => Math.random() - 0.5);
}
