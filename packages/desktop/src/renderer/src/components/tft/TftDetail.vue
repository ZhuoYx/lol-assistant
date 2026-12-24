<template>
  <div class="detail">
    <LoadingSpinner v-if="loading" text="正在获取阵容站位…" centered />
    <p v-if="failed" class="hint">暂时无法加载详细站位。<button @click="load">重新获取</button></p>
    <template v-if="!loading && (!failed || source !== 'picks')">
      <div class="toolbar">
        <div class="steps">
          <button :aria-pressed="stage === -1" @click="stage = -1">成型</button>
          <button
            v-for="(s, i) in detail.stages"
            :key="i"
            :aria-pressed="stage === i"
            @click="stage = i"
          >
            {{ s.label }}
          </button>
        </div>
        <div class="actions">
          <button v-if="detail.teamCode && stage === -1" @click="copy">复制阵容代码</button>
          <button class="primary" @click="edit">导入模拟器</button>
        </div>
      </div>
      <div class="layout">
        <div class="board-col">
          <BuilderBoard :units="board" />
          <p v-if="approx" class="hint">
            来源未提供完整站位，按攻击距离估排，实际位置可在模拟器中调整。
          </p>
          <p v-if="step?.note" class="note">{{ step.note }}</p>
        </div>
        <div class="guide">
          <template v-if="stage === -1 && detail.traits?.length">
            <h3>{{ source === 'tactics' ? '弈子所属羁绊' : '成型羁绊' }}</h3>
            <div class="badges">
              <span v-for="trait in detail.traits" :key="trait.id">
                <TftIcon :entity="trait" :size="20" />{{ trait.name }}
              </span>
            </div>
          </template>
          <template v-if="equipped.length">
            <h3>{{ source === 'tactics' ? '常用装备' : '装备推荐' }}</h3>
            <div v-for="(unit, n) in equipped" :key="n" class="line">
              <TftIcon :entity="unit" :size="30" :cost="unit.cost" />
              <strong>{{ unit.name }}</strong>
              <TftIcon v-for="(item, i) in unit.items" :key="i" :entity="item" :size="28" />
            </div>
          </template>
          <template v-else>
            <h3>上场弈子</h3>
            <div class="badges">
              <span v-for="(unit, i) in board" :key="i"
                ><TftIcon :entity="unit" :size="22" />{{ unit.name }}</span
              >
            </div>
          </template>
        </div>
      </div>
      <template v-if="detail.augments?.length">
        <h3>推荐强化符文</h3>
        <div class="badges">
          <span v-for="(aug, i) in detail.augments" :key="i" :title="aug.description">
            <TftIcon :entity="aug" :size="26" />{{ aug.name }}
          </span>
        </div>
      </template>
      <p v-else-if="source === 'opgg'" class="hint">
        热门阵容按对局统计，切换到「王者精选」可查看带强化推荐的攻略。
      </p>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, shallowRef, onMounted } from 'vue';
import { useRouter } from 'vue-router';
import { useMessage } from 'naive-ui';
import type { TftComposition, TftSource } from '@lol-assistant/shared';
import LoadingSpinner from '@/components/common/LoadingSpinner.vue';
import { prepareTftImport, useTftCatalog } from '@/composables/useTft';
import BuilderBoard from './BuilderBoard.vue';
import TftIcon from './TftIcon.vue';
import { validCell } from './BuilderModel';

const props = defineProps<{ comp: TftComposition; source: TftSource }>();
const router = useRouter();
const message = useMessage();
const { catalog } = useTftCatalog();
const detail = shallowRef(props.comp);
const loading = ref(false);
const failed = ref(false);
const stage = ref(-1);
const step = computed(() => detail.value.stages?.[stage.value]);
const units = computed(() => step.value?.units ?? detail.value.units);
const equipped = computed(() => units.value.filter((u) => u.items.length));
const approx = computed(
  () =>
    units.value.some((u) => !validCell(u.cell)) ||
    new Set(units.value.map((u) => u.cell)).size !== units.value.length,
);
const board = computed(() => {
  // 先保留数据源的有效站位，再按攻击距离分配空格。
  const taken = new Set<number>();
  const pieces = units.value.map((u) => {
    const token = !u.icon && catalog.value?.tokens?.find((t) => t.id === u.id);
    const cell = validCell(u.cell) && !taken.has(u.cell) ? u.cell : undefined;
    if (cell != null) taken.add(cell);
    return { ...u, cell, icon: token ? token.icon : u.icon };
  });
  return pieces.map((u) => {
    if (u.cell != null) return u;
    const range = catalog.value?.heroes.find(
      (h) => h.id.toLowerCase() === u.id.toLowerCase() || h.name === u.name,
    )?.range;
    const rows = (range ?? (u.carry ? 4 : 1)) >= 3 ? [3, 2, 1, 0] : [0, 1, 2, 3];
    const cell = rows
      .flatMap((row) => [3, 1, 5, 2, 4, 0, 6].map((x) => row * 7 + x))
      .find((i) => !taken.has(i));
    if (cell != null) taken.add(cell);
    return { ...u, cell };
  });
});

async function load() {
  if (props.source === 'tactics') return;
  loading.value = true;
  failed.value = false;
  try {
    detail.value = await window.electronAPI.tft.getDetail(props.source, props.comp.id);
  } catch {
    failed.value = true;
  } finally {
    loading.value = false;
  }
}
function edit() {
  prepareTftImport({ ...detail.value, units: board.value });
  void router.push('/tft/builder');
}
async function copy() {
  try {
    await navigator.clipboard.writeText(detail.value.teamCode!);
    message.success('已复制阵容代码');
  } catch {
    message.error('复制失败，请检查剪贴板权限');
  }
}
onMounted(load);
</script>

<style scoped>
.detail {
  padding: 0 18px 18px;
}
.toolbar,
.steps,
.actions,
.line,
.badges,
.badges span {
  display: flex;
  align-items: center;
  gap: 7px;
}
.toolbar,
.steps,
.actions,
.badges {
  flex-wrap: wrap;
}
.toolbar {
  justify-content: space-between;
  gap: 12px;
  padding: 12px 0;
  border-top: 1px solid var(--color-border);
}
button,
.badges span {
  padding: 6px 10px;
  border-radius: 9px;
  background: var(--color-bg-tertiary);
  color: var(--color-text-primary);
  border: none;
  font-weight: 600;
}
button[aria-pressed='true'],
button.primary {
  background: var(--color-filter-active);
  color: var(--color-filter-on-active);
}
button:hover {
  box-shadow: 0 0 0 1px var(--color-accent);
}
.layout {
  display: grid;
  grid-template-columns: minmax(0, 1.55fr) minmax(255px, 1fr);
  align-items: start;
  gap: 20px;
}
.board-col {
  background: var(--color-bg-tertiary);
  padding: 12px;
  border-radius: 14px;
}
h3 {
  font-size: 14px;
  margin: 12px 0 8px;
}
.guide h3:first-child {
  margin-top: 0;
}
.line {
  padding: 4px 0;
}
.line strong {
  flex: 1;
}
.badges span {
  font-size: 12px;
  font-weight: 500;
  padding: 4px 7px;
}
.hint,
.note {
  font-size: 12px;
  color: var(--color-text-secondary);
  line-height: 1.7;
  margin-top: 10px;
}
.note {
  font-size: 13px;
  white-space: pre-line;
}
@container workspace (max-width:670px) {
  .layout {
    grid-template-columns: 1fr;
  }
}
</style>
