<template>
  <n-drawer
    :show="!!drawer.puuid"
    :width="drawer.selectedGame ? 'min(1080px, 96vw)' : 'min(510px, 96vw)'"
    placement="right"
    :style="{
      background: 'color-mix(in srgb, var(--color-bg-option) 88%, transparent)',
      backdropFilter: 'var(--glass-blur)',
      borderLeft: '1px solid var(--glass-edge)',
    }"
    :content-style="{ height: '100%', overflow: 'hidden' }"
    @update:show="
      (show) => {
        if (!show) drawer.close();
      }
    "
  >
    <section class="summoner-drawer" aria-label="召唤师详情">
      <header>
        <button v-if="drawer.selectedGame" class="return" @click="drawer.selectedGame = null">
          ‹ 返回召唤师详情
        </button>
        <h2 v-else>召唤师详情</h2>
        <button
          class="close"
          type="button"
          title="关闭"
          aria-label="关闭召唤师详情"
          @click="drawer.close"
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
          >
            <path d="M6 6 18 18M18 6 6 18" />
          </svg>
        </button>
      </header>

      <div v-show="!drawer.selectedGame" :key="drawer.puuid" class="drawer-scroll">
        <SummonerCard v-if="drawer.profile" :summoner="drawer.profile" :is-connected="true" />
        <div v-else class="status">
          <strong v-if="drawer.playerName">{{ drawer.playerName }}</strong>
          {{ drawer.profileLoading ? '正在读取召唤师资料…' : '暂时无法获取召唤师资料' }}
          <button v-if="!drawer.profileLoading" @click="drawer.loadProfile">重试</button>
        </div>
        <div v-if="drawer.ranks" class="rank-grid">
          <div v-for="item in queues" :key="item.label" class="rank glass-surface">
            <span>{{ item.label }}</span>
            <div v-if="item.queue?.tier && item.queue.tier !== 'UNRANKED'" class="rank-line">
              <TierIcon
                :tier="item.queue.tier"
                :division="item.queue.division === 'NA' ? '' : item.queue.division"
              />
              <b v-if="item.queue.leaguePoints != null">{{ item.queue.leaguePoints }} LP</b>
            </div>
            <b v-else>未定级</b>
          </div>
        </div>
        <div v-else class="status">
          {{ drawer.rankLoading ? '正在读取段位…' : '暂时无法获取段位' }}
          <button v-if="!drawer.rankLoading" @click="drawer.loadRanks">重试</button>
        </div>

        <div ref="records" class="records">
          <div class="section-title">
            <h3>{{ history.currentPage === 1 ? '近期战绩' : '历史战绩' }}</h3>
            <button :aria-expanded="filtering" @click="filtering = !filtering">
              {{ history.filters.queue ? getQueueNameById(history.filters.queue) : '全部模式' }}
              {{ filtering ? '▴' : '▾' }}
            </button>
          </div>
          <MatchFilter
            v-if="filtering"
            :current-queue="history.filters.queue"
            @update:queue="chooseQueue"
          />
          <div v-if="summary.count" class="summary glass-surface">
            <div>
              <span>{{ history.currentPage === 1 ? '近' : '本页' }} {{ summary.count }} 场</span>
              <strong
                ><span class="wins">{{ summary.wins }} 胜</span> {{ summary.losses }} 负</strong
              >
            </div>
            <div>
              <span>胜率</span><strong>{{ summary.winRate }}%</strong>
            </div>
            <div>
              <span>KDA</span><strong>{{ summary.kda }}</strong>
            </div>
            <div class="champions">
              <span>常用英雄</span>
              <div class="champion-icons">
                <div
                  v-for="[id, count] in summary.champions"
                  :key="id"
                  :title="`${getChampionCNNameById(id)} · ${count} 场`"
                >
                  <ChampionIcon :champion-id="id" :name="getChampionCNNameById(id)" size="xs" />
                </div>
              </div>
            </div>
          </div>
          <p v-if="history.error" class="status" role="alert">
            战绩加载失败
            <button @click="changePage(requestedPage)">重试</button>
          </p>
          <div v-if="history.matchList.length" class="match-rows">
            <MatchListItem
              v-for="match in history.matchList"
              :key="match.gameId"
              :match="match"
              role="button"
              tabindex="0"
              @keydown.enter.prevent="drawer.inspectMatch(match.gameId)"
              @keydown.space.prevent="drawer.inspectMatch(match.gameId)"
              @click="drawer.inspectMatch"
            />
          </div>
          <LoadingSpinner v-else-if="history.loading" centered text="正在加载战绩…" />
          <p v-else-if="!history.error" class="status">暂无可查看的战绩</p>
          <nav
            v-if="history.matchList.length || history.currentPage > 1"
            aria-label="召唤师战绩分页"
          >
            <button
              :disabled="history.loading || history.currentPage <= 1"
              @click="changePage(history.currentPage - 1)"
            >
              上一页
            </button>
            <span>{{ history.loading ? '正在加载…' : `第 ${history.currentPage} 页` }}</span>
            <button
              :disabled="history.loading || !history.hasMore"
              @click="changePage(history.currentPage + 1)"
            >
              下一页
            </button>
          </nav>
        </div>
      </div>

      <div v-if="drawer.selectedGame" class="drawer-scroll">
        <p v-if="!history.loadingDetail && !history.currentMatch" class="status" role="alert">
          暂时无法获取本场详情
          <button @click="drawer.inspectMatch(drawer.selectedGame)">重试</button>
        </p>
        <MatchDetail
          v-else
          :detail="history.currentMatch"
          :loading="history.loadingDetail"
          :current-p-u-u-i-d="drawer.puuid"
          @view-player="inspectPlayer"
        />
      </div>
    </section>
  </n-drawer>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { NDrawer } from 'naive-ui';
import { getChampionCNNameById, getQueueNameById } from '@lol-assistant/shared';
import { ChampionIcon, LoadingSpinner, TierIcon } from '@/components/common';
import MatchListItem from '@/components/match/MatchListItem.vue';
import MatchFilter from '@/components/match/MatchFilter.vue';
import MatchDetail from '@/components/match/MatchDetail.vue';
import SummonerCard from './SummonerCard.vue';
import { useSummonerDrawerStore } from '@/stores/summoner-drawer';

const drawer = useSummonerDrawerStore();
const { history } = drawer;
const summary = computed(() => drawer.summary);
const records = ref<HTMLElement>();
const filtering = ref(false);
const requestedPage = ref(1);
const queues = computed(() => [
  { label: '单排/双排', queue: drawer.ranks?.queueMap.RANKED_SOLO_5x5 },
  { label: '灵活组排', queue: drawer.ranks?.queueMap.RANKED_FLEX_SR },
]);

watch(
  () => drawer.puuid,
  () => {
    filtering.value = false;
    requestedPage.value = 1;
  },
);

function inspectPlayer(puuid: string) {
  if (puuid === drawer.puuid) drawer.selectedGame = null;
  else drawer.open(puuid, history.currentMatch?.participants.find((p) => p.puuid === puuid));
}

function chooseQueue(queue?: number) {
  filtering.value = false;
  history.setFilters({ queue });
  void changePage(1);
}

async function changePage(page: number) {
  requestedPage.value = page;
  if (await history.fetchMatchList(page)) {
    await nextTick();
    records.value?.scrollIntoView({ block: 'start' });
  }
}
</script>

<style scoped>
.summoner-drawer {
  display: flex;
  flex-direction: column;
  height: 100%;
  color: var(--color-text-primary);
  font-size: var(--text-sm);
}
header,
nav,
.rank-line,
.section-title,
.summary,
.status,
.champion-icons {
  display: flex;
  align-items: center;
  gap: 8px;
}
header,
nav,
.section-title,
.summary {
  justify-content: space-between;
}
header {
  padding: 14px 20px;
  border-bottom: 1px solid var(--color-border-light);
}
h2 {
  font-size: 18px;
}
h3 {
  font-size: 15px;
}
button {
  cursor: pointer;
  padding: 6px 10px;
  border: 1px solid var(--color-border);
  color: var(--color-text-secondary);
  border-radius: 9px;
  background: var(--color-bg-secondary);
}
button:hover:not(:disabled),
button[aria-expanded='true'] {
  background: var(--color-accent-soft);
  color: var(--color-filter-active);
}
button:disabled {
  opacity: 0.45;
  cursor: default;
}
.close {
  display: grid;
  place-items: center;
  padding: 7px;
}
.drawer-scroll {
  flex: 1;
  min-height: 0;
  overflow: auto;
  overscroll-behavior: contain;
  padding: 16px 18px;
  container: workspace / inline-size;
}
.drawer-scroll :deep(.summoner-card) {
  padding: 16px;
}
.drawer-scroll :deep(.summoner-name) {
  overflow-wrap: anywhere;
}
.drawer-scroll :deep(.xp-section) {
  display: none;
}
.rank-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  margin-block: 12px 20px;
}
.rank,
.summary {
  padding: 12px 14px;
  border-radius: 14px;
}
.rank,
.summary > div {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 5px;
}
.rank-line,
.summary {
  flex-wrap: wrap;
}
.rank > span,
.summary > div > span,
nav {
  font-size: var(--text-xs);
  color: var(--color-text-secondary);
}
.records,
.match-rows {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 10px;
}
.records {
  scroll-margin-top: 14px;
}
.match-rows {
  gap: 5px;
}
.match-rows :deep(.match-item) {
  padding: 9px 10px;
  gap: 9px;
}
.match-rows :deep(.summary-stats) {
  display: none;
}
.match-rows :deep(.match-time) {
  min-width: 54px;
}
.match-rows :deep(.meta-row) {
  flex-wrap: wrap;
}
.match-rows :deep(.match-info) {
  min-width: 0;
}
.match-rows :deep(.champion-name) {
  font-size: var(--text-sm);
}
.match-rows :deep(.kda-numbers) {
  font-size: var(--text-sm);
}
.wins {
  color: var(--color-win-text);
}
.summary strong {
  font-size: 16px;
  font-variant-numeric: tabular-nums;
}
.champion-icons {
  gap: 4px;
}
.status {
  flex-wrap: wrap;
  overflow-wrap: anywhere;
  justify-content: center;
  min-height: 64px;
  color: var(--color-text-secondary);
}
@container workspace (max-width: 405px) {
  .match-rows :deep(.match-time),
  .match-rows :deep(.badge) {
    display: none;
  }
  .rank-line {
    gap: 3px;
  }
}
</style>
