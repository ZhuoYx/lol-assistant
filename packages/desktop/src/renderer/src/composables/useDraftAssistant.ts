import { onMounted, onUnmounted, ref, computed, watch } from 'vue';
import { useAppStore } from '@/stores/app';
import type { ChampionCounters, CounterInfo, AramChampionTier } from '@lol-assistant/shared';
import { CHAMPION_ID_MAP, CHAMPION_CN_NAME_MAP } from '@lol-assistant/shared';

/** 选人阶段玩家 pick / ban 信息 */
export interface ChampSelectAction {
  actorCellId: number;
  championId: number;
  completed: boolean;
  type: 'pick' | 'ban';
}

/** 选人阶段某位玩家信息 */
export interface ChampSelectMember {
  cellId: number;
  championId: number;
  championPickIntent?: number;
  summonerId: number;
  team: number; // 1 = 我方, 2 = 敌方
  assignedPosition: string; // "top" | "jungle" | "middle" | "bottom" | "utility" | ""
}

/** 选人阶段 session 数据结构（LCU 返回的核心字段） */
export interface ChampSelectSession {
  myTeam: ChampSelectMember[];
  theirTeam: ChampSelectMember[];
  bans: { myTeamBans: number[]; theirTeamBans: number[] };
  actions: ChampSelectAction[][];
  localPlayerCellId: number;
  timer: { phase: string; adjustedTimeLeftInPhase: number };
  // ARAM 相关字段
  benchEnabled?: boolean;
  benchChampions?: Array<{ championId: number }>;
}

const roles: Record<string, string> = {
  top: 'top',
  jungle: 'jungle',
  middle: 'mid',
  mid: 'mid',
  adc: 'adc',
  bottom: 'adc',
  utility: 'support',
  support: 'support',
};

export function draftRole(position?: string) {
  return roles[position?.toLowerCase() ?? ''];
}

function matchupKey(player: ChampSelectMember) {
  return `${player.championId}/${draftRole(player.assignedPosition) ?? 'auto'}`;
}

/** 推荐数据 */
export interface CounterRecommendation {
  championId: number;
  championName: string;
  winRate: number;
  sampleSize: number;
  reason: string;
}

/**
 * 选人助手组合式函数
 * 订阅 /lol-champ-select/v1/session WebSocket 事件
 * 自动获取克制关系推荐
 */
export function useDraftAssistant() {
  const appStore = useAppStore();

  const session = ref<ChampSelectSession | null>(null);
  const loading = ref(false);
  const error = ref<string | null>(null);
  const dataSource = computed(() => appStore.championDataSource);
  const dataVersion = ref<string | null>(null);

  // ARAM tier 数据
  const aramTierMap = ref<Map<number, AramChampionTier>>(new Map());
  const aramTierLoading = ref(false);

  // 当前队列 ID (用于区分大乱斗 450 / 海克斯大乱斗 2400)
  const currentQueueId = ref<number>(0);

  // Bench swap 状态
  const swappingChampionId = ref<number | null>(null);

  const counterCache = ref(new Map<string, ChampionCounters>());
  let counterRequest = 0;
  let tierRequest = 0;

  // Fetching states
  const fetchingCounters = ref(false);

  let unsubLCU: (() => void) | null = null;
  let sessionGeneration = 0;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;

  // ─── Computed ──────────────────────────────────────────

  const isInChampSelect = computed(() => appStore.gamePhase === 'ChampSelect');

  /** 是否为 ARAM (大乱斗/海克斯大乱斗) 模式 */
  const isAram = computed(() => session.value?.benchEnabled === true);

  /** 是否为海克斯大乱斗 */
  const isHextechAram = computed(() => currentQueueId.value === 2400);

  /** 当前模式名称 */
  const aramModeName = computed(() => {
    if (!isAram.value) return '';
    return isHextechAram.value ? '海克斯大乱斗' : '大乱斗';
  });

  /** ARAM 板凳英雄列表 */
  const benchChampions = computed(() =>
    (session.value?.benchChampions ?? []).map((c) => c.championId).filter((id) => id > 0),
  );

  /** 我方已选英雄（包括正在确认的） */
  const myTeamPicks = computed<ChampSelectMember[]>(() => {
    if (!session.value) return [];
    return session.value.myTeam.filter((m) => m.championId > 0);
  });

  /** 敌方已选英雄 */
  const enemyTeamPicks = computed<ChampSelectMember[]>(() => {
    if (!session.value) return [];
    return (session.value.theirTeam ?? []).filter((m) => m.championId > 0);
  });

  /** 所有禁用英雄 ID 列表 */
  const bannedChampionIds = computed<number[]>(() => {
    if (!session.value) return [];
    const bans = session.value.bans;
    return [...(bans?.myTeamBans ?? []), ...(bans?.theirTeamBans ?? [])].filter((id) => id > 0);
  });

  /** 当前用户的 cellId */
  const localPlayerCellId = computed(() => session.value?.localPlayerCellId ?? -1);

  /** 当前用户信息 */
  const localPlayer = computed(() => {
    if (!session.value) return null;
    return session.value.myTeam.find((m) => m.cellId === localPlayerCellId.value) ?? null;
  });

  /** 计时器阶段 */
  const timerPhase = computed(() => session.value?.timer?.phase ?? '');
  const timeLeft = computed(() =>
    Math.max(0, Math.floor((session.value?.timer?.adjustedTimeLeftInPhase ?? 0) / 1000)),
  );

  const unavailable = computed(
    () =>
      new Set([
        ...bannedChampionIds.value,
        ...myTeamPicks.value.map((p) => p.championId),
        ...enemyTeamPicks.value.map((p) => p.championId),
      ]),
  );

  // 查询对象是敌方，两个分组展示的胜率始终属于我方可选的英雄。
  const counterRecommendations = computed<CounterRecommendation[]>(() => {
    const recs = new Map<number, CounterRecommendation>();
    for (const enemy of enemyTeamPicks.value) {
      const counters = counterCache.value.get(matchupKey(enemy));
      if (!counters) continue;
      const options = counters.hardCounters.filter((c) => !unavailable.value.has(c.championId));
      for (const counter of options.slice(0, 3)) {
        if ((recs.get(counter.championId)?.winRate ?? 0) >= counter.winRate) continue;
        recs.set(counter.championId, {
          ...counter,
          championName: getChampName(counter.championId),
          reason: `对阵 ${getChampName(enemy.championId)}`,
        });
      }
    }
    return [...recs.values()]
      .sort((a, b) => b.winRate - a.winRate || b.sampleSize - a.sampleSize)
      .slice(0, 8);
  });

  const cautionMatchups = computed(() => {
    const groups: { championId: number; championName: string; opponents: CounterInfo[] }[] = [];
    for (const enemy of enemyTeamPicks.value) {
      const counters = counterCache.value.get(matchupKey(enemy));
      const opponents = counters?.easyMatchups
        .filter((c) => !unavailable.value.has(c.championId))
        .slice(0, 3);
      if (opponents?.length) {
        groups.push({
          championId: enemy.championId,
          championName: getChampName(enemy.championId),
          opponents,
        });
      }
    }
    return groups;
  });

  // ─── Actions ──────────────────────────────────────────

  function getChampName(id: number): string {
    return CHAMPION_CN_NAME_MAP[id] ?? CHAMPION_ID_MAP[id] ?? `#${id}`;
  }

  /** 获取英雄 ARAM tier 信息 */
  function getAramTier(championId: number): AramChampionTier | undefined {
    return aramTierMap.value.get(championId);
  }

  /** 获取 ARAM Tier 列表数据 */
  async function fetchAramTierList() {
    if (aramTierMap.value.size > 0 || aramTierLoading.value) return;
    const id = ++tierRequest;
    aramTierLoading.value = true;
    try {
      const tierList = await window.electronAPI.getAramTierList();
      if (id === tierRequest && Array.isArray(tierList)) {
        const map = new Map<number, AramChampionTier>();
        for (const t of tierList) {
          map.set(t.championId, t);
        }
        aramTierMap.value = map;
      }
    } catch {
      // 静默失败
    } finally {
      if (id === tierRequest) aramTierLoading.value = false;
    }
  }

  /** 获取当前队列 ID（从 gameflow session 获取） */
  async function fetchCurrentQueueId() {
    try {
      const gameflow = await window.electronAPI.getGameflowState();
      currentQueueId.value = gameflow?.queueId ?? 0;
    } catch {
      // 静默失败，可能不在对局中
    }
  }

  /** 交换板凳英雄 */
  async function benchSwapChampion(championId: number) {
    if (swappingChampionId.value !== null) return;
    swappingChampionId.value = championId;
    try {
      await window.electronAPI.benchSwap(championId);
    } catch (err) {
      console.error('板凳英雄交换失败:', err);
    } finally {
      swappingChampionId.value = null;
    }
  }

  async function fetchAllEnemyCounters() {
    const id = ++counterRequest;
    const source = dataSource.value;
    const missing = enemyTeamPicks.value.filter(
      (pick) => !counterCache.value.has(matchupKey(pick)),
    );
    error.value = null;
    fetchingCounters.value = false;
    if (!missing.length || isAram.value) return;
    fetchingCounters.value = true;
    await Promise.all(
      missing.map(async (pick) => {
        const role = draftRole(pick.assignedPosition);
        try {
          const counters = await window.electronAPI.getChampionCounters(pick.championId, role);
          if (id !== counterRequest || dataSource.value !== source) return;
          if (
            counters?.championId !== pick.championId ||
            (counters.dataSource && counters.dataSource !== source)
          ) {
            throw new Error('克制数据与所选英雄或来源不一致');
          }
          counterCache.value.set(matchupKey(pick), counters);
        } catch {
          if (id === counterRequest) error.value = '部分克制数据获取失败，请检查所选攻略来源后重试';
        }
      }),
    );
    if (id === counterRequest) fetchingCounters.value = false;
  }

  function handleChampSelectEvent(event: unknown) {
    const evt = event as { uri?: string; eventType?: string; data?: unknown };
    if (evt.uri !== '/lol-champ-select/v1/session') return;
    sessionGeneration++;

    if (evt.eventType === 'Delete') {
      // Champ select ended
      session.value = null;
      counterCache.value.clear();
      return;
    }

    const data = evt.data as ChampSelectSession;
    if (!data || !data.myTeam) return;

    session.value = data;
  }

  function subscribe() {
    window.electronAPI.lcuSubscribe('/lol-champ-select/v1/session');

    unsubLCU = window.electronAPI.onLCUEvent((event: unknown) => {
      handleChampSelectEvent(event);
    });
  }

  // Watch for ARAM mode -> fetch tier data + queue ID
  watch(
    isAram,
    (val) => {
      if (val) {
        fetchAramTierList();
        fetchCurrentQueueId();
      }
    },
    { immediate: true },
  );

  watch(
    [dataSource, () => enemyTeamPicks.value.map(matchupKey).join(','), isAram],
    ([source], [previous]) => {
      if (source !== previous) {
        counterCache.value.clear();
        tierRequest++;
        aramTierLoading.value = false;
        aramTierMap.value.clear();
        if (isAram.value) fetchAramTierList();
        fetchDataVersionInfo();
      }
      fetchAllEnemyCounters();
    },
  );

  async function fetchDataVersionInfo() {
    const source = dataSource.value;
    dataVersion.value = null;
    const ver = await window.electronAPI.getScraperDataVersion().catch(() => null);
    if (source === dataSource.value && ver?.source === source) dataVersion.value = ver.patch;
  }

  // 主动获取当前选人 session（解决页面打开时选人已在进行中的情况）
  async function fetchInitialSession() {
    if (appStore.gamePhase !== 'ChampSelect') return;
    const generation = ++sessionGeneration;
    try {
      const data = await window.electronAPI.getChampSelectSession();
      if (generation !== sessionGeneration || appStore.gamePhase !== 'ChampSelect') return;
      if (data && typeof data === 'object' && 'myTeam' in data) {
        session.value = data as ChampSelectSession;
      }
    } catch {
      // 静默失败，可能 WebSocket 尚未连接，稍后重试
    }
  }

  // 监听 gamePhase 变化：进入 ChampSelect 时主动拉取 session
  watch(
    () => appStore.gamePhase,
    (phase) => {
      if (phase === 'ChampSelect' && !session.value) {
        fetchInitialSession();
      }
      // 离开选人阶段时清理
      if (phase !== 'ChampSelect') {
        sessionGeneration++;
        currentQueueId.value = 0;
        session.value = null;
        counterCache.value.clear();
      }
    },
  );

  onMounted(() => {
    subscribe();
    fetchDataVersionInfo();
    fetchInitialSession();

    // 延迟再试一次，防止 WebSocket 还未连接成功的情况
    retryTimer = setTimeout(() => {
      if (appStore.gamePhase === 'ChampSelect' && !session.value) {
        fetchInitialSession();
      }
    }, 2000);
  });

  onUnmounted(() => {
    clearTimeout(retryTimer);
    sessionGeneration++;
    counterRequest++;
    unsubLCU?.();
    window.electronAPI.lcuUnsubscribe('/lol-champ-select/v1/session');
  });

  return {
    session,
    loading,
    error,
    isInChampSelect,
    isAram,
    isHextechAram,
    aramModeName,
    benchChampions,
    myTeamPicks,
    enemyTeamPicks,
    bannedChampionIds,
    localPlayer,
    localPlayerCellId,
    timerPhase,
    timeLeft,
    counterRecommendations,
    cautionMatchups,
    fetchingCounters,
    dataSource,
    dataVersion,
    getChampName,
    getAramTier,
    aramTierLoading,
    benchSwapChampion,
    swappingChampionId,
    retryCounters: fetchAllEnemyCounters,
  };
}
