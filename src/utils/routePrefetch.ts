// Prefetch de rutas lazy al tocar/hover en un enlace: el chunk llega
// antes del tap completo y el apartado abre sin espera. Incluye las
// pestañas del Perfil (Historial/Battle Report/Análisis), que antes no
// se precargaban y eran la navegación más usada.
const routeLoaders: Record<string, () => Promise<unknown>> = {
  history: () => import('../components/profile/ProfileHistoryTab'),
  battlereport: () => Promise.all([
    import('../components/profile/BattleReportTab'),
    import('../components/profile/ProfileHistoryTab'),
  ]),
  analysis: () => Promise.all([
    import('../pages/AnalysisPage'),
    import('../components/profile/ProfileHistoryTab'),
  ]),
  heroes: () => import('../pages/HeroesPage'),
  hub: () => import('../pages/HubPage'),
  items: () => import('../pages/ItemsDatabasePage'),
  draft: () => import('../pages/DraftPage'),
  meta: () => import('../pages/MetaPage'),
  guides: () => import('../pages/GuidesPage'),
  encyclopedia: () => import('../pages/HeroEncyclopediaPage'),
  legend: () => import('../pages/LegendPage'),
  search: () => import('../pages/SearchPage'),
  match: () => import('../pages/MatchPage'),
};
const prefetched = new Set<string>();
export function prefetchRoute(path: string) {
  const tab = /[?&]tab=([a-z]+)/.exec(path)?.[1];
  const key = (tab && routeLoaders[tab]) ? tab
    : Object.keys(routeLoaders).find((k) => path.includes(k));
  if (!key || prefetched.has(key)) return;
  if ((navigator as any).connection?.saveData) return;
  prefetched.add(key); void routeLoaders[key]().catch(() => prefetched.delete(key));
}
