<template>
  <div class="page tft-account">
    <PageHeader title="云顶战绩" subtitle="英雄联盟客户端 · 当前登录账号">
      <template #actions>
        <button v-if="app.isConnected" :disabled="loading" @click="reload">
          {{ loading ? '读取中…' : '刷新战绩' }}
        </button>
      </template>
    </PageHeader>

    <EmptyState
      v-if="!app.isConnected"
      class="glass-panel"
      title="未连接英雄联盟客户端"
      description="登录英雄联盟客户端后可读取云顶账号。未连接时仍可浏览阵容、资料和使用模拟器。"
    />
    <LoadingSpinner
      v-else-if="loading"
      class="glass-panel"
      centered
      size="lg"
      text="正在读取云顶战绩…"
    />
    <ErrorDisplay
      v-else-if="!account"
      class="glass-panel"
      title="暂时无法读取登录账号"
      message="请确认英雄联盟客户端已完成登录。"
      retryable
      @retry="reload"
    />
    <template v-else>
      <section class="glass-panel overview">
        <div class="player">
          <img
            v-if="avatar"
            v-cached-src="avatar"
            alt=""
            width="56"
            height="56"
            @error="avatar = ''"
          />
          <div>
            <h2>{{ account.displayName }}</h2>
            <div class="ranks">
              <span v-if="!account.ranks.length">客户端暂未提供云顶段位</span>
              <span v-for="rank in account.ranks" :key="rank.queue">
                {{ rank.queue === 'RANKED_TFT' ? '排位' : '双人' }}
                <TierIcon :tier="rank.tier" :division="rank.division" />
                <template v-if="rank.leaguePoints !== undefined"
                  >{{ rank.leaguePoints }} LP</template
                >
              </span>
            </div>
          </div>
        </div>
        <div v-if="standard.length" class="metrics">
          <p>
            匹配与排位<strong>{{ standard.length }} 场</strong>
          </p>
          <p>
            平均名次<strong>{{ average }}</strong>
          </p>
          <p>
            前四率<strong>{{ top4 }}</strong>
          </p>
          <p>
            登顶率<strong>{{ first }}</strong>
          </p>
        </div>
      </section>

      <EmptyState
        v-if="account.matches === null"
        class="glass-panel"
        title="客户端暂未返回可用的云顶战绩"
        description="部分区服或客户端版本可能不支持云顶历史查询，可稍后刷新重试。"
      />
      <EmptyState v-else-if="!account.matches.length" class="glass-panel" title="暂无云顶对局" />
      <section v-else class="glass-panel history">
        <header>
          <h2>最近 {{ account.matches.length }} 场</h2>
          <span>展开查看羁绊与装备</span>
        </header>
        <details
          v-for="match in account.matches"
          :key="match.gameId"
          @toggle="toggleMatch(match.gameId, $event)"
        >
          <summary>
            <b class="place" :class="{ gold: match.placement === 1, top: match.placement <= 4 }"
              >#{{ match.placement }}</b
            >
            <div class="game">
              <strong>{{ modes[match.queueId ?? 0] ?? '云顶之弈' }}</strong>
              <span v-if="match.playedAt">{{ formatDate(match.playedAt).slice(5) }}</span>
            </div>
            <div class="board">
              <span v-if="!match.units.length">暂无棋子信息</span>
              <div
                v-for="(unit, index) in match.units"
                :key="index"
                class="unit"
                :title="entity(unit.id).name"
              >
                <TftIcon :entity="entity(unit.id)" :size="34" />
                <small v-if="unit.stars">{{ '★'.repeat(unit.stars) }}</small>
              </div>
            </div>
            <div class="time">
              <strong v-if="match.level">{{ match.level }} 级</strong>
              <span v-if="match.duration">{{ formatGameDuration(match.duration) }}</span>
            </div>
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              aria-hidden="true"
            >
              <path d="m6 9 6 6 6-6" />
            </svg>
          </summary>
          <div v-if="expanded.has(match.gameId)" class="extra">
            <div class="traits">
              <strong v-if="match.damage !== undefined">对玩家伤害 {{ match.damage }}</strong>
              <strong v-if="match.eliminated !== undefined">淘汰 {{ match.eliminated }} 人</strong>
              <span v-for="trait in match.traits" :key="trait.id"
                >{{ trait.count }} {{ entity(trait.id).name }}</span
              >
            </div>
            <div v-for="(unit, index) in match.units" :key="index" class="gear">
              <strong>{{ entity(unit.id).name }}</strong>
              <span v-for="(id, slot) in unit.items" :key="slot">
                <TftIcon :entity="entity(id)" :size="22" />{{ entity(id).name }}
              </span>
              <span v-if="!unit.items.length">—</span>
            </div>
            <span v-if="!match.units.length && !match.traits.length">本场没有提供阵容详情</span>
          </div>
        </details>
      </section>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue';
import {
  formatDate,
  formatGameDuration,
  formatPercent,
  TFT_QUEUE_NAMES as modes,
  type TftAccount,
  type TftEntity,
} from '@lol-assistant/shared';
import { EmptyState, ErrorDisplay, LoadingSpinner, TierIcon } from '@/components/common';
import PageHeader from '@/components/common/PageHeader.vue';
import TftIcon from '@/components/tft/TftIcon.vue';
import { useAppStore } from '@/stores/app';
import { useTftCatalog } from '@/composables/useTft';

const app = useAppStore();
const { catalog } = useTftCatalog();
const account = ref<TftAccount | null>(null);
const avatar = ref('');
const loading = ref(false);
const expanded = ref(new Set<string>());
let generation = 0;
const entities = computed(() => {
  const data = catalog.value;
  return new Map<string, TftEntity>(
    data
      ? [...data.heroes, ...data.items, ...data.traits, ...(data.tokens ?? [])].map((e) => [
          e.id.toLowerCase(),
          e,
        ])
      : [],
  );
});
function entity(id: string): TftEntity {
  // 旧赛季不套用当季同名棋子的图标、装备或羁绊。
  return (
    entities.value.get(id.toLowerCase()) ?? {
      id,
      name: id.replace(/^(?:TFT\d*|DA_\d+|DA)_/i, '').replace(/^Item_/i, ''),
      icon: '',
    }
  );
}

// 双人、试炼等模式的名次口径不同，单独展示，不计入常规场次概览。
const standard = computed(
  () => account.value?.matches?.filter((m) => m.queueId === 1090 || m.queueId === 1100) ?? [],
);
const average = computed(() =>
  (standard.value.reduce((sum, m) => sum + m.placement, 0) / standard.value.length).toFixed(2),
);
const top4 = computed(() =>
  formatPercent(standard.value.filter((m) => m.placement <= 4).length / standard.value.length),
);
const first = computed(() =>
  formatPercent(standard.value.filter((m) => m.placement === 1).length / standard.value.length),
);

// 仅为打开的对局加载装备图标。
function toggleMatch(id: string, event: Event) {
  if ((event.currentTarget as HTMLDetailsElement).open) expanded.value.add(id);
  else expanded.value.delete(id);
}

async function reload() {
  const request = ++generation;
  expanded.value.clear();
  account.value = null;
  avatar.value = '';
  loading.value = app.isConnected;
  if (!app.isConnected) return;
  const result = await window.electronAPI.tft.getAccount().catch(() => null);
  if (request !== generation) return;
  account.value = result;
  loading.value = false;
  if (result?.profileIconId !== undefined) {
    const src = await window.electronAPI.getSummonerIcon(result.profileIconId).catch(() => '');
    if (request === generation) avatar.value = src;
  }
}

watch(() => app.isConnected, reload, { immediate: true });
onUnmounted(() => {
  generation++;
});
</script>

<style scoped>
button {
  border: 1px solid var(--color-filter-border);
  border-radius: var(--radius-md);
  padding: 7px 14px;
  color: var(--color-text-primary);
  background: var(--color-filter-bg);
}
button:hover:not(:disabled) {
  color: var(--color-filter-active);
}
.overview,
.player,
.ranks,
.metrics,
.history header,
.board,
.traits,
.gear,
.gear span {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
}
.overview,
.history header {
  justify-content: space-between;
  gap: 16px;
  padding: 20px;
}
.overview {
  margin-bottom: 16px;
}
.player {
  gap: 14px;
}
.player img {
  border-radius: 50%;
}
h2 {
  font-size: var(--text-lg);
  overflow-wrap: anywhere;
}
.ranks {
  margin-top: 4px;
}
.ranks,
.history header span,
.game span,
.time span,
.metrics,
.extra {
  font-size: var(--text-xs);
  color: var(--color-text-secondary);
}
.metrics {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  text-align: center;
  gap: 16px;
}
.metrics strong {
  display: block;
  font-size: var(--text-lg);
  color: var(--color-text-primary);
  font-variant-numeric: tabular-nums;
}
.history {
  padding: 0 16px 6px;
}
.history header {
  padding: 16px 4px;
}
details {
  border-top: 1px solid var(--color-border);
}
summary {
  display: grid;
  grid-template-columns: 44px 92px minmax(0, 1fr) 44px 16px;
  gap: 12px;
  align-items: center;
  padding: 14px 4px;
  cursor: pointer;
  list-style: none;
}
summary:hover,
details[open] summary {
  color: var(--color-accent);
}
details[open] summary svg {
  transform: rotate(180deg);
}
.place {
  display: grid;
  place-items: center;
  border-radius: var(--radius-md);
  background: var(--color-bg-tertiary);
  color: var(--color-text-primary);
  font-size: var(--text-lg);
  height: 44px;
}
.place.top {
  background: var(--color-win-bg);
  color: var(--color-win-text);
}
.place.gold {
  background: color-mix(in srgb, var(--color-gold) 18%, transparent);
  color: var(--color-highlight-text);
}
.game,
.time {
  display: grid;
  gap: 3px;
}
.time {
  text-align: right;
}
.board {
  gap: 6px;
}
.unit {
  display: grid;
  justify-items: center;
  gap: 3px;
}
.unit small {
  font-size: 10px;
  line-height: 1;
  color: var(--color-highlight-text);
}
.extra {
  border-radius: var(--radius-md);
  background: var(--color-bg-inset);
  margin-bottom: 14px;
  padding: 14px;
}
.traits:not(:empty) {
  margin-bottom: 8px;
}
.traits span {
  background: var(--color-bg-tertiary);
  padding: 2px 6px;
  border-radius: var(--radius-sm);
}
.gear {
  padding: 4px 0;
  overflow-wrap: anywhere;
}
.gear strong {
  width: 100px;
}
.gear span {
  gap: 5px;
}
@container workspace (max-width: 640px) {
  summary {
    grid-template-columns: 44px minmax(0, 1fr) 44px 16px;
  }
  .board {
    grid-column: 1/-1;
    grid-row: 2;
  }
  .metrics {
    gap: 8px;
    width: 100%;
  }
}
</style>
