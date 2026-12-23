/** Shapes shared by the server code and the game screen (no server-only imports). */
import type { CardKind } from "@jhc/core/game";

export type RunDto = {
  id: string;
  state: "active" | "won" | "clocked_out" | "quit";
  floor: number;
  enemyHp: number;
  morale: number;
  energy: number;
  combo: number;
  last: CardKind | null;
  warm: string[];
  coinsEarned: number;
  xpEarned: number;
  version: number;
};

export type ProfileDto = {
  coins: number;
  xp: number;
  level: number;
  suit: string;
  owned: string[];
  desk: string[];
  calmMode: boolean;
  soundOn: boolean;
};

export type ApplyRow = {
  id: string;
  /** Normalized company key, to match Referral. */
  ckey: string;
  company: string;
  role: string;
  location: string | null;
  remote: string;
  track: string | null;
  source: string;
  posted: string | null;
  score: number | null;
  band: number | null;
  why: string | null;
  comp: string | null;
  experience: string | null;
  visa: string | null;
  url: string | null;
};

export type OutreachRowDto = {
  id: string;
  contact: string;
  title: string | null;
  company: string;
  contactType: string;
  warmth: string;
  channel: string;
  role: string | null;
  status: string;
  confirmed: boolean;
  note: string | null;
  notes: string | null;
  linkedin: string | null;
  email: string | null;
  followMsg: string | null;
  subject: string | null;
  body: string | null;
};

export type FollowRow = {
  id: string;
  contact: string;
  company: string;
  role: string | null;
  channel: string;
  sent: string | null;
  quietDays: number;
  due: string | null;
  notes: string | null;
  linkedin: string | null;
  email: string | null;
  followMsg: string | null;
};

export type Deck = { apply: ApplyRow[]; outreach: OutreachRowDto[]; followup: FollowRow[] };

export type PlayResult = {
  kind: CardKind;
  damage: number;
  notes: string[];
  crit: boolean;
  referral: boolean;
  floorCleared: boolean;
  runWon: boolean;
  coins: number;
  xp: number;
  leveledUp: boolean;
};

export type GameStateDto = {
  profile: ProfileDto;
  run: RunDto | null;
  deck: Deck;
  outreachToday: number;
  today: string;
};
