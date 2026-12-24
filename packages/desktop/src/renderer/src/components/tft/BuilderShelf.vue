<template>
  <section class="glass-panel shelf" aria-label="弈子与装备">
    <div class="modes">
      <button :aria-pressed="!gear" @click="setMode(false)">弈子</button>
      <button :aria-pressed="gear" @click="setMode(true)">装备</button>
    </div>
    <div class="filters">
      <input
        v-model.trim="query"
        :placeholder="gear ? '搜索装备' : '搜索弈子或羁绊'"
        :aria-label="gear ? '搜索装备' : '搜索弈子或羁绊'"
        type="search"
      />
      <select v-if="gear" v-model="category" aria-label="装备类型">
        <option value="">全部类型</option>
        <option v-for="name in categories" :key="name" :value="name">{{ name }}</option>
      </select>
      <select v-else v-model="cost" aria-label="弈子费用">
        <option :value="null">全部费用</option>
        <option v-for="n in costs" :key="n" :value="n">{{ n }} 费</option>
      </select>
    </div>
    <div ref="scroller" class="scroller">
      <div v-if="entries.length" class="entries">
        <button
          v-for="entry in entries"
          :key="entry.id"
          :title="tooltip(entry)"
          draggable="true"
          @click="emit('choose', entry)"
          @dragstart="emit('pick', entry)"
          @dragend="emit('release')"
        >
          <span class="tile">
            <TftIcon :entity="entry" :size="44" :cost="'cost' in entry ? entry.cost : undefined" />
            <b v-if="'cost' in entry" :style="{ borderColor: costColor(entry.cost) }">{{
              entry.cost
            }}</b>
          </span>
          <span class="text-ellipsis">{{ entry.name }}</span>
        </button>
      </div>
      <p v-else>没有匹配的{{ gear ? '装备' : '弈子' }}，请调整筛选条件</p>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { TftCatalog, TftHero, TftItem } from '@lol-assistant/shared';
import TftIcon from './TftIcon.vue';
import { costColor } from './BuilderModel';

const props = defineProps<{ catalog: TftCatalog }>();
const emit = defineEmits<{
  choose: [entry: TftHero | TftItem];
  pick: [entry: TftHero | TftItem];
  release: [];
}>();
const gear = ref(false);
const query = ref('');
const category = ref('');
const cost = ref<number | null>(null);
const scroller = ref<HTMLElement>();
const costs = computed(() =>
  [...new Set(props.catalog.heroes.map((hero) => hero.cost))].sort((a, b) => a - b),
);
const categories = computed(() => [
  ...new Set(props.catalog.items.map((item) => item.category).filter(Boolean)),
]);
const traits = computed(() => new Map(props.catalog.traits.map((trait) => [trait.id, trait.name])));
const entries = computed(() => {
  const search = query.value.toLowerCase();
  if (gear.value) {
    return props.catalog.items.filter(
      (item) =>
        (!category.value || item.category === category.value) &&
        item.name.toLowerCase().includes(search),
    );
  }
  return props.catalog.heroes
    .filter(
      (hero) =>
        (cost.value === null || hero.cost === cost.value) &&
        tooltip(hero).toLowerCase().includes(search),
    )
    .sort((a, b) => a.cost - b.cost || a.name.localeCompare(b.name, 'zh-CN'));
});

watch(entries, () => scroller.value?.scrollTo(0, 0));

function tooltip(entry: TftHero | TftItem) {
  return 'traits' in entry
    ? [entry.name, ...entry.traits.map((id) => traits.value.get(id))].filter(Boolean).join(' · ')
    : [entry.name, entry.description].filter(Boolean).join('\n');
}

function setMode(isGear: boolean) {
  gear.value = isGear;
  query.value = '';
}

defineExpose({ setMode });
</script>

<style scoped>
.shelf {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px;
}
.modes,
.filters {
  display: flex;
  gap: 8px;
}
.modes {
  border-radius: 12px;
  background: var(--color-bg-tertiary);
  padding: 4px;
}
button {
  color: var(--color-text-primary);
  background: none;
  border: none;
  border-radius: 9px;
}
.modes button {
  flex: 1;
  font-weight: 600;
  padding: 6px;
}
button:hover {
  background: var(--color-bg-hover);
}
button[aria-pressed='true'] {
  background: var(--color-accent);
  color: var(--color-on-accent);
}
input,
select {
  background: var(--color-bg-readable);
  color: var(--color-text-primary);
  border: 1px solid var(--color-border);
  padding: 8px 10px;
  border-radius: 9px;
  font-size: var(--text-sm);
}
input {
  flex: 1;
}
input::placeholder {
  color: var(--color-text-tertiary);
}
select {
  max-width: 43%;
}
.scroller {
  height: 0;
  min-height: 300px;
  flex: 1;
  overflow-y: auto;
  scrollbar-gutter: stable;
}
.entries {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(60px, 1fr));
  gap: 4px;
  padding: 4px;
}
.entries button {
  display: flex;
  align-items: center;
  flex-direction: column;
  gap: 4px;
  padding: 5px 0;
  min-width: 0;
  font-size: var(--text-xs);
}
.text-ellipsis {
  max-width: 100%;
}
.tile {
  pointer-events: none;
  position: relative;
}
.tile b {
  position: absolute;
  right: -4px;
  bottom: -2px;
  border: 1px solid;
  background: #14233d;
  color: white;
  border-radius: 6px;
  min-width: 17px;
  font-size: 11px;
  line-height: 15px;
}
p {
  text-align: center;
  color: var(--color-text-tertiary);
  padding: 24px 0;
}
</style>
