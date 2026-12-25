<template>
  <div class="skill-order-card glass-panel">
    <div class="skill-header">
      <h3 class="section-title">技能加点</h3>
      <span v-if="hint" class="skill-hint">{{ hint }}</span>
    </div>

    <div v-if="skillPriority.length === 0 && !order.length" class="skill-empty">
      <span class="empty-text">暂无技能数据</span>
    </div>

    <div v-else class="skill-content">
      <!-- Priority order: big visual display -->
      <div v-if="skillPriority.length > 0" class="skill-priority">
        <template v-for="(skill, idx) in skillPriority.slice(0, 3)" :key="idx">
          <div class="skill-badge" :class="skillColorClass(skill)">
            <span class="skill-letter">{{ skill }}</span>
            <span class="skill-rank">{{ idx === 0 ? '主' : idx === 1 ? '副' : '三' }}</span>
          </div>
          <svg
            v-if="idx < Math.min(skillPriority.length - 1, 2)"
            class="priority-arrow"
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <polyline points="9 18 15 12 9 6" />
          </svg>
        </template>
      </div>

      <div v-if="order.length" class="skill-table-wrap">
        <div class="skill-table" :style="{ '--levels': order.length }">
          <!-- Level header row -->
          <div class="table-row level-row">
            <div class="table-cell label-cell">Lv</div>
            <div
              v-for="lv in order.length"
              :key="lv"
              class="table-cell level-cell"
              :class="{ inferred: lv > skillOrder.length }"
            >
              {{ lv }}
            </div>
          </div>
          <!-- Skill rows Q, W, E, R -->
          <div
            v-for="skillKey in ['Q', 'W', 'E', 'R']"
            :key="skillKey"
            class="table-row"
            :class="skillColorClass(skillKey)"
          >
            <div class="table-cell label-cell skill-label" :class="skillColorClass(skillKey)">
              {{ skillKey }}
            </div>
            <div
              v-for="(key, index) in order"
              :key="index"
              class="table-cell"
              :class="{
                'active-cell': key === skillKey,
                inferred: index >= skillOrder.length,
              }"
            >
              <span v-if="key === skillKey" class="cell-dot" />
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { resolveSkillOrder } from './skillOrder';

const props = withDefaults(
  defineProps<{
    championId: number;
    skillOrder: string[];
    skillPriority: string[];
  }>(),
  {
    skillOrder: () => [],
    skillPriority: () => [],
  },
);

const order = computed(() => resolveSkillOrder(props.championId, props.skillOrder));
const hint = computed(() => {
  const length = order.value.length;
  if (!length) return props.skillPriority.length ? '来源仅提供技能优先级' : '';
  if (length > props.skillOrder.length) return '1–15 级来自数据源 · 16–18 级按技能上限推算';
  return length < 18 ? `仅有前 ${length} 级加点数据` : '1–18 级推荐顺序';
});

function skillColorClass(skill: string): string {
  switch (skill.toUpperCase()) {
    case 'Q':
      return 'skill-q';
    case 'W':
      return 'skill-w';
    case 'E':
      return 'skill-e';
    case 'R':
      return 'skill-r';
    default:
      return '';
  }
}
</script>

<style scoped>
.skill-order-card {
  overflow: hidden;
}

.skill-header {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  align-items: center;
  justify-content: space-between;
  padding: var(--space-4) var(--space-5);
  border-bottom: 1px solid var(--color-border-light);
}

.section-title {
  font-size: var(--text-md);
  font-weight: var(--font-semibold);
  color: var(--color-text-primary);
  letter-spacing: -0.2px;
}

.skill-hint {
  font-size: var(--text-xs);
  color: var(--color-text-secondary);
  letter-spacing: 0.3px;
}

.skill-empty {
  padding: var(--space-8) var(--space-5);
  text-align: center;
}

.empty-text {
  font-size: var(--text-sm);
  color: var(--color-text-placeholder);
}

.skill-content {
  padding: var(--space-4) var(--space-5) var(--space-5);
}

/* Priority display */
.skill-priority {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-2);
}

.skill-priority + .skill-table-wrap {
  margin-top: var(--space-4);
}

.skill-badge {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  width: 56px;
  height: 60px;
  flex: 0 0 56px;
  padding: var(--space-2);
  border-radius: var(--radius-lg);
}

.skill-letter {
  font-size: var(--text-xl);
  font-weight: var(--font-bold);
  font-family: var(--font-mono);
  line-height: 1;
}

.skill-rank {
  font-size: 9px;
  font-weight: var(--font-medium);
  opacity: 0.7;
}

.priority-arrow {
  color: var(--color-text-placeholder);
  flex-shrink: 0;
}

/* Skill colors for badges */
.skill-badge.skill-q {
  background-color: rgba(59, 130, 246, 0.1);
  color: #3b82f6;
}
.skill-badge.skill-w {
  background-color: rgba(34, 197, 94, 0.1);
  color: #22c55e;
}
.skill-badge.skill-e {
  background-color: rgba(168, 85, 247, 0.1);
  color: #a855f7;
}
.skill-badge.skill-r {
  background-color: rgba(245, 158, 11, 0.1);
  color: #f59e0b;
}

/* ─── Full skill order table ─── */
.skill-table-wrap {
  overflow-x: auto;
  -webkit-overflow-scrolling: touch;
}

.skill-table {
  display: grid;
  grid-template-columns: 32px repeat(var(--levels), minmax(26px, 1fr));
  gap: 1px;
  min-width: calc(32px + 27px * var(--levels));
  background-color: var(--color-border-light);
  border-radius: var(--radius-md);
  overflow: hidden;
}

.table-row {
  display: contents;
}

.table-cell {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 28px;
  font-size: 10px;
  font-family: var(--font-mono);
  background-color: var(--color-bg-card);
  color: var(--color-text-tertiary);
  min-width: 0;
}

.label-cell {
  font-weight: var(--font-bold);
  font-size: 11px;
  background-color: var(--color-bg-secondary);
}

.level-cell {
  background-color: var(--color-bg-secondary);
  font-weight: var(--font-medium);
}

.level-cell.inferred {
  background: var(--color-accent-soft);
  color: var(--color-accent);
  font-weight: var(--font-bold);
}

.skill-label {
  font-weight: var(--font-bold);
}

.skill-label.skill-q {
  color: #3b82f6;
}
.skill-label.skill-w {
  color: #22c55e;
}
.skill-label.skill-e {
  color: #a855f7;
}
.skill-label.skill-r {
  color: #f59e0b;
}

/* Active cell (skill point allocated at this level) */
.active-cell {
  position: relative;
}

.skill-q .active-cell {
  background-color: rgba(59, 130, 246, 0.12);
}
.skill-w .active-cell {
  background-color: rgba(34, 197, 94, 0.12);
}
.skill-e .active-cell {
  background-color: rgba(168, 85, 247, 0.12);
}
.skill-r .active-cell {
  background-color: rgba(245, 158, 11, 0.12);
}

.cell-dot {
  width: 8px;
  height: 8px;
  border-radius: var(--radius-full);
  flex-shrink: 0;
}

.inferred .cell-dot {
  width: 10px;
  height: 10px;
  mask-image: radial-gradient(circle, transparent 35%, black 42%);
}

.skill-q .cell-dot {
  background-color: #3b82f6;
}
.skill-w .cell-dot {
  background-color: #22c55e;
}
.skill-e .cell-dot {
  background-color: #a855f7;
}
.skill-r .cell-dot {
  background-color: #f59e0b;
}
</style>
