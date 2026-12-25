<template>
  <n-tooltip :delay="100">
    <template #trigger>
      <span class="build-item" role="img" :aria-label="[name, details].filter(Boolean).join('，')">
        <span class="icon">
          <img
            v-if="!failed"
            v-cached-src="getItemIconUrl(itemId, '16.24.1')"
            alt=""
            @error="failed = true"
          />
          <span v-else>{{ name.slice(0, 2) }}</span>
        </span>
        <span v-if="showName" class="caption">{{ name }}</span>
        <span v-else-if="caption" class="caption">
          <b>{{ caption }}</b>
          <span v-if="note" class="note">{{ note }}</span>
        </span>
      </span>
    </template>
    <strong>{{ name }}</strong>
    <div v-if="details">{{ details }}</div>
  </n-tooltip>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import { NTooltip } from 'naive-ui';
import { getItemIconUrl } from '@lol-assistant/shared';

defineProps<{
  itemId: number;
  name: string;
  showName?: boolean;
  caption?: string;
  note?: string;
  details?: string;
}>();

const failed = ref(false);
</script>

<style scoped>
.build-item {
  display: flex;
  align-items: center;
  flex-direction: var(--item-direction, column);
  min-width: 0;
  gap: 4px;
  font-size: var(--text-xs);
  line-height: 1.35;
  cursor: help;
}
.icon {
  flex-shrink: 0;
  display: grid;
  place-items: center;
  width: var(--item-size, 32px);
  aspect-ratio: 1;
  border: 1px solid var(--item-border, var(--color-border));
  border-radius: 9px;
  overflow: hidden;
  background-color: var(--color-bg-tertiary);
}
.build-item:hover .icon {
  border-color: var(--color-accent);
}
.icon img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.caption {
  text-align: center;
  max-width: 100%;
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  font-variant-numeric: tabular-nums;
}
.note {
  display: block;
  font-size: 11px;
  color: var(--color-text-secondary);
}
</style>
