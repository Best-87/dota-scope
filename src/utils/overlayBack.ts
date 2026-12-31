/**
 * Atrás (Android) cierra la capa abierta más reciente — Notificaciones,
 * Más — en vez de salir de la app o mezclar pantallas. Pila LIFO pura,
 * testeable sin Capacitor.
 */
export type OverlayClose = () => void;

const stack: OverlayClose[] = [];

export function registerOverlayClose(close: OverlayClose): () => void {
  stack.push(close);
  return () => {
    const i = stack.lastIndexOf(close);
    if (i >= 0) stack.splice(i, 1);
  };
}

/** Cierra la capa superior si hay alguna. true = atrás consumido. */
export function handleOverlayBack(): boolean {
  const top = stack[stack.length - 1];
  if (!top) return false;
  top();
  return true;
}

export function overlayBackDepth(): number {
  return stack.length;
}
