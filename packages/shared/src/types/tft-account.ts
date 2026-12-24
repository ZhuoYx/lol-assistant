/** 仅从本地登录会话读取。不在 IPC 响应中包含 PUUID 和其他玩家资料。 */
export interface TftAccount {
  displayName: string;
  profileIconId?: number;
  ranks: TftAccountRank[];
  /** null 表示客户端暂未提供可用战绩，空数组表示请求成功但没有记录。 */
  matches: TftAccountMatch[] | null;
}

export interface TftAccountRank {
  queue: 'RANKED_TFT' | 'RANKED_TFT_DOUBLE_UP';
  tier: string;
  division?: string;
  leaguePoints?: number;
}

export interface TftAccountMatch {
  gameId: string;
  queueId?: number;
  playedAt?: number;
  duration?: number;
  placement: number;
  level?: number;
  damage?: number;
  eliminated?: number;
  units: { id: string; stars?: number; items: string[] }[];
  traits: { id: string; count: number }[];
}
