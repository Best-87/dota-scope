# Changelog

Todas las versiones de DotaScope y sus cambios. La OTA publica la entrada más reciente en `ota/latest.json` y la app la muestra antes de actualizar.

## 1.8.38 — 2026-12-27

- «Instalar app» instala directamente: un clic abre el diálogo nativo de Chrome, sin ventana de explicación. Causa del fallo: Chrome exige ~30 s de uso + interacción antes de entregar el prompt y el botón mostraba instrucciones si se tocaba antes; además cada botón guardaba su propio prompt y podían quedar eventos muertos. Ahora el prompt es compartido, el clic queda pendiente y el diálogo se abre solo en cuanto Chrome lo ofrece, el service worker se registra desde el primer instante y, si la PWA ya está instalada, el botón dice «App instalada». Las instrucciones solo aparecen en navegadores sin instalación nativa (Safari/Firefox) o si Chrome no ofrece el prompt tras la espera.

## 1.8.37 — 2026-12-27

- Instalación PWA corregida: el aviso de instalación se captura desde el primer instante, botón «Instalar app» visible en PC (barra lateral y cabecera) y en Más en móvil web, con instrucciones según navegador si el prompt nativo aún no aparece; service worker registrado sin esperar a la carga completa.

## 1.8.36 — 2026-12-27

- Paridad PC: Cambios recientes en la barra lateral y en Dota 2 Hub (sin overlay a pantalla completa), nombre del perfil actual visible en la cabecera, elección de sonido de aviso en PC (Marimba/Sistema/Silencio con prueba), panel de notificaciones anclado bajo la campana y avisos flotantes en dorado DotaScope. Picks/Pool, Historial, densidad, recomendación diaria, enlaces de ítems y Fases 2-4 ya eran compartidos.

## 1.8.35 — 2026-12-27

- Fase 4, optimización avanzada: Búsqueda, Battle Report, Historial y Némesis cargan solo cuando los abres (JS inicial 478→407 KB, gzip 145→128 KB), prefetch predictivo al tocar enlaces, restauración de scroll por sección, caché OpenDota acotada y sistema de movimiento/foco dorado con reduced-motion.

## 1.8.34 — 2026-12-27

- Tarjetas de Más más pequeñas, como las de Dota 2 Hub (104px, iconos y espacios compactos): «Cambios recientes» se ve sin bajar tanto.

## 1.8.33 — 2026-12-27

- Fase 3, auditoría y rendimiento: Análisis Pro carga diferido también desde Perfil (JS inicial 536→477 KB, gzip 159,5→144,0 KB), avatares pro solo si faltan en caché, cambiar la query ya no remonta la pantalla, fuentes recortadas con preconnect, imágenes con decoding async, skeleton Dark Fantasy y microinteracciones con reduced-motion.

## 1.8.32 — 2026-12-27

- «Cambios recientes» rediseñado estilo timeline oscuro/dorado: tarjeta de nueva versión (actual → nueva, conteos), versiones expandibles con insignia Instalada, categorías Novedades/Correcciones con mostrar todo/menos, versiones anteriores y botón Actualizar abajo.

## 1.8.31 — 2026-12-27

- Fuera el banner flotante de actualización: el aviso llega solo por la barra de estado y como fila en la lista de NOTIFICACIONES (una sola vez por versión, con el resumen de cambios). Tocar el aviso abre Más directo en «Cambios recientes», donde está el botón Actualizar para decidir cuándo.

## 1.8.30 — 2026-12-27

- Tocar la notificación de actualización (barra de estado o bandeja) abre Más directo en la sección «Cambios recientes», con el banner de actualización para decidir.

## 1.8.29 — 2026-12-27

- «Cambios recientes» queda solo en Más / Centro de Módulos; se quitó el duplicado de Gestionar notificaciones.

## 1.8.28 — 2026-12-27

- Nueva sección «Cambios recientes» en Más y en los ajustes de la campana, con las últimas versiones y qué cambió en cada una.

## 1.8.27 — 2026-12-27

- Los nombres de ítems en consejos y tips del coach (Spirit Vessel, Eye of Skadi, Silver Edge y más) ahora son enlaces dorados que abren la Base de Ítems buscando ese objeto.

## 1.8.26 — 2026-12-27

- Fase 2 de pulido visual Dark Fantasy: cabecera de Perfil más cinematográfica con mayor protagonismo del arte del héroe, Battle Report sin azul decorativo, tarjetas de Mis Héroes más elegantes y unificación de tarjetas, sombras y dorado en las seis secciones. Sin cambios de datos ni funciones.

## 1.8.25 — 2026-12-27

- El apartado Más / Centro de Módulos ahora se abre a pantalla completa en móvil (portal al body), como Dota 2 Hub: título, secciones Principal / Dota 2 Hub / Aprender y Tácticas en tarjetas, misma navegación.
- Interruptores de Gestionar notificaciones más pequeños y elegantes, oscuro/dorado, filas alineadas.

## 1.8.24 — 2026-12-27

- Corregida la campana que no abría nada: el panel fijo quedaba atrapado dentro del header con backdrop-blur; ahora se renderiza en un portal al body, pantalla completa en móvil y panel en PC.

## 1.8.23 — 2026-12-27

- Notificaciones rediseñadas estilo iFood con identidad DotaScope: pantalla completa en móvil, cabecera NOTIFICACIONES con volver, filas con imagen del héroe a la izquierda, título en negrita, cuerpo y tiempo relativo a la derecha, no leídas resaltadas en dorado, toque abre la partida. Gestionar notificaciones por secciones (partidas, recomendaciones, sonido y apariencia) con interruptores dorados; se conservan sonido elegido, densidad y recomendación diaria.

## 1.8.22 — 2026-12-27

- Historial solo con lista de partidas y filtros; rankings/héroes/desglose en Análisis Pro e historial de rango en Battle Report.
- Densidad Compacta/Normal en la campana (Compacta por defecto): letras y espacios más pequeños para que quepa más en pantalla, sin perder tamaño de toque.

## 1.8.21 — 2026-12-27

- Cabecera: el botón de buscar/cambiar jugador muestra la foto pequeña del perfil actual con una lupa; fuera el botón de refrescar (los datos se actualizan solos).

## 1.8.20 — 2026-12-27

- Roles de héroe corregidos en Picks de Hoy y Meta: se muestra la posición real jugada mayoritaria (respaldo: rol principal del héroe), no el atributo Carry/Nuker de OpenDota. Silencer e Invoker jugados mid ahora salen Mid.

## 1.8.19 — 2026-12-27

- Perfil con más espacio: fuera la tarjeta «Recomendación de DotaScope»; la recomendación llega solo como notificación diaria. El análisis completo sigue en Rendimiento por posición.

## 1.8.18 — 2026-12-27

- Picks de Hoy y Pool Personal (30 días) reorganizados en una tarjeta: foto, rol, WR y motivo en Picks; filas compactas con partidas, WR y KDA en el Pool. Selector dorado en móvil, dos columnas en PC.
- Recomendación diaria: una notificación al día a la hora elegida en la campana (defecto 18:00 America/Sao_Paulo), solo con señal útil (héroe caliente ≥65% en 30 días, 3+ derrotas seguidas con un héroe o racha general). Con la app cerrada la manda el servidor por FCM; tocarla abre Picks de Hoy. Se puede apagar en la campana.

## 1.8.17 — 2026-12-27

- Notificaciones de partida y análisis listo, locales y del servidor, siempre con perfil, héroe, K/D/A, resultado y horario (America/Sao_Paulo).

## 1.8.16 — 2026-12-27

- Campana más limpia: fuera el aviso de batería Samsung del panel de notificaciones.

## 1.8.15 — 2026-12-27

- El sonido elegido del teléfono ahora sí se guarda y suena también con la app cerrada (requiere APK nueva).
- Sin avisos duplicados por registros repetidos del mismo teléfono; el servidor limpia los registros muertos.

## 1.8.14 — 2026-12-27

- Selector de sonido de notificación: elige cualquier sonido del teléfono con el selector nativo de Android, o marimba DotaScope, sonido del sistema o silencio, desde la campana. El canal elegido se registra en Firestore para que el push con la app cerrada suene igual (requiere APK nueva y publicar las reglas Firestore actualizadas).

## 1.8.13 — 2026-12-27

- Nuevo sonido de notificación (marimba suave Sol→Do, canal v4; requiere APK nueva para el sonido nativo).
- Partida: fuera la tarjeta duplicada «Partida sin datos avanzados»; queda «Solicitar Parseo Completo».

## 1.8.12 — 2026-12-27

- Campana (APK): guía breve de batería Samsung (Sin restricciones) para avisos con la app cerrada; el push FCM ya entrega sin servicio en primer plano.

## 1.8.11 — 2026-12-27

- Servidor push: Steam Web API (clave gratuita) como fuente principal de partidas nuevas, sin depender del límite por IP de OpenDota; OpenDota queda de respaldo para análisis/rango.
- Cada notificación de partida trae nombre del perfil, héroe, K/D/A, resultado y horario (America/Sao_Paulo).

## 1.8.10 — 2026-12-27

- Sin notificaciones duplicadas: parseo manual, poller y push comparten el mismo aviso por partida.
- Cada notificación contiene el nombre del perfil del que está avisando.

## 1.8.9 — 2026-12-27

- Parseo manual: al terminar llega notificación inmediata, sin restricción de antigüedad, aunque cambies de pantalla o reabras la app.
- Servidor push: una cuenta por chequeo rotando, backoff ante 429 de OpenDota y soporte de clave OPENDOTA_API_KEY; una partida vieja parseada después de registrarse sí avisa.
- Token FCM se refresca al volver a la app para notificar con la app cerrada.

## 1.8.8 — 2026-12-27

- Varios perfiles registrados conviven en el mismo dispositivo (amigos incluidos); cada notificación dice de qué jugador es.
- Las partidas del evento Circo (modo Evento) ya no cuentan en perfil, héroes, historial ni Battle Report; en el historial se etiquetan como «Evento · Circo».

## 1.8.7 — 2026-12-27

- Línea base de notificaciones reforzada por perfil registrado.
- Ya no llegan avisos de partidas antiguas: línea base silenciosa y solo eventos de las últimas 24 horas.
- El servidor limpia registros duplicados o abandonados del mismo dispositivo.

## 1.8.6 — 2026-12-27

- Las tarjetas de los mejores del mundo ahora muestran la foto real de cada jugador, cargada desde OpenDota.

## 1.8.5 — 2026-12-27

- La campana propia de DotaScope ahora también suena en PC cuando llega una notificación con la pestaña abierta.
- Nuevo interruptor de sonido en los filtros de alertas para silenciarla cuando quieras.

## 1.8.4 — 2026-12-27

- PC al día con el móvil: aviso de actualización con versión y cambios también en la web, sin cambiar el diseño de escritorio.
- La versión de DotaScope ahora también se ve en la barra lateral de PC.
- Limpieza visual en PC: filas de pestañas de partida en dorado, sin restos del estilo viejo.

## 1.8.3 — 2026-12-27

- Análisis Pro y Battle Report: solo el selector dorado, sin la fila vieja de botones duplicada.
- Notificaciones: el servidor puede enviar un push de prueba al dispositivo registrado para verificar la entrega.

## 1.8.2 — 2026-12-27

- Battle Report y Análisis Pro ahora usan el selector dorado semitransparente, igual que Historial y las partidas.
- Notificaciones reparadas: canal nuevo con sonido propio, entrega inmediata sin depender de alarmas exactas y aviso de actualización que reintenta si Android no lo acepta.
- El servidor de push ahora registra diagnóstico de cada chequeo y de los envíos.

## 1.8.1 — 2026-12-27

- Battle Report ahora vive en la barra inferior móvil, igual que las demás secciones.
- Al ver una partida ya no aparece el botón «Volver al Dashboard».

## 1.8.0 — 2026-12-26

- Las actualizaciones OTA ahora muestran el número de versión y qué cambios traen antes de actualizar.
- La versión actual de DotaScope se ve siempre en el panel de la campana.
- Cuando hay actualización, también llega un aviso a la barra de estado (una vez por versión); tocarlo abre el detalle para decidir.
- Panel de notificaciones limpio y elegante, solo con la información útil.
- Registro automático de dispositivos y servidor de push cada minuto para avisar partidas nuevas, análisis listos y cambios de rango.

## 1.7.0 — 2026-12-26

- Panel de notificaciones compacto y bien ubicado en móvil.
- Notificaciones de la barra de estado confiables en primer plano, fondo y app cerrada, con sonido propio y toque directo a la partida.

## 1.6.0 — 2026-12-26

- Sonido de notificación propio de DotaScope.
- Sin avisos duplicados y actualización OTA con decisión del usuario.

## 1.5.0 — 2026-12-26

- Actualizaciones OTA del paquete web sin reinstalar la APK.
