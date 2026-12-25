<template>
  <div class="item-build glass-panel">
    <header class="item-header">
      <h3>出装推荐</h3>
      <n-select
        v-if="itemBuilds.length > 1"
        class="item-selector"
        aria-label="切换核心出装"
        size="small"
        :value="buildIndex"
        :options="buildOptions"
        :consistent-menu-width="false"
        @update:value="$emit('select', $event)"
      />
    </header>

    <p v-if="!currentBuild && !groups.length" class="item-empty">暂无出装数据</p>
    <div v-else class="item-content">
      <template v-if="currentBuild">
        <div class="early-items">
          <div class="starting">
            <span>出门装</span>
            <BuildItem
              v-for="(id, index) in currentBuild.startingItems"
              :key="`${id}-${index}`"
              :item-id="id"
              :name="itemName(id)"
            />
            <span v-if="!currentBuild.startingItems.length">—</span>
          </div>
          <div v-if="currentBuild.boots" class="boots">
            <span>鞋子</span>
            <BuildItem
              :key="currentBuild.boots"
              :item-id="currentBuild.boots"
              :name="itemName(currentBuild.boots)"
              show-name
            />
          </div>
        </div>

        <section>
          <h4>核心装备</h4>
          <div class="core">
            <div
              v-for="(id, index) in currentBuild.items"
              :key="`${id}-${index}`"
              class="core-item"
            >
              <BuildItem :item-id="id" :name="itemName(id)" show-name />
            </div>
            <span v-if="!currentBuild.items.length">—</span>
          </div>
          <div class="stats">
            <span
              >胜率 <strong>{{ percent(currentBuild.winRate) }}</strong></span
            >
            <span
              >登场率 <b>{{ percent(currentBuild.pickRate) }}</b></span
            >
            <span v-if="currentBuild.sampleSize > 0">
              样本 <b>{{ currentBuild.sampleSize.toLocaleString('zh-CN') }} 场</b>
            </span>
          </div>
        </section>
      </template>

      <section v-if="groups.length" class="later">
        <div class="later-heading">
          <h4>后续备选</h4>
          <span>
            {{ groups.some((g) => g.slot !== 'other') ? '各位置独立统计' : '未提供购买顺序' }}
            · 胜率{{ hasSamples ? ' / 场次' : hasPickRates ? ' / 登场率' : '' }}
          </span>
        </div>
        <div v-for="group in groups" :key="group.slot" class="later-row">
          <span>{{ group.slot === 'other' ? '其他' : `第 ${group.slot} 件` }}</span>
          <div class="candidates">
            <BuildItem
              v-for="option in group.options"
              :key="option.itemId"
              :item-id="option.itemId"
              :name="itemName(option.itemId)"
              :caption="percent(option.winRate)"
              :note="
                hasSamples
                  ? sampleLabel(option.sampleSize)
                  : hasPickRates
                    ? percent(option.pickRate)
                    : undefined
              "
              :details="itemDetails(option)"
            />
          </div>
        </div>
      </section>
      <p v-else class="item-note">当前方案暂无其他装备推荐</p>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { NSelect } from 'naive-ui';
import { getItemNameById, type ItemBuild, type LaterItemGroup } from '@lol-assistant/shared';
import BuildItem from './BuildItem.vue';

const props = withDefaults(
  defineProps<{
    itemBuilds: ItemBuild[];
    selectedIndex?: number;
    laterItems?: LaterItemGroup[];
  }>(),
  { selectedIndex: 0, laterItems: () => [] },
);
defineEmits<{ select: [index: number] }>();

const buildIndex = computed(() => Math.min(props.selectedIndex, props.itemBuilds.length - 1));
const currentBuild = computed(() => props.itemBuilds[buildIndex.value]);
const buildOptions = computed(() =>
  props.itemBuilds.map((build, value) => ({
    value,
    label: `${build.items.map(itemName).join(' › ') || build.name} · ${percent(build.winRate)}`,
  })),
);

const groups = computed(() => {
  const build = currentBuild.value;
  const owned = new Set(build ? [...build.items, ...build.startingItems, build.boots] : []);
  return props.laterItems
    .map(({ slot, options }) => ({
      slot,
      options: options.filter(({ itemId }) => !owned.has(itemId)),
    }))
    .filter((group) => group.options.length);
});
const hasPickRates = computed(() =>
  groups.value.some((group) => group.options.some((item) => item.pickRate != null)),
);
const hasSamples = computed(() =>
  groups.value.some((group) => group.options.some((item) => item.sampleSize != null)),
);

function sampleLabel(value?: number): string {
  if (value == null) return '—';
  return value >= 10000
    ? `${(value / 10000).toFixed(1)}万场`
    : `${value.toLocaleString('zh-CN')} 场`;
}

function itemName(id: number): string {
  const name = getItemNameById(id);
  return name && name !== 'Unknown' ? name : `装备 #${id}`;
}

function percent(value?: number): string {
  if (value == null || !Number.isFinite(value)) return '—';
  if (value > 0 && value < 0.0001) return '<0.01%';
  return `${(value * 100).toFixed(value > 0 && value < 0.01 ? 2 : 1)}%`;
}

function itemDetails(item: LaterItemGroup['options'][number]): string {
  return [
    item.pickRate != null && `登场率 ${percent(item.pickRate)}`,
    item.winRate != null && `胜率 ${percent(item.winRate)}`,
    item.sampleSize != null && `样本 ${item.sampleSize.toLocaleString('zh-CN')} 场`,
  ]
    .filter(Boolean)
    .join(' · ');
}
</script>

<style scoped>
.item-build {
  overflow: hidden;
  container-type: inline-size;
}
.item-header,
.later-heading,
.early-items {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
}
.item-header {
  padding: 10px var(--space-4);
  min-height: 50px;
  border-bottom: 1px solid var(--color-border-light);
}
.item-header h3 {
  font-size: var(--text-md);
  font-weight: var(--font-semibold);
  flex-shrink: 0;
}
.item-selector {
  min-width: 0;
  max-width: 330px;
}
.item-empty,
.item-note {
  padding: var(--space-4);
  text-align: center;
  color: var(--color-text-secondary);
  font-size: var(--text-sm);
}
.item-content {
  display: flex;
  flex-direction: column;
  padding: var(--space-3) var(--space-4) var(--space-4);
  gap: var(--space-3);
  font-size: var(--text-xs);
}
.early-items,
.later-heading,
.starting,
.stats {
  flex-wrap: wrap;
}
.starting,
.boots {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  --item-direction: row;
}
.starting > span,
.boots > span,
.later-row > span {
  color: var(--color-text-secondary);
  white-space: nowrap;
}
.boots {
  --item-border: var(--color-accent);
}
.item-content h4 {
  color: var(--color-text-primary);
  font-size: var(--text-sm);
  font-weight: var(--font-semibold);
}
.core {
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: minmax(0, 1fr);
  align-items: start;
  margin: 8px 0;
  gap: 14px;
  --item-size: 42px;
  --item-border: var(--color-gold);
}
.core-item {
  position: relative;
  min-width: 0;
}
.core-item + .core-item::before {
  content: '›';
  position: absolute;
  left: -7px;
  transform: translateX(-50%);
  line-height: var(--item-size);
  color: var(--color-text-tertiary);
  font-size: 20px;
}
.stats {
  display: flex;
  align-items: center;
  justify-content: space-evenly;
  gap: 4px 10px;
  padding: 8px;
  font-variant-numeric: tabular-nums;
  background-color: var(--color-bg-secondary);
  border-radius: var(--radius-md);
}
.stats strong {
  color: var(--color-win-text);
}
.later {
  display: grid;
  gap: 8px;
  border-top: 1px solid var(--color-border-light);
  padding-top: 10px;
}
.later-heading {
  gap: 4px 8px;
  color: var(--color-text-secondary);
}
.later-row {
  display: grid;
  grid-template-columns: 46px minmax(0, 1fr);
  align-items: center;
  gap: 6px;
}
.candidates {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 8px 4px;
  --item-size: 34px;
}
@container (max-width: 350px) {
  .candidates {
    grid-template-columns: repeat(auto-fit, minmax(46px, 1fr));
  }
  .item-header,
  .item-content {
    padding-inline: 10px;
  }
}
</style>
