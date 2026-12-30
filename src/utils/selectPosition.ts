export interface SelectPanelPosition {
  left: number;
  top?: number;
  bottom?: number;
  width: number;
}

export interface AnchorRect {
  left: number;
  top: number;
  bottom: number;
  width: number;
}

/**
 * Posición del panel desplegable en coordenadas de viewport.
 * El panel se renderiza en un portal a document.body con position:fixed,
 * así que estas coordenadas son las reales en pantalla: ningún ancestro
 * con transform/backdrop-filter puede desplazarlo (bug Battle Report:
 * el panel del selector "60d" flotaba ~40px bajo su botón).
 */
export function computeSelectPanelPosition(
  rect: AnchorRect,
  viewport: { width: number; height: number },
  optionCount: number,
): SelectPanelPosition {
  const width = Math.min(Math.max(rect.width, 190), viewport.width - 16);
  const left = Math.min(Math.max(8, rect.left), Math.max(8, viewport.width - width - 8));
  const below = viewport.height - rect.bottom;
  const estH = Math.min(optionCount * 44 + 12, 320);
  // Abre hacia abajo si cabe; si no, hacia arriba cuando arriba hay más
  // sitio. Siempre pegado al botón (6px de separación).
  if (below >= estH + 12 || below >= rect.top) {
    return { left, top: rect.bottom + 6, width };
  }
  return { left, bottom: viewport.height - rect.top + 6, width };
}
