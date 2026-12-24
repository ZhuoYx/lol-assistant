import { createRouter, createMemoryHistory, type RouteRecordRaw } from 'vue-router';

export const tftMenu = [
  {
    path: '/tft/comps',
    label: '阵容推荐',
    icon: 'M3 4h7v7H3zM14 4h7v7h-7zM3 15h7v5H3zM14 15h7v5h-7z',
  },
  {
    path: '/tft/heroes',
    label: '英雄数据',
    icon: 'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21v-2a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v2',
  },
  { path: '/tft/items', label: '装备排行', icon: 'M3 21l6-6m-4-3 7 7m-5-5L17 4l4-1-1 5-10 9' },
  { path: '/tft/augments', label: '强化符文', icon: 'M12 2l9 5v10l-9 5-9-5V7zM12 7l4 5-4 5-4-5z' },
  {
    path: '/tft/traits',
    label: '羁绊排行',
    icon: 'M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-2 2m3 6a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l2-2',
  },
  {
    path: '/tft/builder',
    label: '阵容模拟器',
    icon: 'M3 7l9-5 9 5-9 5zM3 12l9 5 9-5M3 17l9 5 9-5',
  },
  { path: '/tft/account', label: '云顶战绩', icon: 'M5 20V10m7 10V4m7 16v-7' },
] as const;

const routes: RouteRecordRaw[] = [
  ...tftMenu.map(({ path, label }) => ({
    path,
    meta: { title: label },
    component:
      path === '/tft/builder'
        ? () => import('@/views/TftBuilder.vue')
        : path === '/tft/account'
          ? () => import('@/views/TftAccount.vue')
          : () => import('@/views/TftData.vue'),
  })),
  {
    path: '/',
    name: 'Home',
    component: () => import('@/views/Home.vue'),
    meta: { title: '首页', icon: 'home' },
  },
  {
    path: '/match-history',
    name: 'MatchHistory',
    component: () => import('@/views/MatchHistory.vue'),
    meta: { title: '战绩', icon: 'match' },
  },
  {
    path: '/live-game',
    name: 'LiveGame',
    component: () => import('@/views/LiveGame.vue'),
    meta: { title: '对局分析', icon: 'live' },
  },
  {
    path: '/draft-assistant',
    name: 'DraftAssistant',
    component: () => import('@/views/DraftAssistant.vue'),
    meta: { title: '选人助手', icon: 'draft' },
  },
  {
    path: '/rune-builder',
    name: 'RuneBuilder',
    component: () => import('@/views/RuneBuilder.vue'),
    meta: { title: '符文出装', icon: 'rune' },
  },
  {
    path: '/champion-ranking',
    name: 'ChampionRanking',
    component: () => import('@/views/ChampionRanking.vue'),
    meta: { title: '英雄排名', icon: 'ranking' },
  },
  {
    path: '/mayhem-augments',
    name: 'MayhemAugments',
    component: () => import('@/views/MayhemAugments.vue'),
    meta: { title: '海克斯推荐', icon: 'rune' },
  },
  {
    path: '/settings',
    name: 'Settings',
    component: () => import('@/views/Settings.vue'),
    meta: { title: '设置', icon: 'settings' },
  },
  {
    path: '/welcome',
    name: 'Welcome',
    component: () => import('@/views/Welcome.vue'),
    meta: { title: '欢迎', hideInMenu: true },
  },
];

const router = createRouter({
  history: createMemoryHistory(),
  routes,
});

export default router;
export { routes };
