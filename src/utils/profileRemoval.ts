export interface PlayerHistoryEntryLike {
  accountId: number;
}

export interface ProfileRemovalPlan<T extends PlayerHistoryEntryLike = PlayerHistoryEntryLike> {
  /** Historial sin el perfil eliminado. */
  history: T[];
  wasActive: boolean;
  wasOwn: boolean;
  /**
   * Cuenta a la que pasar si se eliminó la activa: la propia si sigue
   * existiendo, si no el perfil más reciente que quede, si no null
   * (la app vuelve a Buscar). Si no era la activa, es la activa actual.
   */
  nextAccountId: number | null;
}

/**
 * Plan puro de eliminar un perfil guardado. Solo toca la lista local:
 * no borra nada en Steam/OpenDota. Eliminar el perfil propio también
 * lo desmarca como propio para no resucitarlo como cuenta principal.
 */
export function planProfileRemoval<T extends PlayerHistoryEntryLike>(
  history: T[],
  removeId: number,
  activeId: number | null,
  ownId: number | null
): ProfileRemovalPlan<T> {
  const nextHistory = history.filter((h) => h.accountId !== removeId);
  const wasActive = activeId === removeId;
  const wasOwn = ownId === removeId;
  let nextAccountId: number | null = activeId;
  if (wasActive) {
    if (ownId && !wasOwn) nextAccountId = ownId;
    else nextAccountId = nextHistory[0]?.accountId ?? null;
  }
  return { history: nextHistory, wasActive, wasOwn, nextAccountId };
}
