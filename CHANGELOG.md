# Changelog

Todas las versiones de DotaScope y sus cambios. La OTA publica la entrada más reciente en `ota/latest.json` y la app la muestra antes de actualizar.

**Plataforma de cada nota (obligatorio):** `[Web]` = solo navegador/PWA (PC y móvil web), `[Android]` = solo APK Android (incluye push/servidor para la APK), `[Ambas]` = Web y Android. Toda nota nueva debe empezar con una de estas tres etiquetas; si un cambio mezcla plataformas, se divide en notas separadas.

## 1.8.89 — 2027-01-02

- [Web] Héroes más jugados en PC corregidos: en Perfil la tarjeta ocupaba todo el ancho con solo 96px de alto y el retrato salía como franja recortada; ahora en desktop se muestra el render completo del héroe (object-contain, alto 224px, fondo radial dorado Glass, fallback al retrato si el render falla) y la tarjeta es clickeable a la tarjeta del héroe. En Mis Héroes el retrato pasa a aspecto 16:9 en desktop con encuadre centrado en la cara, degradado solo inferior y tarjeta clickeable. Móvil sin cambios.

## 1.8.88 — 2027-01-02

- [Ambas] Gráfico de últimos días corregido: barras con ancho y alto máximos proporcionales en PC y móvil, días sin partidas como línea fina discreta.

## 1.8.87 — 2027-01-02

- [Ambas] Interfaz más limpia: fuera explicaciones técnicas y de fuentes visibles; quedan solo datos, posiciones y resultados. Sin cambios de funcionalidad.

## 1.8.86 — 2027-01-02

- [Ambas] Prototipo StratzScope aplicado a DotaScope manteniendo su diseño negro/dorado Glass: héroes e ítems clickeables en toda la app (iconos centrales HeroIcon/ItemIcon con stopPropagation) hacia tarjeta de héroe / detalle de ítem por deep-link; historia oficial de Valve en español incorporada (128 héroes, bio+hype), explicación, habilidades, talentos, matchups clickeables, builds OpenDota itemPopularity por fase con muestra y % declarados e ítems clickeables, historial personal OpenDota y posición/bracket STRATZ en vivo o snapshot; ítem con componentes/«se usa en» clickeables y navegación volver; enciclopedia buscable existente.

## 1.8.85 — 2027-01-01

- [Ambas] Némesis/víctimas/sinergias con STRATZ en vivo (token personal): cálculo desde partidas STRATZ con los 10 jugadores, posición real, bracket crudo STRATZ verificado en esquema, muestra mín. 3 y V–D/winrate por héroe; pestaña Sinergias nueva en la tarjeta existente, diseño intacto. Fallback OpenDota (against/with) sin token o sin muestra; snapshot sin jugadores no se usa para inventar cruces.

## 1.8.84 — 2027-01-01

- [Ambas] En reversa, sin rediseño: STRATZ en vivo (token personal, los 10 jugadores) o snapshot (foco) entra al análisis de la partida ya existente — Marcador, Fase de Líneas, Auditoría Individual, Factores Tácticos e Ítems usan posición/línea real cruzada por match_id, con cobertura y fuente declaradas en el resumen. Jerarquía: ajuste manual > STRATZ > inferencia OpenDota; sin cobertura, OpenDota como siempre. Pollinations anti-422 (prompt compacto, reintento corto, errores 402/413/422 claros) tomado de PR #51 sin su rediseño, que queda sin mergear.

## 1.8.83 — 2027-01-01

- [Ambas] Precisión STRATZ en Battle Report y Análisis Pro: posición real 1–5 y línea STRATZ (en vivo con token personal o snapshot fechado) cruzadas por match_id con partidas OpenDota, reemplazando la inferencia donde hay cobertura declarada; KDA/GPM por rol con posición real. Sin token, OpenDota como siempre. Introspección STRATZ bloqueada por límite de IPs en esta sesión: no se inventaron campos IMP/counters/builds.

## 1.8.82 — 2027-01-01

- [Ambas] STRATZ en vivo con token personal (uso personal): campo en Más/Hub, guardado solo en el dispositivo, llamadas directas app→api.stratz.com desde la IP del usuario, posición real/línea/héroes por rol/dúo del clan en Perfil con caché por cuenta de 6 h y botón Actualizar. Sin token o con 403/429 cae al snapshot fechado y a la inferencia OpenDota. Token nunca en repo ni bundle.

## 1.8.81 — 2027-01-01

- [Ambas] Posición real de STRATZ en Perfil: rol 1–5 y línea sin inferir, winrate por posición, héroe principal de cada rol y dúo del clan, desde un snapshot fechado generado por Muse con el token gratuito de STRATZ (el límite de IPs del token impide consultarlo en vivo desde el servidor; se refresca pidiendo a Muse). Cuentas fuera del snapshot siguen con la inferencia de OpenDota.

## 1.8.80 — 2027-01-01

- [Android] Tocar la notificación de partida nueva ahora abre la app y esa partida: el aviso llevaba una acción de toque heredada de Cordova que ninguna pantalla de la app declaraba, así que el toque no resolvía a nada. Los avisos nuevos abren incluso con la APK anterior; instala la APK nueva para que también abran los avisos ya entregados en tu barra.

## 1.8.79 — 2026-12-31

- [Ambas] La tarjeta de cierre 2026 ahora sale solo al abrir la app de verdad, no al desbloquear el teléfono ni al volver de segundo plano.

## 1.8.78 — 2026-12-31

- [Ambas] La tarjeta de cierre 2026 ahora se ve de verdad y aparece en cada apertura de la app durante los días de fin de año: la foto salía rota y al cerrarla quedaba marcada como vista para siempre. Se cierra con el botón, tocando fuera o con atrás, y no bloquea el aviso de partida nueva.

## 1.8.77 — 2026-12-31

- [Ambas] ¡Feliz Año Nuevo! Al abrir la app aparece la tarjeta de cierre 2026 de DotaScope y Cuba Libre GG, una sola vez por dispositivo durante los días de fin de año. Se cierra con el botón, tocando fuera o con atrás, y no bloquea el aviso de partida nueva.

## 1.8.76 — 2026-12-31

- [Ambas] Nombre de Steam nuevo sin insistir: si OpenDota aún no propagó tu cambio de nombre o foto (o su refresco está limitado), al tocar Refrescar la app lee tu identidad pública de Steam y la aplica en header, Perfil, historial y panel de jugadores en el mismo momento.

## 1.8.75 — 2026-12-30

- [Ambas] Partida nueva de cualquiera de los perfiles de tu historial, no solo del que estás usando: todos quedan registrados para avisos con la app cerrada y vigilados con la app abierta, con el nombre del perfil en el aviso y sin duplicados. Si eliminas un perfil, deja de avisar.

## 1.8.74 — 2026-12-30

- [Ambas] El botón Actualizar ya no queda escondido: cuando hay versión nueva aparece como píldora dorada en la cabecera, con punto en Más y tarjeta en Notificaciones, aunque hayas tocado Más tarde. Atrás cierra Notificaciones y Más y vuelve al apartado anterior, y el panel de notificaciones sigue el estilo Glass negro nuevo: cristal negro, tarjetas píldora y dorado solo en lo activo.
- [Ambas] El refresco del Perfil también actualiza tu nombre de Steam en header, Perfil, historial y panel de jugadores, con la misma espera de propagación que la foto; ya no se queda el nombre viejo cacheado.

## 1.8.73 — 2026-12-30

- [Ambas] Barra inferior pareja y navegación sin traba: los 6 destinos con el mismo ancho exacto, la píldora dorada ya no cambia de tamaño, etiquetas en una línea (Battle en vez de Battle Report en la barra) y cambio de apartado instantáneo sin pantallas mezcladas ni scroll arrastrado del apartado anterior.

## 1.8.72 — 2026-12-30

- [Ambas] Cabecera de Tus Némesis rehecha acorde al resto de la app: negro puro Glass, título limpio con icono en círculo de cristal, Némesis/Víctimas y periodo en píldoras con la activa dorada. Fuera las cajas marrones, los bordes dorados y las pestañas rosa/verde; la información de némesis y víctimas queda igual.

## 1.8.71 — 2026-12-30

- [Ambas] Historial sin el contador 200 de la cabecera (carga las últimas 20 y «Cargar más» sigue igual) y Tus Némesis con encabezado limpio: fuera el filtro corredizo de mínimo de partidas, la información de némesis y víctimas queda igual.

## 1.8.70 — 2026-12-30

- [Ambas] Arreglo de pantallas solapadas: el Centro de Módulos y el panel de Notificaciones vuelven a ser negros opacos (el remapeo a negro puro los había dejado transparentes y se veía la pantalla de debajo mezclada). La tarjeta de Última Partida pasa a casi negra como el resto y el cambio de apartado es instantáneo, sin restos de la pantalla anterior.

## 1.8.69 — 2026-12-30

- [Ambas] Negro puro como la referencia: fuera el aspecto blanquecino del Glass en web y teléfono. Fondo #000 sin resplandor, tarjetas casi negras con translucidez mínima, header, barra flotante y dropdowns oscuros con el blur mantenido, borde luminoso sutil y dorado solo en lo activo.

## 1.8.68 — 2026-12-30

- [Ambas] Pulido Glass y fluidez: Historial con 20 partidas iniciales y «Cargar más» de 20 en 20 (móvil y PC, filtros/Parsear/tipo de partida intactos); Racha de Resultados integrada como franja compacta en «Últimos días» con sus controles Todos/Ranked/Turbo y la racha diaria como chip en el resumen del Perfil, sin tarjeta propia. Optimización de navegación y carga: precarga de chunks de Historial/Battle Report/Análisis/Buscar/Leyenda/Partida al tocar el enlace, fuera los tres resplandores fijos con blur de 140-150px que repintaban en cada scroll (un degradado radial sin filtro), guardado de scroll con throttle de 250 ms, filas del historial fuera de pantalla con content-visibility, escaneo JMV limitado a las 20 visibles y entrada de página solo con opacidad. Detalles: superficies del tema anterior (resumen marrón, cian de Parsear/Parseada, azul de selectores y CTA) pasan a cristal/dorado de la casa; blur real del Glass intacto.

## 1.8.67 — 2026-12-30

- [Ambas] Nuevo tema Glass tipo iPhone: fondo negro puro, tarjetas píldora de cristal, pills con activa dorada (sin azul) y barra inferior flotante de cristal con blur real en header, barra y dropdowns. Optimizado para fluidez: blur con radio mínimo, sombras cortas y transiciones solo de color; icono de Perfil visible sobre la píldora activa.

## 1.8.66 — 2026-12-30

- [Ambas] Eliminar perfil guardado: papelera discreta en cada jugador del historial reciente (panel de jugadores del header y Historial Reciente en Buscar), con confirmación en dos toques (¿Eliminar? Sí/No) y aviso visible al borrar. Quita el perfil de la lista local y desregistra sus notificaciones en este dispositivo: sale de los perfiles registrados y su documento en Firestore se marca vencido (las reglas no permiten borrarlo desde el cliente; el Worker lo ignora y lo borra en su siguiente pasada). No borra nada en Steam ni en OpenDota. Si se elimina el perfil activo, la app pasa al perfil propio o al más reciente que quede, y si no queda ninguno vuelve a Buscar; si era el propio, deja de serlo.

## 1.8.65 — 2026-12-30

- [Ambas] Avatares viejos corregidos: el refresco manual del Perfil (botón Refrescar) ahora sí pide a OpenDota que actualice la foto desde Steam (POST /players/{id}/refresh, con límite de un POST cada 10 minutos por cuenta) y re-lee el perfil para mostrar la foto actual; antes solo saltaba la caché local y OpenDota devolvía la foto vieja. La revalidación SWR de fondo actualiza la pantalla cuando llega el dato nuevo, y las fotos cacheadas del historial de perfiles y de los jugadores pro en Buscar caducan a las 24 horas y se renuevan solas. Sin llamadas extra en navegación normal: lo vigente sigue saliendo de caché.

## 1.8.64 — 2026-12-30

- [Ambas] Historial más limpio: fuera el botón Ver de las tarjetas de partida, queda solo Parsear; tocar la tarjeta (o la fila en PC) abre esa partida, y la marca Parseada sigue visible cuando ya está analizada.

## 1.8.63 — 2026-12-30

- [Ambas] Compartir la tarjeta de Última Partida rápido: el PNG se pre-genera en segundo plano al mostrar la tarjeta (arte + canvas + codificación fuera del tap), el arte del héroe se pide al proxy en WebP 480px (~43 KB medidos) en vez de PNG 800px (~628 KB), las cargas del arte van en paralelo con timeout corto de 2 s y degradación sin arte (antes dos esperas secuenciales de 4,5 s), y el botón muestra «Preparando imagen…» con spinner al instante. Misma imagen 1080×1080; llega por OTA, sin APK nueva.

## 1.8.62 — 2026-12-30

- [Ambas] Marca de agua por cuenta: ninguna partida ya conocida vuelve a avisarse como nueva en ninguna ruta (poller local, FCM en primer plano, Service Worker web y Worker), aunque el aviso original hubiera llegado con la app cerrada sin fila local; si aparecen varias partidas de golpe solo avisa la más reciente y las intermedias se absorben en silencio; los duplicados de la misma partida entre bandejas de distintos perfiles colapsan a la fila más antigua con su fecha real, leída si ya no es fresca. Las parseadas quedan fuera: un parseo manual de partida vieja sigue avisando.
- [Android] Tocar una notificación abre esa partida también en frío: MainActivity captura los extras del intent (FCM y local, frío y caliente) en preferencias nativas y JS los consume al arrancar y al volver a primer plano, con deduplicación de la doble entrega; la fila de la campana y el toast navegan directo aplicando la cuenta del aviso. Requiere instalar la APK nueva (versionCode 16, firma estable, instala encima) para la captura nativa; marca de agua, Worker y navegación directa llegan por OTA/despliegue habitual.

## 1.8.61 — 2026-12-30

- [Ambas] Una partida ya notificada nunca vuelve a aparecer como nueva: al actualizar se siembra el registro desde la bandeja existente, el aviso se marca antes de emitirse y los duplicados viejos se limpian conservando su fecha real.

## 1.8.60 — 2026-12-30

- [Android] Compartir la tarjeta de Última Partida en la app ahora abre el selector de Android con la foto (WhatsApp y demás), en vez de solo copiar el texto: plugin nativo propio ShareCard (ACTION_SEND image/png con FileProvider), sin dependencias nuevas. Requiere instalar la APK nueva (versionCode 15, firma estable, instala encima); con la APK vieja y esta OTA, la app avisa de que hace falta actualizar y copia el texto con el enlace público como último recurso. Web/PC igual que antes.

## 1.8.59 — 2026-12-30

- [Android] Notificación de partida completa de verdad: si Steam tarda en dar el K/D/A y el resultado, el aviso espera hasta una hora reintentando y completa los datos con OpenDota antes de salir; ya no llega sin información, y una partida ya notificada nunca vuelve a aparecer como nueva. Al tocarla abre esa partida, también si estaba cerrada y es de un amigo.
- [Ambas] Compartir la tarjeta de Última Partida ahora comparte la tarjeta como imagen: arte del héroe, victoria/derrota, K/D/A, GPM, XPM, duración y análisis, con enlace público. Fuera el texto con enlace localhost.
- [Ambas] La tarjeta compartida muestra el distintivo dorado ★ MVP cuando fuiste el Jugador Más Valioso (JMV) de la partida, también en el texto que acompaña la foto.

## 1.8.58 — 2026-12-30

- [Ambas] Historial móvil corregido: el tipo de partida (Ranked, Turbo…) se ve siempre en la cabecera de cada tarjeta y el botón Parsear ya no lo tapa; las tarjetas respiran un poco más sin perder lo compacto.

## 1.8.57 — 2026-12-29

- [Ambas] Modo celular más compacto: las tarjetas del Historial ocupan menos espacio y entran más partidas por pantalla, con el mismo criterio en Battle Report, Mis Héroes y Picks del Perfil. El diseño de PC no cambia.
- [Ambas] Los desplegables abren pegados a su botón en cualquier pantalla: el panel de periodo de Battle Report ya no flota desanclado sobre las tarjetas.

## 1.8.56 — 2026-12-29

- [Ambas] Elegir una opción en un desplegable ya no activa lo que había debajo: tocar «Pool Personal (30 días)» cambia la vista del pool en vez de abrir el Draft.
- [Ambas] Corregidos los solapes al hacer scroll en móvil: el desplegable ya no flota sobre las tarjetas, la cabecera y la barra inferior son opacas y las tarjetas ya no se desplazan bajo el dedo.

## 1.8.55 — 2026-12-29

- [Android] Login con Steam corregido: al volver de Steam la app inicia sesión siempre, también si estaba cerrada o en otra pantalla; si Steam vuelve sin ID válido, ahora avisa en vez de fallar en silencio.

## 1.8.54 — 2026-12-28

- [Ambas] A1 acceso directo: menos peticiones a OpenDota sin cambiar la interfaz — héroes y partidas se comparten entre pantallas, las constantes viven en una sola copia, el detalle parseado no se vuelve a pedir, un solo vigilante por parseo y respaldo offline con la fecha real de los datos.

## 1.8.53 — 2026-12-28

- [Ambas] Notificación de partida corregida: una sola por partida entre la app y el servidor, y nunca más K/D/A -/-/-; si Steam tarda en dar el detalle, el aviso espera y llega completo.

## 1.8.52 — 2026-12-27

- [Ambas] Fase 1 backend: endpoints de prueba protegidos, menos consumo de Steam, OpenDota y KV, notificaciones igual de completas.

## 1.8.51 — 2026-12-27

- [Ambas] Primera tarjeta del perfil más limpia: foto, nombre, rango, medalla y Win Rate / Partidas / V–D. Fuera «Rendimiento por posición» del Perfil; el detalle por línea queda en Battle Report.

## 1.8.50 — 2026-12-27

- [Android] Iconos de la barra de estado visibles otra vez: hora, batería y notificaciones en claro sobre las barras oscuras. Requiere instalar la APK nueva.

## 1.8.49 — 2026-12-27

- [Android] Las barras del sistema (arriba y abajo) ahora son del color oscuro de la app, sin franjas blancas. Requiere instalar la APK nueva.

## 1.8.48 — 2026-12-27

- [Ambas] Si no tienes partidas en 30 días, la app busca más atrás (90, 180 días o todo tu historial) para mostrarte Picks, Pool, Battle Report y recomendación diaria, etiquetando el periodo usado.

## 1.8.47 — 2026-12-27

- [Web] Fuera el «Cambiar Jugador» duplicado de la parte inferior de la barra lateral: queda solo la lupa separada de arriba, junto a la foto de perfil y el rango. En Android (APK) se mantiene como estaba.

## 1.8.46 — 2026-12-27

- [Web] Cambiar jugador vuelve a la cabecera web, con una lupa separada de la foto de perfil y del rango: hay espacio para todo a la derecha. En Android (APK) se mantiene como estaba.

## 1.8.45 — 2026-12-27

- [Web] Tú decides cuándo actualizar: el service worker ya no se activa solo ni la página se recarga sin tu permiso. Cuando hay versión nueva aparecen «Actualizar» y «Más tarde» en la cabecera (y en Cambios recientes); «Más tarde» pospone el aviso 24 horas.

## 1.8.44 — 2026-12-27

- [Web] Notificaciones nativas de Windows como en Android: toast del sistema vía service worker con icono 512 y badge DotaScope, imagen del héroe cuando aplica, sonido del sistema según tu preferencia (sin doble campana), acciones Abrir/Cerrar, tap que abre la partida o Cambios recientes y aviso de confirmación al conceder el permiso. El panel pide activar los avisos de Windows.

## 1.8.43 — 2026-12-27

- [Web] El icono de rango ahora queda más a la derecha en la cabecera web, al final del bloque de perfil y pegado al borde derecho. En Android (APK) la cabecera se mantiene como estaba.

## 1.8.42 — 2026-12-27

- [Web] El rango del usuario ahora se ve en la cabecera web: medalla oficial y nombre del rango a la derecha de la foto de perfil. En Android (APK) la cabecera se mantiene como estaba.

## 1.8.41 — 2026-12-27

- [Web] La notificación de actualización también llega a la web: aviso del navegador (con permiso de notificaciones) y fila en NOTIFICACIONES, una sola vez por versión y sin ventana flotante duplicada. Al tocarla se abre Cambios recientes para decidir cuándo actualizar. En Android sigue igual: barra de estado más fila.

## 1.8.40 — 2026-12-27

- [Web] Cabecera web más limpia: fuera la lupa y el buscador de cambiar jugador de arriba; queda solo la foto y el nombre del perfil actual. En Android (APK) se mantiene la lupa para cambiar de jugador como estaba.

## 1.8.39 — 2026-12-27

- [Ambas] Cada explicación de actualización ahora dice su plataforma con una insignia clara: Web, Android o Ambas. Las notas recientes anteriores también quedaron etiquetadas según dónde aplican, y el formato del changelog exige esa etiqueta en cada nota nueva.

## 1.8.38 — 2026-12-27

- [Web] «Instalar app» instala directamente: un clic abre el diálogo nativo de Chrome, sin ventana de explicación. Causa del fallo: Chrome exige ~30 s de uso + interacción antes de entregar el prompt y el botón mostraba instrucciones si se tocaba antes; además cada botón guardaba su propio prompt y podían quedar eventos muertos. Ahora el prompt es compartido, el clic queda pendiente y el diálogo se abre solo en cuanto Chrome lo ofrece, el service worker se registra desde el primer instante y, si la PWA ya está instalada, el botón dice «App instalada». Las instrucciones solo aparecen en navegadores sin instalación nativa (Safari/Firefox) o si Chrome no ofrece el prompt tras la espera.

## 1.8.37 — 2026-12-27

- [Web] Instalación PWA corregida: el aviso de instalación se captura desde el primer instante, botón «Instalar app» visible en PC (barra lateral y cabecera) y en Más en móvil web, con instrucciones según navegador si el prompt nativo aún no aparece; service worker registrado sin esperar a la carga completa.

## 1.8.36 — 2026-12-27

- [Web] Paridad PC: Cambios recientes en la barra lateral y en Dota 2 Hub (sin overlay a pantalla completa), nombre del perfil actual visible en la cabecera, elección de sonido de aviso en PC (Marimba/Sistema/Silencio con prueba), panel de notificaciones anclado bajo la campana y avisos flotantes en dorado DotaScope. Picks/Pool, Historial, densidad, recomendación diaria, enlaces de ítems y Fases 2-4 ya eran compartidos.

## 1.8.35 — 2026-12-27

- [Ambas] Fase 4, optimización avanzada: Búsqueda, Battle Report, Historial y Némesis cargan solo cuando los abres (JS inicial 478→407 KB, gzip 145→128 KB), prefetch predictivo al tocar enlaces, restauración de scroll por sección, caché OpenDota acotada y sistema de movimiento/foco dorado con reduced-motion.

## 1.8.34 — 2026-12-27

- [Ambas] Tarjetas de Más más pequeñas, como las de Dota 2 Hub (104px, iconos y espacios compactos): «Cambios recientes» se ve sin bajar tanto.

## 1.8.33 — 2026-12-27

- [Ambas] Fase 3, auditoría y rendimiento: Análisis Pro carga diferido también desde Perfil (JS inicial 536→477 KB, gzip 159,5→144,0 KB), avatares pro solo si faltan en caché, cambiar la query ya no remonta la pantalla, fuentes recortadas con preconnect, imágenes con decoding async, skeleton Dark Fantasy y microinteracciones con reduced-motion.

## 1.8.32 — 2026-12-27

- [Ambas] «Cambios recientes» rediseñado estilo timeline oscuro/dorado: tarjeta de nueva versión (actual → nueva, conteos), versiones expandibles con insignia Instalada, categorías Novedades/Correcciones con mostrar todo/menos, versiones anteriores y botón Actualizar abajo.

## 1.8.31 — 2026-12-27

- [Ambas] Fuera el banner flotante de actualización: el aviso llega solo por la barra de estado y como fila en la lista de NOTIFICACIONES (una sola vez por versión, con el resumen de cambios). Tocar el aviso abre Más directo en «Cambios recientes», donde está el botón Actualizar para decidir cuándo.

## 1.8.30 — 2026-12-27

- [Ambas] Tocar la notificación de actualización (barra de estado o bandeja) abre Más directo en la sección «Cambios recientes», con el banner de actualización para decidir.

## 1.8.29 — 2026-12-27

- [Ambas] «Cambios recientes» queda solo en Más / Centro de Módulos; se quitó el duplicado de Gestionar notificaciones.

## 1.8.28 — 2026-12-27

- [Ambas] Nueva sección «Cambios recientes» en Más y en los ajustes de la campana, con las últimas versiones y qué cambió en cada una.

## 1.8.27 — 2026-12-27

- [Ambas] Los nombres de ítems en consejos y tips del coach (Spirit Vessel, Eye of Skadi, Silver Edge y más) ahora son enlaces dorados que abren la Base de Ítems buscando ese objeto.

## 1.8.26 — 2026-12-27

- [Ambas] Fase 2 de pulido visual Dark Fantasy: cabecera de Perfil más cinematográfica con mayor protagonismo del arte del héroe, Battle Report sin azul decorativo, tarjetas de Mis Héroes más elegantes y unificación de tarjetas, sombras y dorado en las seis secciones. Sin cambios de datos ni funciones.

## 1.8.25 — 2026-12-27

- [Ambas] El apartado Más / Centro de Módulos ahora se abre a pantalla completa en móvil (portal al body), como Dota 2 Hub: título, secciones Principal / Dota 2 Hub / Aprender y Tácticas en tarjetas, misma navegación.
- [Ambas] Interruptores de Gestionar notificaciones más pequeños y elegantes, oscuro/dorado, filas alineadas.

## 1.8.24 — 2026-12-27

- [Ambas] Corregida la campana que no abría nada: el panel fijo quedaba atrapado dentro del header con backdrop-blur; ahora se renderiza en un portal al body, pantalla completa en móvil y panel en PC.

## 1.8.23 — 2026-12-27

- [Ambas] Notificaciones rediseñadas estilo iFood con identidad DotaScope: pantalla completa en móvil, cabecera NOTIFICACIONES con volver, filas con imagen del héroe a la izquierda, título en negrita, cuerpo y tiempo relativo a la derecha, no leídas resaltadas en dorado, toque abre la partida. Gestionar notificaciones por secciones (partidas, recomendaciones, sonido y apariencia) con interruptores dorados; se conservan sonido elegido, densidad y recomendación diaria.

## 1.8.22 — 2026-12-27

- [Ambas] Historial solo con lista de partidas y filtros; rankings/héroes/desglose en Análisis Pro e historial de rango en Battle Report.
- [Ambas] Densidad Compacta/Normal en la campana (Compacta por defecto): letras y espacios más pequeños para que quepa más en pantalla, sin perder tamaño de toque.

## 1.8.21 — 2026-12-27

- [Ambas] Cabecera: el botón de buscar/cambiar jugador muestra la foto pequeña del perfil actual con una lupa; fuera el botón de refrescar (los datos se actualizan solos).

## 1.8.20 — 2026-12-27

- [Ambas] Roles de héroe corregidos en Picks de Hoy y Meta: se muestra la posición real jugada mayoritaria (respaldo: rol principal del héroe), no el atributo Carry/Nuker de OpenDota. Silencer e Invoker jugados mid ahora salen Mid.

## 1.8.19 — 2026-12-27

- [Ambas] Perfil con más espacio: fuera la tarjeta «Recomendación de DotaScope»; la recomendación llega solo como notificación diaria. El análisis completo sigue en Rendimiento por posición.

## 1.8.18 — 2026-12-27

- [Ambas] Picks de Hoy y Pool Personal (30 días) reorganizados en una tarjeta: foto, rol, WR y motivo en Picks; filas compactas con partidas, WR y KDA en el Pool. Selector dorado en móvil, dos columnas en PC.
- [Ambas] Recomendación diaria: una notificación al día a la hora elegida en la campana (defecto 18:00 America/Sao_Paulo), solo con señal útil (héroe caliente ≥65% en 30 días, 3+ derrotas seguidas con un héroe o racha general). Con la app cerrada la manda el servidor por FCM; tocarla abre Picks de Hoy. Se puede apagar en la campana.

## 1.8.17 — 2026-12-27

- [Ambas] Notificaciones de partida y análisis listo, locales y del servidor, siempre con perfil, héroe, K/D/A, resultado y horario (America/Sao_Paulo).

## 1.8.16 — 2026-12-27

- [Android] Campana más limpia: fuera el aviso de batería Samsung del panel de notificaciones.

## 1.8.15 — 2026-12-27

- [Android] El sonido elegido del teléfono ahora sí se guarda y suena también con la app cerrada (requiere APK nueva).
- [Android] Sin avisos duplicados por registros repetidos del mismo teléfono; el servidor limpia los registros muertos.

## 1.8.14 — 2026-12-27

- [Android] Selector de sonido de notificación: elige cualquier sonido del teléfono con el selector nativo de Android, o marimba DotaScope, sonido del sistema o silencio, desde la campana. El canal elegido se registra en Firestore para que el push con la app cerrada suene igual (requiere APK nueva y publicar las reglas Firestore actualizadas).

## 1.8.13 — 2026-12-27

- [Android] Nuevo sonido de notificación (marimba suave Sol→Do, canal v4; requiere APK nueva para el sonido nativo).
- [Ambas] Partida: fuera la tarjeta duplicada «Partida sin datos avanzados»; queda «Solicitar Parseo Completo».

## 1.8.12 — 2026-12-27

- [Android] Campana (APK): guía breve de batería Samsung (Sin restricciones) para avisos con la app cerrada; el push FCM ya entrega sin servicio en primer plano.

## 1.8.11 — 2026-12-27

- [Android] Servidor push: Steam Web API (clave gratuita) como fuente principal de partidas nuevas, sin depender del límite por IP de OpenDota; OpenDota queda de respaldo para análisis/rango.
- [Android] Cada notificación de partida trae nombre del perfil, héroe, K/D/A, resultado y horario (America/Sao_Paulo).

## 1.8.10 — 2026-12-27

- [Ambas] Sin notificaciones duplicadas: parseo manual, poller y push comparten el mismo aviso por partida.
- [Ambas] Cada notificación contiene el nombre del perfil del que está avisando.

## 1.8.9 — 2026-12-27

- [Ambas] Parseo manual: al terminar llega notificación inmediata, sin restricción de antigüedad, aunque cambies de pantalla o reabras la app.
- [Android] Servidor push: una cuenta por chequeo rotando, backoff ante 429 de OpenDota y soporte de clave OPENDOTA_API_KEY; una partida vieja parseada después de registrarse sí avisa.
- [Android] Token FCM se refresca al volver a la app para notificar con la app cerrada.

## 1.8.8 — 2026-12-27

- [Ambas] Varios perfiles registrados conviven en el mismo dispositivo (amigos incluidos); cada notificación dice de qué jugador es.
- [Ambas] Las partidas del evento Circo (modo Evento) ya no cuentan en perfil, héroes, historial ni Battle Report; en el historial se etiquetan como «Evento · Circo».

## 1.8.7 — 2026-12-27

- [Android] Línea base de notificaciones reforzada por perfil registrado.
- [Android] Ya no llegan avisos de partidas antiguas: línea base silenciosa y solo eventos de las últimas 24 horas.
- [Android] El servidor limpia registros duplicados o abandonados del mismo dispositivo.

## 1.8.6 — 2026-12-27

- [Ambas] Las tarjetas de los mejores del mundo ahora muestran la foto real de cada jugador, cargada desde OpenDota.

## 1.8.5 — 2026-12-27

- [Web] La campana propia de DotaScope ahora también suena en PC cuando llega una notificación con la pestaña abierta.
- [Web] Nuevo interruptor de sonido en los filtros de alertas para silenciarla cuando quieras.

## 1.8.4 — 2026-12-27

- [Web] PC al día con el móvil: aviso de actualización con versión y cambios también en la web, sin cambiar el diseño de escritorio.
- [Web] La versión de DotaScope ahora también se ve en la barra lateral de PC.
- [Web] Limpieza visual en PC: filas de pestañas de partida en dorado, sin restos del estilo viejo.

## 1.8.3 — 2026-12-27

- [Ambas] Análisis Pro y Battle Report: solo el selector dorado, sin la fila vieja de botones duplicada.
- [Android] Notificaciones: el servidor puede enviar un push de prueba al dispositivo registrado para verificar la entrega.

## 1.8.2 — 2026-12-27

- [Ambas] Battle Report y Análisis Pro ahora usan el selector dorado semitransparente, igual que Historial y las partidas.
- [Android] Notificaciones reparadas: canal nuevo con sonido propio, entrega inmediata sin depender de alarmas exactas y aviso de actualización que reintenta si Android no lo acepta.
- [Android] El servidor de push ahora registra diagnóstico de cada chequeo y de los envíos.

## 1.8.1 — 2026-12-27

- [Ambas] Battle Report ahora vive en la barra inferior móvil, igual que las demás secciones.
- [Ambas] Al ver una partida ya no aparece el botón «Volver al Dashboard».

## 1.8.0 — 2026-12-26

- [Android] Las actualizaciones OTA ahora muestran el número de versión y qué cambios traen antes de actualizar.
- [Ambas] La versión actual de DotaScope se ve siempre en el panel de la campana.
- [Android] Cuando hay actualización, también llega un aviso a la barra de estado (una vez por versión); tocarlo abre el detalle para decidir.
- [Ambas] Panel de notificaciones limpio y elegante, solo con la información útil.
- [Android] Registro automático de dispositivos y servidor de push cada minuto para avisar partidas nuevas, análisis listos y cambios de rango.

## 1.7.0 — 2026-12-26

- [Ambas] Panel de notificaciones compacto y bien ubicado en móvil.
- [Android] Notificaciones de la barra de estado confiables en primer plano, fondo y app cerrada, con sonido propio y toque directo a la partida.

## 1.6.0 — 2026-12-26

- [Android] Sonido de notificación propio de DotaScope.
- [Android] Sin avisos duplicados y actualización OTA con decisión del usuario.

## 1.5.0 — 2026-12-26

- [Android] Actualizaciones OTA del paquete web sin reinstalar la APK.
