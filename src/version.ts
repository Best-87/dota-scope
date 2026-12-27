/** Versión visible de la app. Mantener en sync con package.json y CHANGELOG.md. */
export const APP_VERSION = '1.8.20';
export const APP_CHANGELOG: string[] = [
  'Roles corregidos en Picks y Meta: Silencer e Invoker ya no salen Carry; se muestra la posición real que juegas (Mid, Offlane, Pos 4/5).',
  'Perfil con más espacio: la recomendación ya no ocupa una tarjeta, llega solo como notificación diaria.',
  'Picks de Hoy y Pool Personal reorganizados en una tarjeta: selector en móvil, dos columnas en PC.',
  'Recomendación diaria: un aviso al día a la hora que elijas en la campana, solo si hay algo útil (héroe caliente o racha a evitar). Tócalo para ver tus Picks.',
  'Notificaciones de partida con perfil, héroe, K/D/A, resultado y horario, también con la app abierta.',
  'Campana más limpia: fuera el aviso de batería Samsung del panel de notificaciones.',
  'El sonido elegido del teléfono ahora sí se guarda y suena también con la app cerrada (requiere APK nueva).',
  'Elige tu sonido de notificación favorito del teléfono desde la campana (requiere APK nueva).',
  'Nuevo sonido de notificación, una marimba suave, y sin tarjeta duplicada de parseo en la partida.',
  'Guía breve en la campana para que Samsung no retrase los avisos con la app cerrada.',
  'Notificaciones con la app cerrada vía Steam: nombre del perfil, héroe, KDA, resultado y horario de la partida.',
  'Sin notificaciones duplicadas: una misma partida parseada avisa una sola vez.',
  'Cada notificación ahora dice el nombre del perfil del que está avisando.',
  'Si parseas una partida a mano, te avisamos al terminar, aunque sea antigua o cambies de pantalla.',
  'El servidor de notificaciones ya no se bloquea con OpenDota y avisa con la app cerrada.',
  'Varios perfiles registrados conviven: cada notificación dice de qué jugador es.',
  'Las partidas del evento Circo ya no cuentan en tus estadísticas y se etiquetan en el historial.',
  'Ya no llegan avisos de partidas antiguas; solo eventos nuevos de las últimas 24 horas.',
  'Las tarjetas de los mejores del mundo ahora muestran la foto real de cada jugador.',
  'La campana propia de DotaScope también suena en PC, con interruptor de sonido en los filtros de alertas.',
];
