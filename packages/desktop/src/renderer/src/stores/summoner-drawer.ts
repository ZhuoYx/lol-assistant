import { defineStore } from 'pinia';
import { computed, reactive, ref } from 'vue';
import type { RankStats, Summoner } from '@lol-assistant/shared';
import { createMatchState } from './match';

export function canInspectPlayer(puuid?: string): puuid is string {
  return !!puuid && /^[\w-]+$/.test(puuid) && !/^[0-]+$/.test(puuid);
}

export const useSummonerDrawerStore = defineStore('summonerDrawer', () => {
  const puuid = ref('');
  const playerName = ref('');
  const profile = ref<Summoner | null>(null);
  const ranks = ref<RankStats | null>(null);
  const profileLoading = ref(false);
  const rankLoading = ref(false);
  const history = reactive(createMatchState(() => puuid.value));
  const selectedGame = ref<number | null>(null);
  let generation = 0;

  function close() {
    generation++;
    puuid.value = '';
    playerName.value = '';
    profile.value = null;
    ranks.value = null;
    profileLoading.value = rankLoading.value = false;
    selectedGame.value = null;
    history.clear();
  }

  async function loadProfile() {
    const id = puuid.value;
    if (!id || profileLoading.value) return;
    const request = generation;
    profileLoading.value = true;
    try {
      const result = await window.electronAPI.getSummonerById(id);
      if (request === generation && result?.puuid === id) profile.value = result;
    } catch {
      // 资料不可见时，仍可独立显示段位与战绩。
    } finally {
      if (request === generation) profileLoading.value = false;
    }
  }

  async function loadRanks() {
    const id = puuid.value;
    if (!id || rankLoading.value) return;
    const request = generation;
    rankLoading.value = true;
    try {
      const result = await window.electronAPI.getRankStats(id);
      if (request === generation && result?.queueMap) ranks.value = result;
    } catch {
      // 未拿到排位数据与未定级是不同状态。
    } finally {
      if (request === generation) rankLoading.value = false;
    }
  }

  function open(id: string, known?: Summoner | { summonerName: string; tagLine?: string }) {
    if (!canInspectPlayer(id)) return;
    close();
    puuid.value = id;
    if (known && 'puuid' in known && !('summonerName' in known) && known.puuid === id) {
      profile.value = known;
    } else {
      if (known && 'summonerName' in known && known.summonerName) {
        playerName.value = known.summonerName + (known.tagLine ? '#' + known.tagLine : '');
      }
      void loadProfile();
    }
    void loadRanks();
    void history.fetchMatchList(1);
  }

  const summary = computed(() => {
    const matches = history.matchList;
    let wins = 0,
      assists = 0,
      kills = 0,
      deaths = 0;
    const counts = new Map<number, number>();
    for (const m of matches) {
      if (m.win) wins++;
      kills += m.kills;
      assists += m.assists;
      deaths += m.deaths;
      if (m.championId > 0) counts.set(m.championId, (counts.get(m.championId) ?? 0) + 1);
    }
    return {
      count: matches.length,
      wins,
      losses: matches.length - wins,
      winRate: matches.length ? Math.round((100 * wins) / matches.length) : 0,
      kda: deaths ? ((kills + assists) / deaths).toFixed(2) : kills + assists ? '完美' : '0.00',
      champions: [...counts].sort((a, b) => b[1] - a[1]).slice(0, 3),
    };
  });

  function inspectMatch(gameId: number) {
    if (!puuid.value || !gameId) return;
    selectedGame.value = gameId;
    void history.fetchMatchDetail(gameId);
  }

  return {
    puuid,
    playerName,
    profile,
    profileLoading,
    ranks,
    rankLoading,
    history,
    summary,
    selectedGame,
    loadProfile,
    loadRanks,
    open,
    close,
    inspectMatch,
  };
});
