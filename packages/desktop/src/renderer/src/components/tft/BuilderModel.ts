import type { TftCatalog, TftEntity, TftUnit } from '@lol-assistant/shared';

export const CELL_COUNT = 28;

export function validCell(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < CELL_COUNT;
}

// 先保留有准确站位的弈子，再将站位缺失或冲突的弈子放到空位。
export function arrangeUnits(units: TftUnit[]) {
  const board = Array<TftUnit | null>(CELL_COUNT).fill(null);
  const pending: TftUnit[] = [];
  for (const unit of units) {
    if (validCell(unit.cell) && !board[unit.cell]) board[unit.cell] = unit;
    else pending.push(unit);
  }
  for (const unit of pending) {
    const cell = board.indexOf(null);
    if (cell < 0) break;
    board[cell] = { ...unit, cell };
  }
  return board;
}

export function costColor(cost?: number) {
  return ['#8b99b1', '#8b99b1', '#34b584', '#4599ed', '#bb6feb', '#edb94e'][cost ?? 0] ?? '#ee738a';
}

// 存档仅记录站位和资源标识，图标、羁绊等资料随词典更新。
type SavedUnit = Pick<TftUnit, 'id' | 'cell' | 'stars'> & { items: string[] };

export function serializeUnits(units: TftUnit[]) {
  return JSON.stringify(
    units.map(({ id, cell, stars, items }) => ({
      id,
      cell,
      stars,
      items: items.map((item) => item.id),
    })),
  );
}

export function readUnits(raw: string, catalog: TftCatalog): TftUnit[] {
  const saved: SavedUnit[] = JSON.parse(raw);
  if (!Array.isArray(saved)) return [];
  const occupied = new Set<number>();
  const pieces = [...catalog.heroes, ...(catalog.tokens ?? [])];
  const itemsById = new Map(catalog.items.map((item) => [item.id.toLowerCase(), item]));
  return saved.slice(0, CELL_COUNT).flatMap((unit) => {
    if (typeof unit?.id !== 'string') return [];
    const { id, cell, stars, items } = unit;
    const hero = pieces.find((entry) => entry.id.toLowerCase() === id.toLowerCase());
    if (!hero || !validCell(cell) || occupied.has(cell) || !Array.isArray(items)) return [];
    occupied.add(cell);
    return [
      {
        ...hero,
        cell,
        stars: typeof stars === 'number' && [1, 2, 3, 4].includes(stars) ? stars : 1,
        items: items
          .slice(0, 3)
          .flatMap((key) =>
            typeof key === 'string' ? (itemsById.get(key.toLowerCase()) ?? []) : [],
          ),
      },
    ];
  });
}

function matchEntry<T extends TftEntity>(entry: TftEntity, choices: T[]) {
  return (
    choices.find((candidate) => candidate.id.toLowerCase() === entry.id.toLowerCase()) ??
    choices.find((candidate) => candidate.name === entry.name)
  );
}

export function importUnits(units: TftUnit[], catalog: TftCatalog) {
  let skipped = 0;
  const pieces = [...catalog.heroes, ...(catalog.tokens ?? [])];
  const placed = arrangeUnits(units).flatMap((unit) => {
    if (!unit) return [];
    const hero = matchEntry(unit, pieces);
    if (!hero) {
      skipped++;
      return [];
    }
    const items = unit.items.slice(0, 3).flatMap((item) => matchEntry(item, catalog.items) ?? []);
    skipped += unit.items.length - items.length;
    return [{ ...hero, items, cell: unit.cell, stars: unit.stars }];
  });
  return { placed, skipped };
}

export function countTraits(units: TftUnit[], catalog: TftCatalog) {
  const heroes = new Map(catalog.heroes.map((hero) => [hero.id, hero]));
  const emblems = new Map(catalog.items.map((item) => [item.id, item.traitId]));
  const unique = new Map<string, Map<string, number>>();
  for (const unit of units) {
    if (unit.cost === 0) continue;
    const innate = heroes.get(unit.id)?.traits ?? [];
    const extra = unit.items.map((item) => emblems.get(item.id));
    for (const id of [...innate, ...extra]) {
      if (!id) continue;
      const members = unique.get(id) ?? new Map<string, number>();
      members.set(unit.id, Math.max(members.get(unit.id) ?? 1, unit.stars ?? 1));
      unique.set(id, members);
    }
  }
  return catalog.traits
    .flatMap((trait) => {
      const members = unique.get(trait.id);
      if (!members) return [];
      const count = trait.byStars
        ? [...members.values()].reduce((sum, stars) => sum + stars, 0)
        : members.size;
      const active = trait.levels.some((level) => level <= count);
      const next = trait.levels.find((level) => level > count);
      return [{ trait, count, active, next }];
    })
    .sort((a, b) => Number(b.active) - Number(a.active) || b.count - a.count);
}
