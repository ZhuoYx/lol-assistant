<template>
  <section class="draft-builds" aria-label="本局符文出装">
    <div class="build-tools glass-panel">
      <div class="roles" role="group" aria-label="推荐分路">
        <button
          v-for="(label, lane) in lanes"
          :key="lane"
          :aria-pressed="currentRole === lane"
          :disabled="loading || applying"
          @click="load(lane)"
        >
          {{ label }}
        </button>
      </div>
      <span
        >{{ isAram ? '峡谷分路数据，仅供大乱斗参考' : sourceLabel
        }}{{ buildConfig?.patch ? ' · v' + buildConfig.patch : '' }}</span
      >
    </div>
    <LoadingSpinner v-if="loading" centered text="正在获取本局英雄的符文与出装…" />
    <div v-else-if="error || !buildConfig" class="build-message glass-panel" role="status">
      {{ error || '暂无推荐，请切换分路' }}
      <button @click="load(currentRole)">重试</button>
    </div>
    <div v-else class="draft-columns">
      <RuneDisplay
        :rune-builds="buildConfig.runeBuilds"
        :target-rune="targetRune"
        :applying="applying"
        :apply-success="applySuccess"
        :apply-error="applyError"
        @apply="applyRune"
      />
      <ItemBuildDisplay
        :item-builds="buildConfig.itemBuilds"
        :later-items="buildConfig.laterItems"
        :selected-index="selectedItemIndex"
        @select="selectItem"
      />
    </div>
  </section>
</template>

<script setup lang="ts">
import { watch } from 'vue';
import type { ChampionDataSource } from '@lol-assistant/shared';
import { LoadingSpinner } from '@/components/common';
import RuneDisplay from '@/components/rune/RuneDisplay.vue';
import ItemBuildDisplay from '@/components/rune/ItemBuildDisplay.vue';
import { useRuneBuilder } from '@/composables/useRuneBuilder';

// 父组件按本局英雄、分路重建，切源时保留手动选择的分路。
const props = defineProps<{
  championId: number;
  role?: string;
  visible: boolean;
  isAram: boolean;
  source: ChampionDataSource;
}>();
const lanes = { top: '上单', jungle: '打野', mid: '中单', adc: 'ADC', support: '辅助' };
const {
  buildConfig,
  currentRole,
  loading,
  error,
  applying,
  applySuccess,
  targetRune,
  applyError,
  fetchBuilds,
  clearChampion,
  applyRune,
  selectedItemIndex,
  selectItem,
  sourceLabel,
} = useRuneBuilder();

function load(role?: string) {
  currentRole.value = role || '';
  void fetchBuilds(props.championId, role || undefined);
}

watch(
  () => [props.visible, props.source] as const,
  ([visible, source], previous) => {
    if (previous && previous[1] !== source) clearChampion();
    if (visible && !buildConfig.value && !loading.value) load(currentRole.value || props.role);
  },
  { immediate: true },
);
</script>

<style scoped>
.draft-builds,
.draft-columns {
  display: grid;
  gap: 16px;
  grid-template-columns: minmax(0, 1fr);
}
.draft-columns {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}
.build-tools,
.roles,
.build-message {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.build-message,
.build-tools {
  justify-content: space-between;
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
  padding: 12px 16px;
}
button {
  padding: 6px 12px;
  border: 1px solid var(--color-border-light);
  border-radius: 8px;
  background: var(--color-bg-secondary);
  color: var(--color-text-primary);
  font-weight: 600;
  cursor: pointer;
}
button[aria-pressed='true'],
.build-message button {
  background: var(--color-filter-active);
  color: var(--color-filter-on-active);
}
button:disabled {
  cursor: wait;
}
@container workspace (max-width: 900px) {
  .draft-columns {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
