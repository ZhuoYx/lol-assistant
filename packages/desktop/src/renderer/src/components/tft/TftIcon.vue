<template>
  <span class="tft-icon" :style="style" :title="title" :aria-label="entity.name">
    <img
      v-if="url && !failed"
      :key="url"
      v-cached-src="url"
      alt=""
      draggable="false"
      @error="failed = true"
    />
    <template v-else>{{ entity.name.slice(0, 1) }}</template>
  </span>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { isTftIconUrl, type TftEntity } from '@lol-assistant/shared';
import { costColor } from './BuilderModel';

const props = withDefaults(defineProps<{ entity: TftEntity; size?: number; cost?: number }>(), {
  size: 36,
  cost: 0,
});
const url = computed(() => (isTftIconUrl(props.entity.icon) ? props.entity.icon : ''));
const failed = ref(false);
watch(url, () => {
  failed.value = false;
});
const title = computed(() =>
  [props.entity.name, props.entity.description].filter(Boolean).join('\n'),
);
const style = computed(() => ({
  width: props.size + 'px',
  height: props.size + 'px',
  borderRadius: Math.min(10, props.size / 4) + 'px',
  fontSize: Math.max(10, props.size * 0.44) + 'px',
  border: props.cost ? '2px solid ' + costColor(props.cost) : undefined,
}));
</script>

<style scoped>
.tft-icon {
  display: inline-grid;
  place-items: center;
  flex-shrink: 0;
  overflow: hidden;
  color: #fff;
  font-weight: 650;
  background: #29344d;
  vertical-align: middle;
  box-shadow: 0 1px 3px #0d172744;
}
img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  min-height: 0;
  pointer-events: none;
}
</style>
