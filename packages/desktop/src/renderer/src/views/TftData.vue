<template>
  <div ref="root" class="page tft-data">
    <PageHeader :title="String(route.meta.title)" :subtitle="subtitle">
      <template #actions>
        <label class="picker"
          >数据来源
          <select v-model="source" aria-label="云顶数据来源">
            <option v-for="id in choices" :key="id" :value="id">{{ sources[id] }}</option>
          </select>
        </label>
        <button class="refresh" :disabled="loading" @click="load(true)">
          <svg
            width="15"
            height="15"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <path d="M20 11a8 8 0 1 0-2 7M20 4v7h-7" /></svg
          >刷新
        </button>
      </template>
    </PageHeader>
    <div class="glass-panel tools">
      <div v-if="section === 'comps' && source !== 'tactics'" class="tabs">
        <button :aria-pressed="source === 'opgg'" @click="source = 'opgg'">热门阵容</button>
        <button :aria-pressed="source === 'picks'" @click="source = 'picks'">王者精选</button>
      </div>
      <input
        v-model.trim="query"
        type="search"
        :placeholder="placeholder"
        :aria-label="placeholder"
      />
      <select v-if="filters.length" v-model="filter" aria-label="类别筛选">
        <option value="">全部{{ section === 'heroes' ? '费用' : '类别' }}</option>
        <option v-for="label in filters" :key="label">{{ label }}</option>
      </select>
      <select v-if="showStats" v-model="sort" aria-label="排序">
        <option value="">默认排序</option>
        <option value="avg">平均名次优先</option>
        <option value="top4">前四率最高</option>
        <option value="win">登顶率最高</option>
        <option v-if="hasCount" value="count">样本最多</option>
      </select>
    </div>
    <p v-if="data?.stale" class="notice glass-panel">暂时无法更新，正在显示上次成功获取的数据。</p>
    <LoadingSpinner v-if="loading" class="glass-panel" text="正在加载云顶数据…" centered />
    <ErrorDisplay
      v-else-if="!data"
      class="glass-panel"
      title="数据暂时不可用"
      message="请检查网络后重试，或切换数据来源。"
      retryable
      @retry="load(true)"
    />
    <EmptyState
      v-else-if="!total"
      class="glass-panel"
      title="没有匹配的结果"
      description="试试其他关键词或筛选条件"
    />
    <template v-else>
      <div v-if="section === 'comps'" class="glass-panel composition-list">
        <article
          v-for="comp in visibleComps"
          :key="comp.id"
          :class="{ selected: selected === comp.id }"
        >
          <button
            class="summary"
            :aria-expanded="selected === comp.id"
            @click="toggle(comp.id, $event)"
          >
            <span class="name">
              <b v-if="comp.tier" class="tier" :data-tier="comp.tier">{{ comp.tier }}</b>
              <span>
                <strong>{{ comp.name }}</strong>
                <small>{{ strategy(comp) }}</small>
              </span>
            </span>
            <span class="units">
              <span v-for="(unit, i) in comp.units" :key="i" class="unit">
                <TftIcon :entity="unit" :cost="unit.cost" :size="34" />
                <span v-if="unit.carry" class="carry" title="核心弈子">★</span>
              </span>
              <template v-if="source === 'picks'">
                <strong>{{ comp.units[0]?.name }}</strong>
                <TftIcon
                  v-for="item in comp.units[0]?.items"
                  :key="item.id"
                  :entity="item"
                  :size="26"
                />
              </template>
            </span>
            <div v-if="showStats" class="stats">
              <span><small>平均名次</small>{{ comp.avg?.toFixed(2) ?? '—' }}</span>
              <span><small>前四率</small>{{ percent(comp.top4) }}</span>
              <span><small>登顶率</small>{{ percent(comp.win) }}</span>
            </div>
            <span v-else class="guide">查看攻略</span>
            <svg
              class="caret"
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
            >
              <path d="m5 9 7 7 7-7" />
            </svg>
          </button>
          <TftDetail v-if="selected === comp.id" :source="source" :comp="comp" />
        </article>
      </div>
      <div v-else-if="section === 'augments'" class="augments">
        <article v-for="row in visibleRows" :key="row.id" class="glass-panel augment">
          <div class="name">
            <TftIcon :entity="row" :size="42" />
            <span
              ><strong>{{ row.name }}</strong
              ><small>{{ row.category }}</small></span
            >
            <b v-if="row.tier" class="tier" :data-tier="row.tier">{{ row.tier }}</b>
          </div>
          <p>{{ row.description }}</p>
        </article>
      </div>
      <section v-else class="glass-panel rankings" :class="{ dictionary: !showStats }">
        <div class="entry headings">
          <span>{{ titles[section] }}</span
          ><span>{{ recommendedLabel }}</span>
          <template v-if="showStats">
            <span>平均名次</span><span>前四率</span><span>登顶率</span><span>样本</span>
          </template>
          <span v-else>说明</span>
        </div>
        <div v-for="(row, i) in visibleRows" :key="row.id + '-' + i" class="entry">
          <div class="name">
            <TftIcon :entity="row" :size="36" :cost="row.cost" />
            <span
              ><strong>{{ row.name }}</strong
              ><small>{{ [costLabel(row), row.category].filter(Boolean).join(' · ') }}</small></span
            >
          </div>
          <div class="units">
            <TftIcon v-for="(entry, n) in row.recommended" :key="n" :entity="entry" :size="27" />
            <span v-if="!row.recommended?.length">—</span>
          </div>
          <template v-if="showStats">
            <strong>{{ row.avg?.toFixed(2) ?? '—' }}</strong>
            <span>{{ percent(row.top4) }}</span>
            <span>{{ percent(row.win) }}</span>
            <span>{{ row.count?.toLocaleString() ?? '—' }}</span>
          </template>
          <p v-else>{{ row.description || '—' }}</p>
        </div>
      </section>
      <footer class="glass-panel">
        <span>{{ total }} 条 · 第 {{ page }} / {{ pages }} 页</span>
        <div v-if="pages > 1" class="tabs">
          <button :disabled="page <= 1" @click="turn(-1)">上一页</button>
          <button :disabled="page >= pages" @click="turn(1)">下一页</button>
        </div>
      </footer>
    </template>
    <div class="sources">
      <button @click="openSource">来源 · {{ sources[source] }} ↗</button>
      <button v-if="section === 'comps'" @click="openGuide">DataTFT 一图流 ↗</button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue';
import { useRoute } from 'vue-router';
import { useMessage } from 'naive-ui';
import type {
  TftComposition,
  TftPage,
  TftRanking,
  TftSection,
  TftSource,
  TftStats,
} from '@lol-assistant/shared';
import { EmptyState, ErrorDisplay, LoadingSpinner } from '@/components/common';
import PageHeader from '@/components/common/PageHeader.vue';
import TftIcon from '@/components/tft/TftIcon.vue';
import TftDetail from '@/components/tft/TftDetail.vue';

const route = useRoute();
const message = useMessage();
const root = ref<HTMLElement>();
const section = route.path.split('/')[2] as TftSection;
const sources = {
  opgg: 'OP.GG',
  picks: 'OP.GG · 王者精选',
  tactics: 'Tactics.Tools',
  qq: '腾讯 · 云顶图鉴',
};
const titles = {
  comps: '阵容',
  heroes: '英雄',
  items: '装备',
  traits: '羁绊',
  augments: '强化符文',
};
const choices: TftSource[] =
  section === 'comps'
    ? ['opgg', 'picks', 'tactics']
    : section === 'augments'
      ? ['opgg', 'qq']
      : ['opgg', 'tactics', 'qq'];
const key = 'tft-source-' + section;
const saved = localStorage.getItem(key) as TftSource;
const source = ref<TftSource>(choices.includes(saved) ? saved : 'opgg');
const data = shallowRef<TftPage | null>(null);
const loading = ref(false);
const query = ref('');
const filter = ref('');
const sort = ref<'' | keyof TftStats>('');
const page = ref(1);
const selected = ref('');
const pageSize = section === 'comps' ? 12 : 18;
const showStats = computed(
  () => source.value !== 'qq' && source.value !== 'picks' && section !== 'augments',
);
const hasCount = computed(() =>
  [...(data.value?.comps ?? []), ...(data.value?.rankings ?? [])].some((x) => x.count != null),
);
const subtitle = computed(() => {
  const d = data.value;
  const hint =
    source.value === 'picks'
      ? '分级站位、装备与强化推荐'
      : section === 'comps'
        ? '展开阵容查看站位与出装'
        : '';
  return [d?.version, d?.scope, hint].filter(Boolean).join(' · ');
});
const placeholder = computed(() =>
  source.value === 'picks'
    ? '搜索阵容、核心弈子或装备'
    : section === 'comps'
      ? '搜索阵容、弈子、羁绊或装备'
      : section === 'augments'
        ? '搜索强化名称或效果'
        : '搜索' + titles[section] + '或关联资料',
);
const recommendedLabel = computed(() =>
  section === 'traits'
    ? '相关弈子'
    : section === 'heroes'
      ? source.value === 'qq'
        ? '所属羁绊'
        : '推荐装备'
      : source.value === 'qq'
        ? '合成配方'
        : '适用英雄',
);
const costLabel = (row: TftRanking) => (row.cost ? row.cost + ' 费' : '');
const category = (row: TftRanking) => (section === 'heroes' ? costLabel(row) : row.category || '');
const filters = computed(() =>
  [...new Set(data.value?.rankings.map(category).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b, 'zh', { numeric: true }),
  ),
);
const percent = (n?: number) => (n == null ? '—' : n.toFixed(1) + '%');
function strategy(c: TftComposition) {
  const samples =
    c.count && c.count >= 10000 ? (c.count / 10000).toFixed(1) + '万' : c.count?.toLocaleString();
  return [
    c.level ? c.level + ' 级' + (c.reroll ? '追三' : '') : '',
    c.difficulty,
    samples ? samples + ' 场' : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

function ranked<T extends TftStats>(rows: T[]) {
  const k = sort.value;
  if (!k) return rows;
  const dir = k === 'avg' ? 1 : -1;
  return rows.sort((a, b) => ((a[k] ?? dir * Infinity) - (b[k] ?? dir * Infinity)) * dir);
}
const match = (fields: Array<string | undefined>) =>
  !query.value || fields.join(' ').toLowerCase().includes(query.value.toLowerCase());
const comps = computed(() =>
  ranked(
    (data.value?.comps ?? []).filter((c) =>
      match([
        c.name,
        ...c.units.flatMap((u) => [u.name, ...u.items.map((x) => x.name)]),
        ...(c.traits?.map((x) => x.name) ?? []),
      ]),
    ),
  ),
);
const rows = computed(() =>
  ranked(
    (data.value?.rankings ?? []).filter(
      (r) =>
        (!filter.value || filter.value === category(r)) &&
        match([r.name, r.description, r.category, ...(r.recommended?.map((x) => x.name) ?? [])]),
    ),
  ),
);
const total = computed(() => comps.value.length + rows.value.length);
const pages = computed(() => Math.ceil(total.value / pageSize));
const visibleComps = computed(() =>
  comps.value.slice((page.value - 1) * pageSize, page.value * pageSize),
);
const visibleRows = computed(() =>
  rows.value.slice((page.value - 1) * pageSize, page.value * pageSize),
);
function toggle(id: string, event: MouseEvent) {
  selected.value = selected.value === id ? '' : id;
  if (selected.value) {
    const button = event.currentTarget as HTMLElement;
    requestAnimationFrame(() => button.scrollIntoView({ block: 'start' }));
  }
}
function turn(diff: number) {
  page.value += diff;
  selected.value = '';
  root.value?.scrollIntoView({ block: 'start' });
}
let request = 0;
async function load(refresh = false) {
  const seq = ++request;
  selected.value = '';
  page.value = 1;
  data.value = null;
  loading.value = true;
  try {
    const result = await window.electronAPI.tft.getPage(source.value, section, refresh);
    if (seq === request) data.value = result;
  } catch {
    /* 页面保留重试和来源切换 */
  } finally {
    if (seq === request) loading.value = false;
  }
}
async function openSource() {
  await window.electronAPI.tft
    .openSource(source.value, section)
    .catch(() => message.error('无法打开来源网站'));
}
async function openGuide() {
  await window.electronAPI.tft.openGuide().catch(() => message.error('无法打开 DataTFT'));
}
watch([query, filter, sort], () => {
  page.value = 1;
  selected.value = '';
});
watch(
  source,
  () => {
    localStorage.setItem(key, source.value);
    filter.value = '';
    sort.value = '';
    query.value = '';
    void load();
  },
  { immediate: true },
);
</script>

<style scoped>
.tft-data {
  font-size: 13px;
  font-variant-numeric: tabular-nums;
}
.tools,
.picker,
.refresh,
.tabs,
.name,
.units,
.stats,
footer,
.sources {
  display: flex;
  align-items: center;
  gap: 10px;
}
.tools {
  padding: 12px 14px;
  flex-wrap: wrap;
}
.tools,
.notice {
  margin-bottom: 16px;
}
.picker {
  font-weight: 600;
}
button,
input,
select {
  color: var(--color-text-primary);
  font-size: inherit;
}
select,
input,
.refresh {
  border-radius: 10px;
  height: 34px;
  border: 1px solid var(--color-border-light);
  background: var(--color-filter-bg);
  padding-inline: 12px;
}
input {
  flex: 1 1 190px;
}
input::placeholder {
  color: var(--color-text-tertiary);
}
button {
  background: transparent;
  border: 0;
}
button:disabled {
  opacity: 0.5;
}
.refresh,
.tabs button,
.sources button {
  font-weight: 600;
}
.tabs {
  gap: 4px;
}
.tabs button {
  padding: 8px 12px;
  border-radius: 9px;
  background: var(--color-bg-tertiary);
}
.refresh:hover,
.tabs button:hover {
  background: var(--color-bg-option);
}
.tabs button[aria-pressed='true'] {
  color: var(--color-filter-on-active);
  background: var(--color-filter-active);
}
.composition-list,
.rankings {
  overflow: clip;
}
article + article,
.entry + .entry {
  border-top: 1px solid var(--color-border);
}
article.selected {
  background: var(--color-bg-readable);
}
.summary {
  width: 100%;
  text-align: left;
  display: grid;
  align-items: center;
  grid-template-columns: minmax(168px, 1fr) minmax(245px, 2.1fr) auto 16px;
  padding: 17px;
  gap: 16px;
  scroll-margin-top: 12px;
}
.summary:hover,
.entry:hover {
  background-color: var(--color-bg-hover);
}
.summary:focus-visible {
  outline-offset: -3px;
}
.name {
  overflow-wrap: anywhere;
  line-height: 1.45;
}
.name strong {
  font-size: 14px;
}
.tier {
  display: grid;
  place-items: center;
  flex: none;
  width: 30px;
  height: 30px;
  border-radius: 10px;
  background: var(--color-accent-soft);
  color: var(--color-text-primary);
  font-size: 15px;
}
.tier[data-tier='S'],
.tier[data-tier='OP'] {
  background: #f8cf83;
  color: #573710;
}
.tier[data-tier='A'] {
  background: #d3c2ff;
  color: #4d338a;
}
small {
  display: block;
  color: var(--color-text-secondary);
  font-size: 12px;
  font-weight: 500;
}
.name small:not(:empty) {
  margin-top: 4px;
}
.units {
  flex-wrap: wrap;
  gap: 5px;
}
.unit {
  position: relative;
}
.carry {
  position: absolute;
  top: -7px;
  right: -3px;
  font-size: 13px;
  color: #ffdb70;
  text-shadow:
    0 1px 3px #432807,
    0 0 2px #432807;
}
.stats {
  text-align: center;
  gap: 12px;
  font-size: 15px;
  font-weight: 650;
}
.stats span {
  min-width: 49px;
}
.stats small {
  margin-bottom: 4px;
}
.stats span:last-child {
  color: var(--color-highlight-text);
}
.guide,
.caret {
  color: var(--color-accent);
  font-weight: 600;
}
.selected .caret {
  transform: rotate(180deg);
}
.entry {
  display: grid;
  grid-template-columns: minmax(136px, 1.3fr) minmax(140px, 1.5fr) repeat(
      3,
      minmax(52px, 0.7fr)
    ) minmax(72px, 0.85fr);
  align-items: center;
  gap: 10px;
  padding: 13px 18px;
  text-align: right;
}
.entry > :nth-child(-n + 2),
.entry p {
  text-align: left;
}
.entry p,
.augment p {
  line-height: 1.75;
  white-space: pre-line;
  overflow-wrap: anywhere;
  color: var(--color-text-secondary);
}
.dictionary .entry {
  grid-template-columns: minmax(130px, 1fr) minmax(120px, 1fr) 2.4fr;
}
.headings {
  background: var(--color-bg-nested);
  font-size: 12px;
  font-weight: 600;
}
.augments {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(275px, 100%), 1fr));
  gap: 14px;
}
.augment {
  padding: 17px;
}
.augment .tier {
  margin-left: auto;
}
.augment p {
  margin-top: 10px;
}
footer,
.notice {
  margin-top: 14px;
  padding: 10px 16px;
  justify-content: space-between;
}
.sources {
  justify-content: center;
  margin-top: 14px;
  gap: 18px;
}
.sources button {
  color: var(--color-text-secondary);
  font-size: 12px;
  padding: 6px 10px;
  background: var(--color-filter-bg);
  border-radius: 9px;
}
@container workspace (max-width:850px) {
  .summary {
    padding: 14px;
    gap: 10px;
    grid-template-columns: minmax(182px, 1fr) 1.8fr auto 16px;
  }
  .summary .unit :deep(.tft-icon) {
    width: 29px !important;
    height: 29px !important;
  }
  .summary .units {
    gap: 4px;
  }
  .summary .name {
    gap: 6px;
  }
  .summary .name small {
    font-size: 11px;
  }
  .stats {
    gap: 6px;
  }
  .entry {
    padding: 12px;
  }
}
@container workspace (max-width:690px) {
  .summary {
    grid-template-columns: 1fr auto 16px;
  }
  .summary .units {
    grid-column: 1/-1;
    grid-row: 2;
  }
  .entry {
    grid-template-columns: minmax(105px, 1fr) 1.1fr repeat(3, 0.65fr) 0.8fr;
    gap: 6px;
  }
}
</style>
