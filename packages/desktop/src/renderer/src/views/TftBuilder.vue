<template>
  <div class="page builder">
    <PageHeader title="阵容模拟器" subtitle="点击弈子上场，拖动调整站位，右键移除弈子">
      <template v-if="catalog" #actions>
        <span class="muted">{{ saveStatus }}</span>
        <button :disabled="!history.length" @click="undo">撤销</button>
        <button :disabled="!units.length" @click="commit([], null)">清空棋盘</button>
      </template>
    </PageHeader>
    <LoadingSpinner v-if="loading" text="正在读取赛季资料" centered />
    <ErrorDisplay
      v-else-if="!catalog"
      class="glass-panel"
      title="暂时无法加载模拟器"
      :message="error || '没有可用的赛季资料'"
      retryable
      @retry="reload"
    />
    <div v-else class="workspace">
      <section class="glass-panel lineup">
        <header>
          <h2>阵容站位</h2>
          <span class="muted">{{ population }} 名弈子 · 基础费用 {{ totalCost }} 金币</span>
        </header>
        <BuilderBoard
          :units="units"
          :selected="selected"
          editable
          @select="select"
          @remove="remove"
          @pick="dragged = $event"
          @place="drop"
          @release="dragged = null"
        />
        <div class="editor">
          <template v-if="current">
            <strong class="text-ellipsis">{{ current.name }}</strong>
            <span v-if="current.cost === 0" class="muted">棋盘道具或召唤物</span>
            <select
              v-else
              aria-label="弈子星级"
              :value="current.stars ?? 1"
              @change="edit({ stars: Number(($event.target as HTMLSelectElement).value) })"
            >
              <option v-for="n in 3" :key="n" :value="n">{{ n }} 星</option>
              <option v-if="current.stars === 4" :value="4">4 星</option>
            </select>
            <div v-if="current.cost !== 0" class="equipment">
              <button
                v-for="(item, index) in current.items"
                :key="index"
                :title="'卸下' + item.name"
                @click="unequip(index)"
              >
                <TftIcon :entity="item" :size="30" />
              </button>
              <button
                v-for="n in 3 - current.items.length"
                :key="'empty' + n"
                title="添加装备"
                @click="shelf?.setMode(true)"
              >
                +
              </button>
            </div>
            <button class="remove" @click="remove(selected!)">移除</button>
          </template>
          <span v-else-if="selected !== null">已选中空位，点击弈子放到这里</span>
          <span v-else>选中上场的弈子后，可以调整星级和装备</span>
        </div>
        <header>
          <h2>阵容羁绊</h2>
          <span class="muted">已激活 {{ traits.filter((row) => row.active).length }} 个</span>
        </header>
        <div v-if="traits.length" class="traits">
          <span
            v-for="{ trait, count, active, next } in traits"
            :key="trait.id"
            class="trait"
            :class="{ active }"
            :title="
              [trait.name, trait.levels.join(' / '), trait.description].filter(Boolean).join(' · ')
            "
          >
            <TftIcon :entity="trait" :size="20" />
            {{ trait.name }}
            <b>{{ count }}{{ next ? ' / ' + next : '' }}{{ trait.byStars ? ' 星' : '' }}</b>
          </span>
        </div>
        <p v-else class="muted">上场后显示羁绊进度，同名弈子只计一次</p>
      </section>
      <BuilderShelf
        ref="shelf"
        :catalog="catalog"
        @choose="choose"
        @pick="dragged = $event"
        @release="dragged = null"
      />
    </div>
    <footer v-if="catalog" class="muted">
      {{ catalog.season }} · {{ catalog.version }} · 资料来自腾讯《云顶之弈》{{
        catalog.stale ? '（本地缓存）' : ''
      }}
    </footer>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue';
import { useMessage } from 'naive-ui';
import type { TftHero, TftItem, TftUnit } from '@lol-assistant/shared';
import PageHeader from '@/components/common/PageHeader.vue';
import LoadingSpinner from '@/components/common/LoadingSpinner.vue';
import ErrorDisplay from '@/components/common/ErrorDisplay.vue';
import BuilderBoard from '@/components/tft/BuilderBoard.vue';
import BuilderShelf from '@/components/tft/BuilderShelf.vue';
import TftIcon from '@/components/tft/TftIcon.vue';
import {
  arrangeUnits,
  countTraits,
  importUnits,
  readUnits,
  serializeUnits,
  validCell,
} from '@/components/tft/BuilderModel';
import { takeTftImport, useTftCatalog } from '@/composables/useTft';

const { catalog, loading, error, reload } = useTftCatalog();
const message = useMessage();
const shelf = ref<InstanceType<typeof BuilderShelf>>();
const selected = ref<number | null>(null);
const dragged = shallowRef<number | TftHero | TftItem | null>(null);
const units = shallowRef<TftUnit[]>([]);
const history = shallowRef<TftUnit[][]>([]);
const current = computed(() => units.value.find((unit) => unit.cell === selected.value));
const traits = computed(() => (catalog.value ? countTraits(units.value, catalog.value) : []));
const totalCost = computed(() => units.value.reduce((sum, unit) => sum + (unit.cost ?? 0), 0));
const population = computed(() => units.value.filter((unit) => unit.cost !== 0).length);
const saveStatus = ref('');
const key = computed(() => 'lol-assistant-tft-board:' + catalog.value?.season);

watch(
  [catalog, loading],
  ([data, busy]) => {
    if (!data || busy) return;
    history.value = [];
    selected.value = null;
    try {
      units.value = readUnits(localStorage.getItem(key.value) ?? '[]', data);
      saveStatus.value = units.value.length ? '已恢复本地阵容' : '自动保存到本地';
    } catch {
      units.value = [];
      saveStatus.value = '未能读取本地阵容';
    }
    const comp = takeTftImport();
    if (!comp) return;
    const { placed, skipped } = importUnits(comp.units, data);
    if (!placed.length) {
      message.warning('该阵容与当前赛季的弈子资料不匹配，已保留原阵容');
      return;
    }
    commit(placed, placed[0].cell ?? null);
    const inferred =
      comp.units.some((unit) => !validCell(unit.cell)) ||
      new Set(comp.units.map((unit) => unit.cell)).size !== comp.units.length;
    const notes = [
      `已导入「${comp.name}」`,
      skipped ? `跳过 ${skipped} 项未匹配的弈子或装备` : '',
      inferred ? '未提供的站位已自动补齐，请手动调整' : '',
    ];
    message.info(notes.filter(Boolean).join('，'));
  },
  { immediate: true },
);

function save() {
  try {
    localStorage.setItem(key.value, serializeUnits(units.value));
    saveStatus.value = '已保存到本地';
  } catch {
    saveStatus.value = '本地保存失败';
  }
}

function commit(next: TftUnit[], cell: number | null) {
  history.value = [...history.value.slice(-19), units.value];
  units.value = next;
  selected.value = cell;
  save();
}

function undo() {
  const previous = history.value.at(-1);
  if (!previous) return;
  history.value = history.value.slice(0, -1);
  units.value = previous;
  selected.value = null;
  save();
}

function edit(patch: Pick<Partial<TftUnit>, 'stars' | 'items'>) {
  commit(
    units.value.map((unit) => (unit === current.value ? { ...unit, ...patch } : unit)),
    selected.value,
  );
}

function unequip(index: number) {
  if (current.value) edit({ items: current.value.items.filter((_, i) => i !== index) });
}

function remove(cell: number) {
  commit(
    units.value.filter((unit) => unit.cell !== cell),
    selected.value === cell ? null : selected.value,
  );
}

function select(cell: number) {
  if (current.value && !units.value.some((unit) => unit.cell === cell)) {
    move(selected.value!, cell);
  } else {
    selected.value = selected.value === cell ? null : cell;
  }
}

function move(from: number, to: number) {
  if (from === to) return;
  const next = units.value.map((unit) => {
    if (unit.cell === from) return { ...unit, cell: to };
    if (unit.cell === to) return { ...unit, cell: from };
    return unit;
  });
  commit(next, to);
}

function choose(entry: TftHero | TftItem, target?: number) {
  if ('cost' in entry) {
    const board = arrangeUnits(units.value);
    const slot = target ?? (current.value ? null : selected.value) ?? board.indexOf(null);
    if (!validCell(slot)) return message.info('棋盘已满');
    if (board[slot]) return message.info('请把弈子拖到空位');
    commit([...units.value, { ...entry, cell: slot, stars: 1, items: [] }], slot);
    return;
  }
  const holder = units.value.find((unit) => unit.cell === (target ?? selected.value));
  if (!holder) return message.info('请先选中棋盘上的弈子');
  if (holder.cost === 0) return message.info('棋盘道具和召唤物无法手动装备');
  if (holder.items.length >= 3) return message.info('装备已满，请先点击已有装备卸下');
  selected.value = holder.cell!;
  edit({ items: [...holder.items, entry] });
}

function drop(cell: number) {
  if (typeof dragged.value === 'number') move(dragged.value, cell);
  else if (dragged.value) choose(dragged.value, cell);
}
</script>

<style scoped>
.workspace {
  display: grid;
  grid-template-columns: minmax(0, 1.55fr) minmax(310px, 1fr);
  gap: 16px;
}
.lineup {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: clamp(14px, 2cqw, 22px);
}
header,
.editor,
.traits,
.trait,
.equipment {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}
header {
  justify-content: space-between;
}
h2 {
  font-size: var(--text-md);
}
.muted {
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
}
button,
select {
  min-height: 32px;
  padding: 5px 12px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  font-size: var(--text-sm);
  color: var(--color-text-primary);
  background: var(--color-bg-readable);
}
button:not(:disabled):hover,
select:hover {
  border-color: var(--color-accent);
}
button:disabled {
  opacity: 0.56;
}
.editor {
  background: var(--color-bg-tertiary);
  padding: 10px 12px;
  min-height: 56px;
  border-radius: 14px;
  font-size: var(--text-sm);
}
.editor strong {
  max-width: 110px;
}
.editor select {
  padding: 4px;
}
.equipment {
  gap: 5px;
}
.equipment button {
  width: 34px;
  height: 34px;
  padding: 1px;
  color: var(--color-accent);
  font-size: 19px;
}
.remove {
  margin-left: auto;
  color: var(--color-lose-text);
}
.trait {
  padding: 5px 9px;
  gap: 5px;
  font-size: var(--text-xs);
  border-radius: 9px;
  background: var(--color-bg-tertiary);
  border: 1px solid var(--color-border);
}
.active {
  background: var(--color-accent-soft);
  border-color: var(--color-accent);
}
.active b {
  color: var(--color-accent-hover);
}
footer {
  margin-top: 14px;
  text-align: right;
}
@container workspace (max-width: 715px) {
  .workspace {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
