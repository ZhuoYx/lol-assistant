<template>
  <section class="rune-display glass-panel" aria-label="符文推荐">
    <header class="rune-header">
      <h3>符文推荐</h3>
      <span v-if="runeBuilds.length">{{ runeBuilds.length }} 套 · 胜率从高到低</span>
    </header>

    <div v-if="!runeBuilds.length" class="rune-empty">暂无符文数据</div>
    <ol v-else class="rune-list" tabindex="0" aria-label="按胜率排序的符文方案">
      <li
        v-for="(rune, index) in runeBuilds"
        :key="index"
        class="rune-row"
        :class="{ applied: targetRune === rune && applySuccess }"
      >
        <div class="row-top">
          <div class="rune-stats">
            <span
              >胜率 <strong>{{ formatPercent(rune.winRate) }}</strong></span
            >
            <span
              >使用率 <b>{{ formatPercent(rune.pickRate) }}</b></span
            >
            <span v-if="rune.sampleSize > 0" :class="{ limited: rune.sampleSize < 100 }"
              >{{ rune.sampleSize.toLocaleString('zh-CN') }} 场{{
                rune.sampleSize < 100 ? ' · 样本少' : ''
              }}</span
            >
          </div>
          <button
            type="button"
            class="apply-btn"
            :aria-label="`应用第 ${index + 1} 套符文，${rune.name}`"
            :title="`应用到客户端 · ${rune.name}`"
            :disabled="applying || (targetRune === rune && applySuccess)"
            @click="$emit('apply', rune)"
          >
            <template v-if="targetRune === rune && applying">应用中</template>
            <template v-else-if="targetRune === rune && applySuccess">已应用</template>
            <template v-else>应用</template>
          </button>
        </div>
        <div class="rune-groups">
          <div v-for="group in groups(rune)" :key="group.label" class="rune-group">
            <div class="group-name" :title="group.label">
              <img
                v-if="group.tree"
                v-cached-src="getRuneTreeIconUrl(group.tree)"
                alt=""
                width="15"
                height="15"
              />
              <span>{{ group.label }}</span>
            </div>
            <div class="perks">
              <span
                v-for="(id, i) in group.ids"
                :key="`${id}-${i}`"
                class="perk"
                :class="{ keystone: group.primary && i === 0, shard: !group.tree }"
                :title="getPerkName(id)"
              >
                <img
                  v-if="getPerkIconUrl(id) && !missingIcons.has(id)"
                  v-cached-src="getPerkIconUrl(id)"
                  :alt="getPerkName(id)"
                  @error="missingIcons.add(id)"
                />
                <span v-else>{{ getPerkName(id).slice(0, 1) }}</span>
              </span>
            </div>
          </div>
        </div>
        <p v-if="targetRune === rune && applyError" role="alert" class="apply-error">
          {{ applyError }}
        </p>
      </li>
    </ol>
  </section>
</template>

<script setup lang="ts">
import { reactive } from 'vue';
import type { RuneBuild } from '@lol-assistant/shared';
import {
  getPerkIconUrl,
  getPerkName,
  getRuneTreeIconUrl,
  getRuneTreeName,
} from '@lol-assistant/shared';

defineProps<{
  runeBuilds: RuneBuild[];
  targetRune: RuneBuild | null;
  applying: boolean;
  applySuccess: boolean;
  applyError: string | null;
}>();

defineEmits<{ (e: 'apply', rune: RuneBuild): void }>();

const missingIcons = reactive(new Set<number>());

function groups(rune: RuneBuild) {
  return [
    {
      label: `${getRuneTreeName(rune.primaryTree)} · ${getPerkName(rune.primaryPerks[0])}`,
      tree: rune.primaryTree,
      ids: rune.primaryPerks,
      primary: true,
    },
    {
      label: getRuneTreeName(rune.secondaryTree),
      tree: rune.secondaryTree,
      ids: rune.secondaryPerks,
    },
    { label: '属性碎片', ids: rune.statShards },
  ];
}

function formatPercent(value: number): string {
  const pct = value > 1 ? value : value * 100;
  if (pct > 0 && pct < 0.01) return '<0.01%';
  return `${pct.toFixed(pct > 0 && pct < 1 ? 2 : 1)}%`;
}
</script>

<style scoped>
.rune-display {
  container-type: inline-size;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  font-size: 12px;
  color: var(--color-text-secondary);
}
.rune-header,
.row-top,
.rune-stats,
.group-name,
.perks {
  display: flex;
  align-items: center;
}
.rune-header,
.row-top {
  justify-content: space-between;
  gap: 8px;
}
.rune-header {
  min-height: 50px;
  padding: 10px 16px;
  border-bottom: 1px solid var(--color-border-light);
}
.rune-header h3 {
  color: var(--color-text-primary);
  font-size: var(--text-md);
  font-weight: var(--font-semibold);
}
.rune-empty {
  display: grid;
  place-items: center;
  flex: 1;
  padding: 40px;
}
.rune-list {
  flex: 1 1 0;
  min-height: 360px;
  margin: 0;
  padding: 0;
  list-style: none;
  overflow-y: auto;
  scrollbar-gutter: stable;
}
.rune-row {
  padding: 13px 14px 15px 16px;
  border-bottom: 1px solid var(--color-border-light);
}
.rune-row:last-child {
  border: 0;
}
.rune-row:hover,
.rune-row:focus-within {
  background: var(--color-bg-hover);
}
.rune-row.applied {
  background: var(--color-accent-soft);
}
.rune-stats {
  flex-wrap: wrap;
  gap: 2px clamp(8px, 3cqi, 20px);
  font-variant-numeric: tabular-nums;
}
.rune-stats strong {
  color: var(--color-filter-active);
  font-size: 16px;
}
.rune-stats b {
  color: var(--color-text-primary);
  font-weight: 600;
}
.limited {
  color: var(--color-warning);
}
.apply-btn {
  flex: none;
  min-width: 56px;
  height: 27px;
  padding: 0 10px;
  border: 0;
  border-radius: 8px;
  background: var(--color-filter-active);
  color: var(--color-filter-on-active);
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}
.apply-btn:hover:not(:disabled) {
  filter: brightness(1.08);
}
.apply-btn:disabled {
  cursor: default;
  background: var(--color-bg-tertiary);
  color: var(--color-text-secondary);
}
.applied .apply-btn {
  color: var(--color-success-text);
}
.apply-btn:focus-visible,
.rune-list:focus-visible {
  outline: 2px solid var(--color-filter-active);
  outline-offset: -2px;
}
.rune-groups {
  display: grid;
  grid-template-columns: minmax(0, 1.8fr) minmax(0, 1fr) minmax(0, 1.14fr);
  margin-top: 6px;
}
.rune-group + .rune-group {
  padding-left: clamp(6px, 3cqi, 18px);
  border-left: 1px solid var(--color-border-light);
}
.group-name {
  gap: 5px;
  color: var(--color-text-primary);
  font-size: 13px;
  font-weight: 600;
  line-height: 19px;
}
.group-name span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.group-name img {
  flex: none;
}
.rune-group:last-child .group-name {
  color: var(--color-text-secondary);
  font-weight: 500;
}
.perks {
  --size: clamp(19px, 6.4cqi, 30px);
  min-height: calc(var(--size) + 5px);
  margin-top: 5px;
  gap: clamp(3px, 1.25cqi, 9px);
}
.perk {
  display: grid;
  place-items: center;
  width: var(--size);
  aspect-ratio: 1;
  border-radius: 50%;
  background: #182033;
  color: white;
  box-shadow: 0 0 0 1px var(--color-border-light);
}
.perk img {
  width: 100%;
  height: 100%;
  object-fit: contain;
  border-radius: 50%;
}
.keystone {
  width: calc(var(--size) + 5px);
  box-shadow: 0 0 0 1.5px var(--color-filter-active);
}
.shard {
  width: calc(var(--size) * 0.85);
  background: var(--color-bg-tertiary);
  color: var(--color-text-primary);
}
.apply-error {
  margin: 8px 0 0;
  color: var(--color-error);
}
@container workspace (max-width: 900px) {
  .rune-list {
    flex: auto;
    min-height: 0;
    max-height: 484px;
  }
}
@container (max-width: 395px) {
  .rune-row {
    padding-inline: 10px;
  }
  .group-name {
    font-size: 12px;
  }
  .group-name img {
    display: none;
  }
  .rune-stats {
    font-size: 11px;
    column-gap: 7px;
  }
}
</style>
