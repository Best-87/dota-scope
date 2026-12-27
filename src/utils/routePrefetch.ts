const routeLoaders: Record<string, () => Promise<unknown>> = {
  heroes: () => import('../pages/HeroesPage'), analysis: () => import('../pages/AnalysisPage'),
  hub: () => import('../pages/HubPage'), items: () => import('../pages/ItemsDatabasePage'),
  draft: () => import('../pages/DraftPage'), meta: () => import('../pages/MetaPage'),
  guides: () => import('../pages/GuidesPage'), encyclopedia: () => import('../pages/HeroEncyclopediaPage'),
};
const prefetched = new Set<string>();
export function prefetchRoute(path: string) {
  const key = Object.keys(routeLoaders).find((k) => path.includes(k));
  if (!key || prefetched.has(key)) return;
  if ((navigator as any).connection?.saveData) return;
  prefetched.add(key); void routeLoaders[key]().catch(() => prefetched.delete(key));
}

