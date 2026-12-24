<template>
  <div class="board" :class="{ editable }" aria-label="阵容站位">
    <component
      :is="editable ? 'button' : 'div'"
      v-for="(unit, index) in board"
      :key="index"
      class="slot"
      :class="{ occupied: unit, selected: selected === index, target: target === index }"
      :style="{
        '--cost': costColor(unit?.cost),
        left: (((index % 7) + (Math.floor(index / 7) % 2) * 0.5) * 100) / 7.5 + '%',
        top: (Math.floor(index / 7) * 300) / 13 + '%',
      }"
      :aria-pressed="editable ? selected === index : undefined"
      :title="label(unit, index)"
      :draggable="!!(editable && unit)"
      @click="editable && emit('select', index)"
      @keydown.delete.prevent="editable && unit && emit('remove', index)"
      @contextmenu.prevent="editable && unit && emit('remove', index)"
      @dragstart="editable && unit && emit('pick', index)"
      @dragend="endDrag"
      @dragover.prevent="editable && (target = index)"
      @dragleave="target = null"
      @drop.prevent="drop(index)"
    >
      <span class="hex">
        <template v-if="unit">
          <TftIcon :entity="unit" class="portrait" />
          <span v-if="unit.stars && unit.stars > 1" class="stars">{{
            '★'.repeat(Math.min(unit.stars, 4))
          }}</span>
          <span v-if="unit.items.length" class="gear">
            <TftIcon
              v-for="(item, n) in unit.items.slice(0, 3)"
              :key="n"
              :entity="item"
              class="item"
            />
          </span>
        </template>
        <span v-else-if="editable" class="plus">+</span>
      </span>
    </component>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import type { TftUnit } from '@lol-assistant/shared';
import TftIcon from './TftIcon.vue';
import { arrangeUnits, costColor } from './BuilderModel';

const props = defineProps<{ units: TftUnit[]; editable?: boolean; selected?: number | null }>();
const emit = defineEmits<{
  select: [index: number];
  remove: [index: number];
  pick: [index: number];
  place: [index: number];
  release: [];
}>();

const board = computed(() => arrangeUnits(props.units));
const target = ref<number | null>(null);

function label(unit: TftUnit | null, index: number) {
  const position = `第 ${Math.floor(index / 7) + 1} 排，第 ${(index % 7) + 1} 格`;
  if (!unit) return props.editable ? position : undefined;
  return [unit.name, ...unit.items.map((item) => item.name), position].join(' · ');
}

function endDrag() {
  target.value = null;
  if (props.editable) emit('release');
}

function drop(index: number) {
  if (props.editable) emit('place', index);
  endDrag();
}
</script>

<style scoped>
.board {
  --shape: polygon(50% 0, 100% 25%, 100% 75%, 50% 100%, 0 75%, 0 25%);
  position: relative;
  container-type: inline-size;
  width: min(620px, 100%);
  aspect-ratio: 2;
  margin-inline: auto;
}
.slot {
  position: absolute;
  width: calc(100% / 7.5);
  height: calc(400% / 13);
  clip-path: var(--shape);
  background: transparent;
  border: none;
  color: var(--color-text-primary);
}
.slot::before,
.hex {
  position: absolute;
  clip-path: var(--shape);
  pointer-events: none;
}
.slot::before {
  content: '';
  inset: 3%;
  background: color-mix(in srgb, var(--color-text-primary) 22%, transparent);
}
.hex {
  inset: calc(3% + 1px);
  display: grid;
  place-items: center;
  background: color-mix(in srgb, var(--color-bg-option) 78%, var(--color-accent-soft));
}
.editable .occupied {
  cursor: grab;
}
.occupied::before {
  background: var(--cost);
}
.occupied .hex {
  inset: calc(3% + 2px);
}
.portrait,
.item {
  width: 100% !important;
  height: 100% !important;
  border-radius: 0 !important;
}
.portrait {
  position: absolute;
  inset: 0;
}
.gear,
.stars {
  position: absolute;
  display: flex;
  gap: 1px;
  justify-content: center;
}
.stars {
  top: 10%;
  font-size: 2.1cqw;
  color: #ffdf72;
  text-shadow:
    0 1px 3px #10131c,
    0 0 3px #10131c;
}
.gear {
  bottom: 17%;
  width: 100%;
  height: 22%;
}
.gear .item {
  width: auto !important;
  aspect-ratio: 1;
  border-radius: 3px !important;
  box-shadow: 0 0 0 1px #182338;
}
.plus {
  font-size: 3.8cqw;
  color: var(--color-accent);
  opacity: 0.35;
}
.editable .slot:is(:hover, :focus-visible, .selected, .target)::before {
  background: var(--color-accent);
}
.editable .slot:is(:hover, :focus-visible, .selected, .target) .plus {
  opacity: 1;
}
.selected .hex,
.target .hex {
  inset: calc(3% + 4px);
  background: var(--color-bg-option);
}
.selected.occupied .hex {
  filter: brightness(1.15);
}
.target::before {
  background: var(--color-success) !important;
}
</style>
