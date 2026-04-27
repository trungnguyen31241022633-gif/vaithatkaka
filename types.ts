export type GameStatus = 'waiting' | 'choosing' | 'results' | 'ended';

export interface Sentence {
  id: number;
  text: string;
  cost: number;
  points: number; // Hidden points for non-AI mode
}

export interface Player {
  id: string;
  name: string;
  coins: number;
  hand: Sentence[];
  sentencesCount: number;
  currentSubmission?: Sentence;
  score: number; // Accumulative points
}

export interface GameRoom {
  id: string;
  code: string;
  status: GameStatus;
  players: Player[];
  playerIds: string[];
  currentSituation?: string;
  winnerId?: string; // Overall winner ID when game ends
  roundCount: number;
  createdAt: number;
  logs: string[];
}
