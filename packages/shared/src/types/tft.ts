export type TftSource = 'opgg' | 'picks' | 'tactics' | 'qq';
export type TftSection = 'comps' | 'heroes' | 'items' | 'augments' | 'traits';

export interface TftEntity {
  id: string;
  name: string;
  icon: string;
  description?: string;
}

export interface TftHero extends TftEntity {
  cost: number;
  traits: string[]; // 羁绊 ID
  role?: string;
  range?: number;
}

export interface TftItem extends TftEntity {
  traitId?: string;
  category?: string;
  components?: string[];
}

export interface TftTrait extends TftEntity {
  levels: number[];
  byStars?: boolean;
}

export interface TftCatalog {
  stale?: boolean;
  version: string;
  season: string;
  heroes: TftHero[];
  tokens?: TftHero[]; // 可占据格位的道具或召唤物，不占弈子人口。
  items: TftItem[];
  traits: TftTrait[];
  augments: TftRanking[];
}

export interface TftUnit extends TftEntity {
  cost?: number;
  stars?: number;
  carry?: boolean;
  cell?: number; // 0..27，从左上到右下
  items: TftEntity[];
}

export interface TftStats {
  avg?: number;
  top4?: number; // 0..100
  win?: number; // 0..100
  count?: number;
  frequency?: number; // 场均出现次数
}

export interface TftComposition extends TftStats {
  id: string;
  name: string;
  units: TftUnit[];
  tier?: string;
  difficulty?: string;
  level?: number;
  reroll?: boolean;
  teamCode?: string;
  traits?: TftEntity[];
  augments?: TftEntity[];
  stages?: { label: string; units: TftUnit[]; note?: string }[];
}

export interface TftRanking extends TftEntity, TftStats {
  cost?: number;
  tier?: string;
  category?: string;
  recommended?: TftEntity[];
}

export interface TftPage {
  version: string;
  comps: TftComposition[];
  rankings: TftRanking[];
  source: TftSource;
  updatedAt: number;
  stale?: boolean;
  scope?: string;
}
