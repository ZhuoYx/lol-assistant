import { ref, shallowRef } from 'vue';
import type { TftCatalog, TftComposition } from '@lol-assistant/shared';

const catalog = shallowRef<TftCatalog | null>(null);
const loading = ref(false);
const error = ref('');
let updated = 0;
let request: Promise<void> | undefined;
let pendingBoard: TftComposition | null = null;

function load(refresh: boolean) {
  if (request) return request;
  loading.value = true;
  error.value = '';
  request = window.electronAPI.tft
    .getCatalog(refresh)
    .then((data) => {
      catalog.value = data;
      updated = Date.now();
    })
    .catch(() => {
      error.value = '暂时无法获取腾讯云顶资料，请稍后重试';
    })
    .finally(() => {
      request = undefined;
      loading.value = false;
    });
  return request;
}

export function useTftCatalog() {
  if (!catalog.value || Date.now() - updated > 30 * 60_000) void load(false);
  return { catalog, loading, error, reload: () => load(true) };
}

export function prepareTftImport(comp: TftComposition) {
  pendingBoard = comp;
}

export function takeTftImport() {
  const next = pendingBoard;
  pendingBoard = null;
  return next;
}
