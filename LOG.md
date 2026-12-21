# LOG.md — Bitácora de desarrollo

> Cada sesión o fase añade una entrada **al final** (orden cronológico). No borres entradas antiguas.
> Su objetivo: que cualquier agente (o el propio usuario) pueda retomar el trabajo exactamente donde se dejó.

## Estado actual (actualizar siempre)

- **Fase en curso:** ninguna. Las Fases 0-10 están terminadas, aprobadas y publicadas
- **Último paso completado:** reacciones, estadísticas de la sesión, ruleta del premio y comodines (premio y bola del bombo)
- **Siguiente paso:** ensayo con la familia en https://bingo-familia-llatas-plus.bolosig.workers.dev
- **¿Funciona `npm run dev`?** Sí
- **Problemas conocidos:** la terminal del agente tiene un `CF_API_TOKEN` de la cuenta de trabajo; los comandos de wrangler se lanzan con `env -u CF_API_TOKEN -u CLOUDFLARE_API_TOKEN -u CLOUDFLARE_ACCOUNT_ID -u CF_ACCOUNT_ID …`

## Plantilla de entrada

```
## [AAAA-MM-DD] Fase N — Título corto
**Agente/herramienta:** (Claude Code, otro...)
**Qué se hizo:**
- ...
**Archivos creados/modificados:**
- `ruta` — para qué
**Decisiones tomadas (y por qué):**
- ...
**Cómo probarlo en local:**
1. ...
**Resultado de tests:** (pasan / fallan / no aplica)
**Pendiente / problemas conocidos:**
- ...
**Siguiente paso recomendado:**
- ...
```

---

## [2026-12-20] Fase previa — Planificación
**Agente/herramienta:** Claude (chat web), antes de pasar a Claude Code en VS Code.

**Qué se hizo:**
- Se definió el concepto: bingo online para familia repartida en varios países que juega por videollamada.
- Se eligió el stack gratuito: Cloudflare Workers + Durable Objects (SQLite) + static assets, frontend vanilla sin build.
- Se redactaron `AGENT.md`, `PLAN.md` y este `LOG.md` (más `CLAUDE.md`, que apunta a `AGENT.md`).

**Decisiones tomadas (y por qué):**
- Nombre: **Bingo Familia Llatas Plus**. Temática: Navidad venezolana.
- 75 bolas, cartón 5×5 con centro libre (formato venezolano; encaja con "una letra", "la X", etc.).
- El anfitrión canta los números en la videollamada; la voz sintética es opcional y viene desactivada.
- Premios virtuales (títulos, retos, poderes del ganador, banquete con emojis) porque los jugadores están en distintos países.
- Aforo objetivo ~20 jugadores, diseñado cómodamente hasta ~100 por sala.
- Servidor autoritativo: sorteo, marcas y validación de bingos se hacen en el servidor. Los jugadores no reciben el historial de bolas salvo que el admin lo active.
- Credenciales del admin en secretos (`.dev.vars` en local, `wrangler secret` en producción), nunca en el código.
- Todo debe poder probarse en local con `wrangler dev` antes de desplegar.
- Se usa JavaScript + JSDoc en vez de TypeScript para evitar pasos de compilación.

**Archivos creados:**
- `AGENT.md` — contexto y reglas de trabajo para agentes.
- `PLAN.md` — especificación del juego, arquitectura y fases 0-10.
- `LOG.md` — esta bitácora.
- `CLAUDE.md` — importa `AGENT.md` para que Claude Code lo lea al abrir el proyecto.

**Cómo probarlo en local:** no aplica todavía (no hay código).

**Resultado de tests:** no aplica.

**Pendiente / problemas conocidos:**
- No se verificaron en detalle los límites actuales de la capa gratuita de Cloudflare; hacerlo en la Fase 9.
- Verificar en la documentación actual de Cloudflare el formato de configuración de Durable Objects (la forma de declarar clases ha cambiado recientemente) al crear `wrangler.jsonc` en la Fase 0.

**Siguiente paso recomendado:**
- Empezar la **Fase 0** de `PLAN.md`: crear el andamiaje y comprobar que `npm run dev` abre la página en `http://localhost:8787`.

---

## [2026-12-20] Cambio de plan — El anfitrión también puede jugar
**Agente/herramienta:** Claude (chat web), antes de empezar la Fase 0.

**Qué se hizo:**
- A petición del usuario, se cambió la decisión "el admin no juega" por "el admin puede jugar (opcional)".
- Se actualizaron `PLAN.md` (decisiones, §3.4, nueva §3.8, estado, mensajes, privacidad, fases 2, 3, 6 y 8, riesgos) y `AGENT.md` (§1, §5 y §6).

**Decisiones tomadas (y por qué):**
- Interruptor "Jugar yo también" en el panel del admin (`settings.hostPlays`), con registro de jugador `isHost` ligado a la sesión de admin. Un solo socket, dos roles.
- Para evitar conflicto de intereses, el anfitrión **no puede validar sus propios bingos**: el servidor aplica su cálculo y lo anuncia a todos.
- La ventaja de conocer las bolas (porque las saca) se acepta como inherente al rol.
- UI: pestañas "Control" y "Mis cartones" en el panel del admin, reutilizando los componentes de cartones de los jugadores.

**Archivos modificados:** `PLAN.md`, `AGENT.md`, `LOG.md`.

**Cómo probarlo en local:** no aplica todavía (no hay código).

**Pendiente / problemas conocidos:** ninguno nuevo.

**Siguiente paso recomendado:**
- Empezar la **Fase 0** de `PLAN.md` (sin cambios).

---

## [2026-12-20] Fase 0 — Andamiaje y entorno local
**Agente/herramienta:** Claude Code (VS Code)

**Qué se hizo:**
- `package.json` con scripts `dev`, `test`, `test:watch`, `deploy`; dependencias de desarrollo `wrangler@^4` (4.176.0) y `vitest@^5` (5.1.2).
- `wrangler.jsonc` con Worker, assets en `./public`, binding `ROOMS` → Durable Object `BingoRoom` y migración `v1` con `new_sqlite_classes`.
- Worker que responde `/api/health` y sirve los archivos estáticos; `/api/*` y `/ws` desconocidos devuelven 404 JSON.
- `BingoRoom` como esqueleto (responde 501) para que el binding exista.
- Página inicial con el nombre del juego, tema en variables CSS (rojo, verde pino, dorado, crema), estilo móvil primero, `prefers-reduced-motion`, y comprobación visible del estado del servidor.
- Textos en `public/js/i18n/es.js`; constantes del dominio en `public/js/shared/constants.js` con su test.
- Estructura de carpetas de `AGENT.md` §4 (carpetas vacías con `.gitkeep`).

**Archivos creados/modificados:**
- `package.json`, `package-lock.json`, `vitest.config.js` — proyecto y tests.
- `wrangler.jsonc` — configuración del Worker, assets y Durable Object.
- `.dev.vars.example` — plantilla de secretos (ADMIN_USER, ADMIN_PASS, SESSION_SECRET).
- `.gitignore` — añadidos `.wrangler/`, `.dev.vars` y variantes (salvo el `.example`).
- `src/worker.js`, `src/room.js`, `src/protocol.js` — servidor (protocolo vacío hasta la Fase 1).
- `public/index.html`, `public/404.html`, `public/css/theme.css`, `public/css/base.css`, `public/js/player/main.js`, `public/js/i18n/es.js`, `public/js/shared/constants.js`.
- `test/constants.test.js`.
- `PLAN.md` (casillas de la Fase 0), `AGENT.md` §9 (comandos confirmados).

**Decisiones tomadas (y por qué):**
- Formato de configuración verificado contra el esquema que trae la propia versión instalada de Wrangler (`node_modules/wrangler/config-schema.json`), no de memoria: DO SQLite con `migrations[].new_sqlite_classes`.
- `assets.run_worker_first: ["/api/*", "/ws"]`: el resto de rutas las sirve directamente la capa de assets (más rápido y no consume invocaciones del Worker).
- `not_found_handling: "404-page"` con un `404.html` temático.
- `compatibility_date: 2026-12-16`, la fecha que soporta el runtime local `workerd` instalado.
- Vitest 5 (la última) en lugar de la 4.
- npm 11 avisa de que los scripts `postinstall` de `esbuild` y `workerd` no están aprobados; no hacen falta (los binarios llegan como dependencias opcionales y `wrangler dev` funciona). Si algún día fallara, `npm install-scripts approve esbuild workerd`.
- Fuentes del sistema por ahora; las fuentes OFL autoalojadas llegan en la Fase 7.

**Cómo probarlo en local:**
1. `npm install`
2. (Opcional por ahora) `cp .dev.vars.example .dev.vars` — no se usa hasta la Fase 2.
3. `npm test` → 3 tests en verde.
4. `npm run dev` y abrir http://localhost:8787 → título "Bingo Familia Llatas Plus" y punto verde "Servidor listo".
5. http://localhost:8787/api/health → `{"ok":true,...}`; cualquier ruta inexistente → página 404 temática.

**Resultado de tests:** pasan (1 archivo, 3 tests).

**Pendiente / problemas conocidos:**
- Wrangler muestra un aviso promocional ("USE `cf`, THE CLOUDFLARE CLI"); es informativo, no afecta.

**Siguiente paso recomendado:**
- Tras la aprobación del usuario, empezar la **Fase 1**: `BingoRoom` con WebSocket Hibernation API, `/ws?sala=` y protocolo `hello`/`state`/`players`/`error`.

---

## [2026-12-20] Fase 1 — Salas y jugadores en tiempo real
**Agente/herramienta:** Claude Code (VS Code)

**Qué se hizo:**
- Se fusionaron los cambios del usuario en `AGENT.md`, `PLAN.md` y `LOG.md` (el anfitrión puede jugar). Se habían editado sobre una copia anterior a la Fase 0, así que se recuperaron la entrada de la Fase 0, sus casillas y AGENT §9. Commit `docs: el anfitrión puede jugar`.
- `BingoRoom` con WebSocket Hibernation API (`acceptWebSocket`, `serializeAttachment`, `getWebSockets`), estado cargado con `blockConcurrencyWhile` y guardado tras cada cambio. Ping/pong automático con `setWebSocketAutoResponse`.
- `/ws?sala=` en el Worker (valida el código y el `Origin`) y protocolo `hello`/`leave` → `welcome`/`state`/`players`/`error`, documentado en `AGENT.md` §10.
- Pantalla de entrada (código + nombre, con validación en el cliente y en el servidor), sala de espera con la lista de jugadores conectados y desconectados, y botón "Salir de la sala".
- Token de jugador en `localStorage` y reconexión automática con backoff. Aviso "Reconectando…". Aviso con botón "Jugar aquí" si se abre en otra pestaña.
- Creación provisional de salas: `POST /api/dev/room` (solo con `DEV_ROOMS=1`) y página `admin.html` provisional con botón "Crear sala de prueba", enlace copiable y "Abrir como jugador".
- Tests de nombres, códigos de sala, mensajes, registro de jugadores y aleatoriedad.

**Archivos creados/modificados:**
- `src/room.js` — Durable Object (orquestación).
- `src/players.js` — registro de jugadores, funciones puras.
- `src/random.js` — aleatoriedad segura (`randomInt` sin sesgo, tokens, códigos). Se reutilizará en el sorteo de la Fase 4.
- `src/worker.js` — `/ws` y `/api/dev/room`.
- `src/protocol.js` — reexporta `public/js/shared/protocol.js`.
- `public/js/shared/protocol.js`, `public/js/shared/validate.js` — protocolo y validación compartidos.
- `public/js/net/socket.js` — WebSocket con reconexión y ping.
- `public/js/player/main.js`, `public/js/player/session.js`, `public/js/ui/i18n-dom.js`, `public/index.html`.
- `public/admin.html`, `public/js/admin/main.js` — panel provisional.
- `public/js/i18n/es.js`, `public/css/base.css`.
- `.dev.vars.example` — añadido `DEV_ROOMS=1`.
- `test/validate.test.js`, `test/players.test.js`, `test/random.test.js`.
- `AGENT.md` (§4 estructura y §10 protocolo), `PLAN.md` (casillas de la Fase 1).

**Decisiones tomadas (y por qué):**
- **Nombre de alguien desconectado:** quien entra con ese nombre toma su lugar (cambio de móvil, navegador borrado) y se rota el token. Si está conectado → "nombre en uso". Nunca se puede tomar el lugar del anfitrión. Riesgo aceptado: en familia, suplantar a alguien desconectado tiene poco impacto, y el admin podrá expulsar desde la Fase 2.
- **`leave`** (no estaba en el boceto): sin él, quien sale dejaría su nombre ocupado para siempre.
- **`welcome`** (no estaba en el boceto): lleva el token secreto solo a su dueño. `state` y `players` nunca llevan tokens.
- **`hello` no lleva el código de sala:** la sala ya viene en la URL del socket, así no puede haber discrepancias.
- **Códigos de sala sin vocales** (`BCDFGHJKMNPRSTVWXZ`, 18⁴ ≈ 105 000 combinaciones): además de evitar ambigüedades (O/0, I/1, L), así no se forman palabras feas por azar.
- **Protocolo en `shared/`:** el cliente necesita los mismos tipos y no puede importar `src/`. `src/protocol.js` lo reexporta, así que lo dicho en AGENT §8 sigue valiendo.
- **Creación provisional protegida por `DEV_ROOMS=1`** (solo en `.dev.vars`), para que no llegue a producción por descuido aunque se desplegara antes de la Fase 2.
- **Sala inexistente:** se acepta el socket solo para enviar `room_not_found` y cerrarlo con 4004 (un fallo HTTP del upgrade no le dice al navegador el motivo). No se guarda nada, así que la sala no llega a existir.
- **Comprobación de `Origin`** en `/ws` para que otra web no pueda abrir sockets usando el navegador del jugador.
- Nueva carpeta `public/js/net/` para el socket (añadida a la estructura de AGENT §4).

**Cómo probarlo en local:**
1. `cp .dev.vars.example .dev.vars` (incluye `DEV_ROOMS=1`). Si `npm run dev` ya estaba en marcha, reinícialo para que lea el archivo.
2. `npm test` → 30 tests en verde.
3. `npm run dev` y abrir http://localhost:8787/admin.html → "Crear sala de prueba" → copiar el enlace.
4. Abrir el enlace en dos pestañas (una normal y otra en ventana privada) con nombres distintos: cada una ve a la otra en la lista.
5. Recargar una pestaña: vuelve sola a la sala con el mismo nombre.
6. Cerrar una pestaña: en la otra pasa a "desconectado" (gris).
7. Entrar con un nombre en uso (aunque cambien las mayúsculas) → "Ese nombre ya está en uso".
8. Poner un código inexistente (p. ej. `BBBB`) → "Esa sala no existe".
9. Abrir el mismo enlace en otra pestaña del mismo navegador → la primera muestra "Abriste el juego en otra pestaña" con el botón "Jugar aquí".

**Resultado de tests:** pasan (4 archivos, 30 tests). Además, 24 comprobaciones de extremo a extremo contra `wrangler dev`, más la persistencia tras reiniciar el servidor (script temporal, no versionado; el definitivo es `scripts/simulate.js` en la Fase 8).

**Pendiente / problemas conocidos:**
- `/admin.html` redirige a `/admin` (comportamiento por defecto de los assets). Funciona igual.
- Sin límite de frecuencia de mensajes ni de sockets sin identificar: queda para la revisión de seguridad de la Fase 8.
- La alarma de limpieza de salas inactivas sigue prevista para la Fase 8.

**Siguiente paso recomendado:**
- Tras la aprobación del usuario, empezar la **Fase 2**: login del admin, `POST /api/admin/room`, eliminar `/api/dev/room` y `DEV_ROOMS`, panel real y "Jugar yo también".

---

## [2026-12-20] Fase 2 — Administrador
**Agente/herramienta:** Claude Code (VS Code)

**Qué se hizo:**
- `POST /api/admin/login`:
  - credenciales comparadas en tiempo constante (se comparan HMAC de igual longitud y se evalúan usuario y contraseña sin cortocircuito);
  - 1-1,5 s de retraso en cada fallo;
  - límites de tamaño;
  - comprobación de `Origin`;
  - devuelve un token HMAC-SHA256 que caduca a las 12 h.
- `POST /api/admin/room` con `Authorization: Bearer`. Se eliminaron `/api/dev/room` y `DEV_ROOMS`.
- Socket de admin: `hello {role: "admin", adminToken}`. La caducidad se vuelve a comprobar en cada mensaje.
- Capa de permisos pura (`src/permissions.js`) con niveles `any`, `player`, `playerOrHost` y `admin`.
- Mensajes `player.kick` y `host.play` ("Jugar yo también"). El registro `isHost` va ligado a la sesión de admin y se mantiene al reconectar.
- `admin.html` real:
  - login;
  - crear sala o volver a una por código;
  - enlace copiable;
  - interruptor "Jugar yo también" con nombre;
  - lista de jugadores con botón "Sacar";
  - cambiar de sala y cerrar sesión.
  - La sesión y la sala abierta se guardan en `sessionStorage`.
- Pantalla del jugador: aviso "El anfitrión te sacó de la sala" y vuelta al formulario.
- La lista de jugadores pasó a ser un componente compartido (`public/js/ui/player-list.js`).

**Archivos creados/modificados:**
- `src/auth.js`, `src/permissions.js` — nuevos.
- `src/room.js`, `src/worker.js`, `src/players.js` (`addHostPlayer`).
- `public/js/shared/protocol.js`, `public/js/shared/validate.js` — mensajes, errores y códigos de cierre nuevos.
- `public/admin.html`, `public/js/admin/main.js`, `public/js/admin/session.js`.
- `public/js/ui/player-list.js`, `public/js/player/main.js`, `public/js/i18n/es.js`, `public/css/base.css`.
- `.dev.vars.example` — quitado `DEV_ROOMS`; nota sobre la longitud mínima de `SESSION_SECRET`.
- `test/auth.test.js`, `test/permissions.test.js` (nuevos); `test/validate.test.js`, `test/players.test.js` (ampliados).
- `AGENT.md` (§4 y §10), `PLAN.md` (casillas de la Fase 2).

**Decisiones tomadas (y por qué):**
- **Token sin estado** (firmado, no guardado en el servidor). Cualquier token válido administra cualquier sala, porque hay un solo anfitrión. Para cerrar todas las sesiones: cambiar `SESSION_SECRET`.
- **Caducidad de 12 h:** cubre una noche entera de juego sin volver a iniciar sesión.
- **Retraso en los fallos de login, sin bloqueo por IP:** un bloqueo real necesitaría estado compartido (otro Durable Object). Queda para la revisión de seguridad de la Fase 8. Mientras tanto, la defensa principal es una contraseña larga en producción.
- **Anfitrión sin token de jugador:** su registro se liga a la sesión de admin (`room.hostPlayerId`). Así funciona desde cualquier pestaña o dispositivo con sesión de admin, y un jugador no puede reanudarlo (un token vacío no se acepta nunca).
- **Nombre del anfitrión:** no puede coincidir con el de ningún jugador, ni siquiera desconectado, para no ocupar el lugar de nadie.
- **Desactivar "Jugar yo también"** borra su registro de jugador. En la Fase 3/6 habrá que revisar qué pasa con sus cartones a mitad de ronda (PLAN §3.8; hay un `TODO` en `onHostPlay`).
- **Expulsar** borra al jugador y le cierra la conexión, pero no lo veta: puede volver con el enlace. Es una familia; sirve sobre todo para limpiar duplicados o "fantasmas".
- **Admin que jugaba:** el anfitrión no usa `leave` (deja de jugar con `host.play`) y no puede expulsarse a sí mismo.
- **Pestañas "Control" / "Mis cartones":** se dejan para la Fase 3, que es cuando hay cartones (su casilla está en esa fase).
- **Salas antiguas:** al cargarse se completan los campos nuevos (`hostPlays`, `hostPlayerId`), así que las creadas en la Fase 1 siguen funcionando.

**Cómo probarlo en local:**
1. En `.dev.vars`: `ADMIN_USER`, `ADMIN_PASS` y `SESSION_SECRET` (32+ caracteres). La línea `DEV_ROOMS` ya no hace falta. Reiniciar `npm run dev`.
2. `npm test` → 54 tests en verde.
3. http://localhost:8787/admin → contraseña incorrecta: tarda ~1 s y dice "Usuario o contraseña incorrectos". Correcta: aparece "Tus salas".
4. "Crear sala nueva" → panel con código y enlace. Abrir el enlace en otra ventana (privada) y entrar como jugador: aparece en el panel.
5. Activar "Jugar yo también" con un nombre: el jugador ve 👑 con ese nombre. Probar con el nombre del jugador → "Ese nombre ya está en uso".
6. Recargar el panel: vuelve a la misma sala sin pedir contraseña, y el anfitrión sigue jugando con la misma identidad.
7. "Sacar" a un jugador: le sale "El anfitrión te sacó de la sala" y vuelve al formulario.
8. Mensaje de admin desde un jugador → `forbidden`. En la página del jugador (http://localhost:8787/?sala=CODIGO), abrir la consola (F12) y pegar:
   ```js
   const ws = new WebSocket(`ws://${location.host}/ws${location.search}`);
   ws.onmessage = (e) => console.log(e.data);
   ws.onopen = () => {
     ws.send(JSON.stringify({ t: 'hello', role: 'player', name: 'Pirata' }));
     setTimeout(() => ws.send(JSON.stringify({ t: 'player.kick', playerId: '0123456789abcdef' })), 500);
   };
   ```
   Debe verse `welcome`, `state` y luego `{"t":"error","code":"forbidden"}`. "Pirata" aparece en el panel; se puede sacar desde allí.

**Resultado de tests:** pasan (6 archivos, 54 tests). Además, 31 comprobaciones de extremo a extremo contra `wrangler dev` con secretos de prueba, en una copia del proyecto sin el `.dev.vars` del usuario. Todas pasan.

**Pendiente / problemas conocidos:**
- Sin bloqueo por IP tras muchos fallos de login (Fase 8).
- `.dev.vars` local del usuario: `SESSION_SECRET` sigue siendo el valor de ejemplo. Vale en local; en producción (Fase 9) usar uno aleatorio y una contraseña larga.

**Siguiente paso recomendado:**
- Tras la aprobación del usuario, empezar la **Fase 3**: cartones (`shared/cards.js` con tests, mensajes `cards.*`, constructor de cartones y pestaña "Mis cartones" del anfitrión).

---

## [2026-12-20] Fase 3 — Cartones
**Agente/herramienta:** Claude Code (VS Code)

**Qué se hizo:**
- `public/js/shared/cards.js` (lógica pura):
  - `checkGrid` valida cartones completos y parciales y devuelve la casilla del fallo;
  - `completeCard` y `randomCard` reciben el generador aleatorio por parámetro (en el servidor, el criptográfico);
  - `cardKey` sirve para detectar cartones idénticos.
- `src/card-ops.js`: añadir al azar, mixto y manual; quitar; regenerar; borrar todos los de un jugador. Controla el límite por jugador, el bloqueo fuera del `lobby` y los cartones idénticos en la sala.
- Mensajes `cards.random`, `cards.mixed`, `cards.manual`, `cards.remove`, `cards.regenerate` (acceso `playerOrHost`) y `settings.update` (admin, `maxCardsPerPlayer`). Respuesta `cards` solo al dueño. `players` incluye ahora `cardCount`.
- Interfaz compartida (`ui/card-view.js` y `ui/cards-panel.js`): carrusel horizontal con "Cambiar" y "Quitar", "Cartones al azar" con selector de cantidad, y editor de cartón.
  - En el editor se toca una casilla y se elige el número de un teclado limitado a su columna, con los ya usados en esa columna deshabilitados. Avanza solo a la siguiente casilla vacía.
  - Si quedan huecos, el botón dice "Completar el resto al azar" (mixto). Si está lleno, "Guardar cartón" (manual).
  - Los errores del servidor resaltan la casilla.
- Panel del anfitrión: pestañas "Control" / "Mis cartones" (solo con "Jugar yo también"; en pantallas de 60 rem o más se ven en dos columnas) y ajuste "Cartones por jugador".
- Icono de pestaña (`favicon.svg`).

**Archivos creados/modificados:**
- Nuevos: `public/js/shared/cards.js`, `src/card-ops.js`, `public/js/ui/card-view.js`, `public/js/ui/cards-panel.js`, `public/favicon.svg`, `test/cards.test.js`, `test/card-ops.test.js`.
- Modificados:
  - servidor: `src/room.js`, `src/players.js`, `src/permissions.js`, `src/random.js` (`newCardId`);
  - compartido: `public/js/shared/constants.js`, `protocol.js`, `validate.js`;
  - páginas: `public/index.html`, `public/admin.html`, `public/404.html`;
  - scripts de pantalla: `public/js/player/main.js`, `public/js/admin/main.js`, `public/js/ui/player-list.js`;
  - textos y estilos: `public/js/i18n/es.js`, `public/css/base.css`;
  - tests: `test/validate.test.js`, `test/players.test.js`, `test/permissions.test.js`;
  - documentación: `AGENT.md` (§4, §10), `PLAN.md`.

**Decisiones tomadas (y por qué):**
- **Un solo editor para mixto y manual:** rellenas las casillas que quieras; si dejas huecos se completan al azar, si las llenas todas es manual. Es más simple de entender en el móvil que elegir un "modo" antes. En el protocolo siguen siendo dos mensajes distintos, como en el plan.
- **`cards.regenerate`** (no estaba en el boceto): "regenerar un cartón" del plan, conservando su lugar en el carrusel.
- **Cartón "idéntico"** = mismos números en las mismas casillas, porque las figuras dependen de la posición. Se comprueba en toda la sala, no solo entre los de un jugador.
- **Bajar el límite** no borra cartones que ya existen; solo impide añadir más. Así no se pierde un cartón armado a mano.
- **`cardCount` público:** el anfitrión ve quién está listo para jugar. Nunca se envían los números de otros.
- **Salir, ser expulsado o dejar de jugar el anfitrión** borra sus cartones, que quedan libres para otros. Qué hacer a mitad de ronda sigue pendiente para la Fase 6 (`TODO` en `onHostPlay`).
- **Bloqueo:** todas las operaciones `cards.*` fallan con `cards_locked` fuera de `lobby`, y la interfaz oculta los botones. Como aún no existe `round.start`, solo se comprueba con tests; a mano, en la Fase 4.
- **Generador inyectado** en `shared/cards.js`: el navegador nunca genera cartones (servidor autoritativo) y los tests pueden usar uno determinista.

**Cómo probarlo en local:**
1. `npm test` → 88 tests en verde. Reiniciar `npm run dev` no hace falta (Wrangler recarga), pero conviene recargar las páginas.
2. Panel (http://localhost:8787/admin) → crear sala y abrir el enlace en el móvil o en una ventana privada.
3. Jugador: "Cartones al azar" 2 → "Dame cartones". Aparecen 2 cartones en carrusel horizontal; "2 de 4" arriba, y "🎴 2" junto a su nombre en el panel.
4. "Armar mi cartón": tocar casillas y elegir números (los ya usados en la columna salen tachados). Con huecos → "Completar el resto al azar". Para el manual, rellenar las 24 → "Guardar cartón".
5. "Cambiar" en un cartón: números nuevos en el mismo lugar. "Quitar": desaparece.
6. Intentar pasar del límite: el selector solo ofrece lo que cabe; al llegar a 4 sale "Ya tienes los 4 cartones permitidos".
7. En el panel, "Cartones por jugador" → 2: al jugador le cambia el contador al momento y conserva los que tenía.
8. Activar "Jugar yo también" → pestaña "Mis cartones" (en el móvil) o columna derecha (en pantalla ancha): mismas funciones que el jugador.
9. Cartón idéntico: armar a mano el mismo cartón en dos jugadores → el segundo recibe "Alguien de la sala ya tiene un cartón idéntico".

**Resultado de tests:** pasan (8 archivos, 88 tests; entre ellos 1000 cartones aleatorios validados y la cobertura de los 75 números). Además:
- 26 comprobaciones de extremo a extremo contra `wrangler dev`: privacidad de cartones, límite, duplicados, errores con casilla, mixto, regenerar, anfitrión, reconexión, expulsión;
- prueba de interfaz en Chrome sin pantalla (por el protocolo de DevTools, sin dependencias nuevas) en tamaño móvil y escritorio: unirse, pedir cartones, editor mixto, pestañas del anfitrión. Sin errores de consola.

**Pendiente / problemas conocidos:**
- El bloqueo de cartones durante la ronda solo se puede comprobar a mano a partir de la Fase 4.
- Los scripts de prueba de extremo a extremo y de interfaz son temporales (no versionados). Si se quieren conservar, podrían ir a `scripts/` en la Fase 8 junto con `simulate.js`.

**Siguiente paso recomendado:**
- Tras la aprobación del usuario, empezar la **Fase 4**: `round.start`, `ball.draw`, `ball.undo`, bombo animado, marcado y voz opcional.

---

## [2026-12-20] Fase 4 — Bombo y sorteo
**Agente/herramienta:** Claude Code (VS Code)

**Qué se hizo:**
- `src/game-ops.js` (puro, con tests):
  - `startRound`, `cancelRound`;
  - `drawBall`: azar seguro entre las bolas restantes en el momento de sacar, separación mínima de 3 s;
  - `undoBall`: quita la bola de las marcas de todos;
  - `markCell`: solo números cantados, desmarcar siempre;
  - `setAutoMark`: al activarlo, marca lo ya cantado.
- Mensajes `round.start`, `round.cancel`, `ball.draw`, `ball.undo`, `mark`, `prefs` y respuestas `ball.drawn` / `ball.undone`. Ajustes nuevos `ballDisplaySeconds` (3-15, defecto 6) y `showHistoryToPlayers` (defecto no). Las marcas se guardan en cada cartón; `autoMark`, en el registro del jugador.
- El `state` trae la ronda, el número de bolas, la última bola con `agoMs` y el historial solo si corresponde. Así, al recargar a mitad del giro o de la bola, el cliente retoma la secuencia donde va.
- Interfaz:
  - `ui/drum.js`: jaula SVG con bolitas de adorno que gira 2,5 s; después, bola-adorno grande con letra y número que se oculta tras N segundos. Con `prefers-reduced-motion`, sin giro.
  - `ui/board.js`: tablero 1-75 con la última bola en dorado.
  - `ui/voice.js`: voz sintética opcional, apagada por defecto y guardada en cada dispositivo. Prefiere voz es-VE, luego es-419 y luego cualquier español.
  - Marcado tocando el cartón. Si el número no ha salido, la casilla tiembla y aparece "Ese número todavía no ha salido".
  - Interruptor "Marcar automáticamente".
  - Línea de estado ("¡Ronda 1 en marcha! Han salido 3 bolas.") e historial de bolitas si el anfitrión lo permite.
- Panel del anfitrión:
  - el bombo va encima de las pestañas, para verse también en "Mis cartones";
  - sección "Partida" con "Empezar ronda", "Sacar bolita" (se desactiva mientras gira), tablero, historial, "Deshacer última bola" y "Anular ronda" (ambos con confirmación);
  - ajustes de segundos de bola e historial para los jugadores.

**Archivos creados/modificados:**
- Nuevos: `src/game-ops.js`, `public/js/ui/drum.js`, `public/js/ui/board.js`, `public/js/ui/voice.js`, `test/game-ops.test.js`.
- Modificados:
  - servidor: `src/room.js`, `src/card-ops.js` (marcas), `src/players.js` (`autoMark`), `src/permissions.js`;
  - compartido: `public/js/shared/constants.js`, `protocol.js`, `validate.js`;
  - componentes: `public/js/ui/card-view.js` (modo marcado), `public/js/ui/cards-panel.js`;
  - pantallas: `public/js/player/main.js`, `public/js/admin/main.js`, `public/index.html`, `public/admin.html`;
  - textos y estilos: `public/js/i18n/es.js`, `public/css/base.css`;
  - tests: `test/validate.test.js`, `test/permissions.test.js`, `test/card-ops.test.js`;
  - documentación: `AGENT.md` (§4, §10), `PLAN.md`.

**Decisiones tomadas (y por qué):**
- **`round.cancel` ("Anular ronda")**, no estaba en el plan. Sin él no había forma de volver al lobby hasta la Fase 6, y sirve siempre (ronda empezada por error). En la Fase 6, el cierre normal será `round.close` → `round.next`.
- **Desmarcar** (`mark` con `on: false`): en el móvil es fácil tocar la casilla equivocada.
- **Marcar en pausa también** (para la Fase 6): que no se pierda un número cantado justo antes de que alguien diga bingo.
- **Deshacer pone a cero la separación mínima:** después de corregir, se puede sacar otra bola enseguida.
- **Bolas del anfitrión en el tablero:** el anfitrión las ve al instante; los jugadores ven el giro primero. El historial de los jugadores se actualiza al revelarse la bola, no antes.
- **Historial oculto ≠ secreto:** cada bola se envía a todos en `ball.drawn` (hay que verla), así que un cliente modificado podría apuntarlas. Además, `not_called` al marcar dice si un número ha salido. Ocultar el historial es una regla del juego para la familia, no una medida de seguridad. Lo que sí sigue siendo secreto: las bolas que quedan y el orden futuro (se elige al sacar).
- **`agoMs` calculado en el servidor:** el cliente retoma el giro o la bola sin depender de que su reloj esté bien.
- **Colores de las bolas por letra** (B y G rojas, I y O verdes, N dorada) para distinguirlas de un vistazo. El diseño definitivo es de la Fase 7.

**Cómo probarlo en local:**
1. `npm test` → 105 tests en verde. Recargar las páginas abiertas.
2. Panel: crear sala, abrir el enlace en el móvil o en una ventana privada, entrar y pedir cartones.
3. Panel → "Empezar ronda". Al jugador: "¡Ronda 1 en marcha!" y los cartones bloqueados (no se pueden cambiar).
4. "Sacar bolita": en las dos pantallas el bombo gira ~2,5 s y sale la bola grande, que se oculta a los 6 s. El botón no deja volver a pulsar hasta pasados 3 s. En el panel aparece en el tablero (dorada) y en "Han salido".
5. Jugador: tocar un número que no ha salido → tiembla y avisa. Tocar uno que salió → se pone verde. Tocarlo otra vez → se desmarca.
6. Activar "Marcar automáticamente" → se marcan solos los ya cantados y los siguientes.
7. Recargar la página del jugador (también durante el giro): mismas marcas y estado, y la bola sigue donde iba.
8. "Voz que canta los números" (jugador o panel): dice "Voz activada" y luego canta cada bola ("ge, 55").
9. Ajustes: segundos de bola → 10; "Los jugadores ven las bolas que han salido" → al jugador le aparece la fila de bolitas.
10. "Deshacer última bola" → confirma, la bola desaparece del tablero y de las marcas de todos.
11. "Anular ronda" → vuelve a la sala de espera con los mismos cartones, ya desbloqueados (aquí se comprueba a mano el bloqueo de la Fase 3).
12. Movimiento reducido: con "reducir movimiento" activado en el sistema, la bola aparece sin giro.

**Resultado de tests:** pasan (9 archivos, 105 tests). Además:
- 24 comprobaciones de extremo a extremo contra `wrangler dev`: permisos, bloqueo, sorteo idéntico para todos, doble clic, marcado, autoMarcado, reconexión, historial, deshacer, anular;
- prueba de interfaz en Chrome sin pantalla, en móvil y escritorio: giro → bola, marcar, número no cantado, marcado automático, recarga durante la bola, tablero, cooldown del botón, movimiento reducido. Sin errores de consola.

**Pendiente / problemas conocidos:**
- La voz sintética no se puede probar sin pantalla: comprobarla a mano en el móvil (iOS exige que el interruptor se pulse antes de que pueda hablar, y la calidad de la voz depende del dispositivo).
- Sonidos del bombo: Fase 7.

**Siguiente paso recomendado:**
- Tras la aprobación del usuario, empezar la **Fase 5**: catálogo de figuras (`shared/patterns.js`) y de premios, selector y editor de figura, y resaltado de la figura en los cartones.

## [2026-12-20] Fase 5 — Figuras y premios
**Agente/herramienta:** Claude Code (Claude Opus 5.5)

**Qué se hizo:**
- `shared/patterns.js`: catálogo completo de PLAN §3.6 (32 figuras en 7 categorías) más la **figura personalizada**. Casillas como índices 0-24 (fila×5+columna) y tres tipos:
  - `shape` (casillas fijas),
  - `anyOf` (cualquier línea, cualquier fila/columna/diagonal, sello postal),
  - `lines` (doble línea: al menos 2 de las 12 líneas).
- Funciones puras: `isPatternComplete(pattern, grid, called)`, `completedAt(pattern, grid, balls)` (número de bola con el que se completó, para la Fase 6), `resolvePattern`, `normalizeCustomCells`, `targetCells` (casillas a resaltar) y `previewFrames` (cuadros de la mini-vista previa).
- `shared/prizes.js`: catálogo de PLAN §3.7 (títulos, poderes, retos, banquete con emoji y cupones). Los textos van en `es.js`. `isTitle` queda listo para el Salón de la Fama.
- `src/round-setup.js` (puras): `setPattern` (solo entre rondas) y `setPrize` (catálogo, texto propio, sorpresa elegida en el servidor o sin premio; se puede cambiar en cualquier momento).
- Mensajes nuevos `pattern.set` y `prize.set` (solo admin); el `state` trae `setup: {pattern, prize}`. Errores nuevos: `bad_pattern`, `bad_prize`, `prize_text_invalid`. Las salas guardadas antes reciben "cualquier línea" y sin premio.
- Interfaz:
  - jugador: caja **"Esta ronda"** con la mini-cuadrícula (las figuras con varias opciones van alternando; quieta con movimiento reducido o pestaña oculta), el nombre de la figura y el premio. En los cartones se resaltan en crema dorado las casillas que cuentan (solo en figuras fijas; en "cualquier línea" no hay casillas fijas que resaltar);
  - anfitrión: caja **"Figura y premio"** con un desplegable por categorías y la vista previa al lado, el **editor de figura personalizada** (tocar casillas → "Usar esta figura"), un desplegable de premios con "Escribir uno propio…" y el botón **"🎁 Premio sorpresa"**. Con la ronda en marcha el selector de figura queda bloqueado y el editor se oculta.

**Archivos creados/modificados:**
- Nuevos: `public/js/shared/patterns.js`, `public/js/shared/prizes.js`, `src/round-setup.js`, `public/js/ui/pattern-view.js`, `public/js/admin/setup-box.js`, `test/patterns.test.js`, `test/round-setup.test.js`.
- Modificados:
  - servidor: `src/room.js`, `src/permissions.js`;
  - compartido: `public/js/shared/protocol.js`, `validate.js` (`validatePrizeText` y forma de los mensajes nuevos);
  - componentes y pantallas: `public/js/ui/card-view.js` (opción `highlight`), `public/js/ui/cards-panel.js`, `public/js/player/main.js`, `public/js/admin/main.js`, `public/index.html`, `public/admin.html`;
  - textos y estilos: `public/js/i18n/es.js` (`round`, `patterns`, `prizes`, errores y textos del panel), `public/css/theme.css`, `public/css/base.css`;
  - tests: `test/validate.test.js`, `test/permissions.test.js`;
  - documentación: `AGENT.md` (§4, §10), `PLAN.md`.

**Decisiones tomadas (y por qué):**
- **Firma `isPatternComplete(pattern, grid, called)`** en vez de `(card, calledSet)` del plan: la figura es un parámetro (cambia cada ronda y puede ser personalizada). Se evalúa contra las bolas cantadas, no contra las marcas, como pide §5 de AGENT.
- **La casilla libre cuenta siempre**: la fila 3 y la columna N se completan con 4 bolas. Una figura personalizada de solo el centro se rechaza (sería bingo sin sacar bolas).
- **La figura solo cambia entre rondas; el premio, cuando sea:** cambiar la figura a mitad de partida no sería justo; el premio sí puede anunciarse tarde.
- **"Premio sorpresa" lo elige el servidor** (mismo generador seguro), y todos ven el resultado a la vez.
- **Premio propio:** 1-80 caracteres, mismas reglas que los nombres (sin `<` `>` ni caracteres de control o dirección) y se pinta siempre con `textContent`.
- **Nombres de algunas figuras** ajustados para el desplegable ("Línea horizontal: fila 1", "Equis (X)", "Arbolito de Navidad"). Se cambian solo en `es.js`.
- **Resaltado:** solo en figuras fijas. En las de "cualquiera de…" se ve la mini-vista previa animada.

**Cómo probarlo en local:**
1. `npm test` → 181 tests en verde. Recargar las páginas abiertas (el panel y los jugadores).
2. Panel: crear sala. Debajo de "Partida" aparece **"Figura y premio"** con "Cualquier línea" y "Sin premio". El jugador ve la caja **"Esta ronda"** con la mini-cuadrícula alternando líneas.
3. En el panel, elegir "Navideñas → Arbolito de Navidad": el jugador ve el arbolito y, en sus cartones, las casillas del arbolito resaltadas.
4. Elegir "Libre → Figura personalizada": aparece la cuadrícula; tocar casillas y "Usar esta figura". El jugador la ve al momento. Probar "Usar esta figura" sin casillas: el botón está desactivado.
5. Premio: elegir uno del catálogo (por ejemplo "🫔 Una hallaca"); luego "Escribir uno propio…", escribir un texto y "Guardar premio"; luego "🎁 Premio sorpresa". El jugador ve cada cambio. Escribir `<b>hola</b>` como premio → mensaje de error.
6. "Empezar ronda": el selector de figura queda bloqueado (el premio se puede cambiar todavía). "Anular ronda" → se puede cambiar la figura otra vez.
7. Recargar el jugador y el panel: conservan figura y premio.
8. Con "reducir movimiento" activado en el sistema, la mini-cuadrícula no se anima.

**Resultado de tests:** pasan (11 archivos, 181 tests): dibujo exacto de cada figura fija, cada figura completa con sus bolas e incompleta si falta cualquiera, cada opción de las de "cualquiera de", doble línea, cartones aleatorios, `completedAt`, figura personalizada, catálogo de premios y textos en `es.js`. Además:
- 17 comprobaciones de extremo a extremo contra `wrangler dev`: permisos, figuras del catálogo y personalizadas, errores, premios de los cuatro tipos, bloqueo durante la ronda y reconexión;
- prueba de interfaz en Chrome sin pantalla (móvil y escritorio): caja "Esta ronda", animación, resaltado en el cartón, editor personalizado, premio propio con caracteres especiales, sorpresa, bloqueo y movimiento reducido. Sin errores de consola.

**Pendiente / problemas conocidos:**
- La evaluación de bingos con estas figuras (botón "¡BINGO!", "completado en la bola #X") es de la Fase 6; las funciones ya están listas.
- El poder "Elige la figura de la próxima ronda" se cumple a mano: el anfitrión elige la que diga el ganador.

**Siguiente paso recomendado:**
- Tras la aprobación del usuario, empezar la **Fase 6**: cantar bingo, validación y ganadores.

## [2026-12-20] Fase 5 (ajustes) — Marcado automático, premio sorpresa y jugada rápida
**Agente/herramienta:** Claude Code (Claude Opus 5.5)

**Qué se hizo** (a petición del usuario, tras probar la Fase 5 y antes de la 6):
- **Marcado automático controlado por el anfitrión:** ajuste nuevo `allowAutoMark` (apagado por defecto). Si está apagado, el jugador no ve el interruptor, `prefs {autoMark: true}` devuelve `auto_mark_off` y el servidor no marca nada solo. Si el anfitrión lo permite, cada jugador decide. Permitirlo a mitad de ronda pone al día a quien ya lo tenía activado.
- **Premio sorpresa:** ajuste nuevo `showPrizeToPlayers` (apagado por defecto). Si está apagado, el servidor envía a los jugadores `{kind: 'hidden'}` en lugar del premio: el texto no sale del servidor. El jugador ve "🎁 ¡Es sorpresa! Se sabrá cuando alguien gane." El anfitrión lo ve siempre.
- **Jugada rápida:** en las figuras Columna B, I, N, G u O, casilla "Jugada rápida: solo salen bolas de la G", marcada por defecto (`pattern.fast`). El servidor sortea solo entre las 15 bolas de esa letra. El jugador ve "⚡ Jugada rápida…" en "Esta ronda" y el panel cuenta "Bola N de 15". Como la figura no se cambia con la ronda en marcha, el bombo y la figura no se pueden desajustar.

**Archivos modificados:** `src/game-ops.js` (`autoMarkAllowed`, `catchUpAutoMark`, `drawBall` con `pool`), `src/round-setup.js`, `src/room.js`, `public/js/shared/patterns.js` (`columnOf`, `ballPool`), `protocol.js`, `validate.js`, `public/js/ui/cards-panel.js`, `public/js/ui/pattern-view.js`, `public/js/admin/setup-box.js`, `public/js/admin/main.js`, `public/js/player/main.js`, `public/admin.html`, `public/js/i18n/es.js`, `public/css/base.css`, tests (`game-ops`, `round-setup`, `validate`), `AGENT.md` (§5, §10), `PLAN.md`.

**Decisiones tomadas (y por qué):**
- Si el anfitrión deja de permitir el marcado automático, la preferencia del jugador se guarda pero no actúa; al volver a permitirlo, se recupera sin que el jugador tenga que hacer nada.
- Con premio oculto y "sin premio", el jugador ve "Sin premio" (no "sorpresa"): no tiene sentido crear expectativa.
- La revelación del premio al haber ganador se hará en la Fase 6.

**Cómo probarlo en local:**
1. `npm test` → 187 en verde. Recargar panel y jugadores.
2. Jugador: no aparece "Marcar automáticamente". Panel → Ajustes → "Los jugadores pueden marcar automáticamente" → al jugador le aparece el interruptor.
3. Panel: elegir un premio. El jugador ve "🎁 ¡Es sorpresa!…". Activar "Los jugadores ven el premio" → lo ve.
4. Panel: elegir "Columna G" → casilla "Jugada rápida" marcada; el jugador ve "⚡ Jugada rápida: solo salen bolas de la G". Empezar ronda y sacar bolas: todas del 46 al 60 y el panel cuenta "Bola N de 15". Anular, desmarcar la casilla, empezar otra vez: salen bolas de cualquier letra.

**Resultado de tests:** pasan (11 archivos, 187 tests). 16 comprobaciones de extremo a extremo y prueba de interfaz en Chrome sin pantalla, sin errores de consola.

**Pendiente / problemas conocidos:**
- Propuesta del usuario para la Fase 6: **premios intermedios** en la misma ronda (p. ej. primero columna G con premio, y se sigue jugando a cartón lleno con las mismas bolas). Es posible; se decide al empezar la Fase 6.

**Siguiente paso recomendado:**
- Tras la aprobación del usuario, empezar la **Fase 6**.

## [2026-12-20] Fase 6 — Cantar bingo, validación, ganadores y premios intermedios
**Agente/herramienta:** Claude Code (Claude Opus 5.5)

**Qué se hizo:**
- `src/claims.js` (funciones puras): `claimBingo`, `resolveClaim`, `closeStage`, `pauseRound`, `resumeRound`, `nextRound`, `resetRoom`, `dropPendingClaims`.
  - Al cantar, la partida se pausa y el servidor calcula con las bolas cantadas si el cartón está completo y con qué bola (`completedAt`).
  - Cola por orden de llegada. Empates: todos los válidos ganan y comparten premio.
  - Si todos los bingos son falsos, la partida sigue sola, salvo que la pausa la pidiera el anfitrión.
  - Descalificación opcional por bingo falso (ajuste `disqualifyOnFalseBingo`, apagado por defecto).
- **Bingo del anfitrión:** lo resuelve el servidor en el acto y se anuncia a todos. El panel no puede cambiarlo (`claim_auto`). Si es falso, la partida ni se para.
- **Premios intermedios por etapas** (pedido por el usuario): `stages.set` (1-3).
  - Cada etapa tiene su figura y su premio (`pattern.set` / `prize.set` con `stage`).
  - Al anunciar el ganador de una etapa se sigue con las mismas bolas en la siguiente. Las bolas de una etapa cerrada no se pueden deshacer.
  - Con varias etapas no hay jugada rápida.
  - El premio oculto de cada etapa se revela al anunciar su ganador.
- **Salón de la Fama** de la sesión: ronda, etapa, figura, ganadores y premio (máx. 100 entradas). "Reiniciar sala" lo vacía.
- `patterns.js`: `winningCells` (las casillas con las que se completó, para el panel).
- Mensajes nuevos:
  - cliente → servidor: `bingo.claim`, `claim.resolve`, `stage.close`, `round.pause`, `round.resume`, `round.next`, `room.reset`, `stages.set`;
  - servidor → cliente: `claim.new`, `claim.resolved`, `stage.won`;
  - el `state` trae además `setup.stages/current`, `claims` y `hall`.
- Interfaz del jugador (y del anfitrión cuando juega):
  - botón grande **"¡BINGO!"** que siempre pide elegir el cartón; sirve de confirmación para que un toque sin querer no pare la partida;
  - avisos para todos ("🔔 ¡María cantó BINGO! Verificando…", "✅ válido", "❌ falso, ¡seguimos!");
  - anuncio de ganador con confeti (sin confeti con movimiento reducido) y "¡GANASTE!" para quien gana;
  - estado "Partida en pausa: verificando el bingo de…";
  - caja "Esta ronda" con la lista de etapas;
  - Salón de la Fama.
- Panel del anfitrión:
  - "Bingos cantados": cartón con los números cantados marcados y las casillas ganadoras resaltadas, y "✔ Completo desde la bola #X (ahora vamos por la #Y)" o "✘ NO está completo";
  - aviso si se cantó tarde;
  - botones Válido / Falso y "🎉 Anunciar ganador";
  - Pausar / Reanudar, "Nueva ronda" al terminar y "Reiniciar sala" en ajustes;
  - número de etapas y un editor por etapa;
  - "Sacar bolita" bloqueado en pausa;
  - dejar de jugar con la ronda en marcha pide confirmación (resuelve el TODO de la Fase 3).
- Al terminar la ronda, las marcas siguen visibles en el cartón (sin poder tocarlas).

**Archivos creados/modificados:**
- Nuevos:
  - servidor y tests: `src/claims.js`, `test/claims.test.js`;
  - interfaz: `public/js/admin/claims-view.js`, `public/js/ui/announce.js`, `public/js/ui/confetti.js`, `public/js/ui/game-events.js`, `public/js/ui/hall.js`.
- Modificados:
  - servidor: `src/room.js` (con migración de salas guardadas en formato de la Fase 5), `src/round-setup.js`, `src/game-ops.js`, `src/permissions.js`;
  - compartido: `public/js/shared/protocol.js`, `validate.js`, `patterns.js`, `constants.js` (`MAX_STAGES`);
  - componentes: `public/js/ui/cards-panel.js`, `pattern-view.js`;
  - panel: `public/js/admin/setup-box.js`, `public/js/admin/main.js`;
  - jugador: `public/js/player/main.js`;
  - HTML: `public/index.html`, `public/admin.html`;
  - textos y estilos: `public/js/i18n/es.js`, `public/css/base.css`;
  - tests: `test/round-setup.test.js`, `test/patterns.test.js`, `test/validate.test.js`, `test/permissions.test.js`;
  - documentación: `AGENT.md` (§4, §5, §10), `PLAN.md`.

**Decisiones tomadas (y por qué):**
- **Cerrar la etapa es un paso explícito del anfitrión** ("Anunciar ganador"), no automático al validar. Así, quien cante justo después con la misma bola entra en el empate, y el anfitrión decide cuándo anunciarlo en la videollamada.
- **Una reclamación pendiente por jugador** y tope de 300 por ronda, para que nadie pueda bloquear la partida a base de bingos.
- **El anfitrión puede dar por válido un bingo que el servidor ve incompleto** (y al revés): el plan dice que decide él. El panel le muestra el cálculo del servidor bien visible.
- **Con un bingo pendiente o un ganador sin anunciar no se puede deshacer ni reanudar:** cambiaría la validez de lo que se está revisando.
- Si quien cantó sale o es expulsado, su bingo pendiente desaparece y, si era el único, la partida sigue.
- Las etapas solo se cambian entre rondas (igual que las figuras); los premios, cuando sea.
- **`src/room.js` tiene ~800 líneas.** Funciona y la lógica está en módulos puros, pero conviene partirlo por responsabilidades (jugadores, cartones, partida, bingo). Lo propongo para la Fase 8 (robustez), para no mezclarlo con cambios visibles.

**Cómo probarlo en local:**
1. `npm test` → 213 tests en verde. Recargar panel y jugadores (mejor 2-3 jugadores: móvil + ventanas privadas).
2. Panel → "Figura y premio": poner **2 etapas**, Etapa 1 "Cualquier línea" con un premio, Etapa 2 "Cartón lleno" con otro. El jugador ve la lista de etapas y los premios como 🎁 sorpresa.
3. (Opcional) Ajustes → "Quien cante un bingo falso queda fuera de esa ronda".
4. Empezar ronda, sacar un par de bolas. Un jugador pulsa **¡BINGO!**, elige cartón → todos ven "🔔 ¡… cantó BINGO!", la partida se pausa y "Sacar bolita" se bloquea.
5. Panel: aparece el cartón con "✘ NO está completo" → **Falso**. Todos ven "❌ … era falso. ¡Seguimos!" y la partida sigue sola.
6. Seguir sacando hasta que alguien tenga línea y cante. El panel muestra "✔ Completo desde la bola #X" con la línea resaltada → **Válido** → **🎉 Anunciar ganador y seguir a la siguiente etapa**: confeti, ganador, premio revelado, y se sigue a cartón lleno con las mismas bolas. Aparece en el Salón de la Fama.
7. **Empate:** que dos jugadores canten seguidos y validar los dos → el anuncio dice "¡Empate!…".
8. **Anfitrión que juega:** activar "Jugar yo también", pedir cartón antes de empezar y cantar bingo desde "Mis cartones": se resuelve solo y se anuncia a todos.
9. Terminar la última etapa → "Fin de la ronda" → **Nueva ronda** (sala de espera, cartones desbloqueados, premios ocultos otra vez). **Pausar / Reanudar** y **Reiniciar sala** (vacía el Salón de la Fama).
10. Recargar el jugador o el panel en mitad de una verificación: se recupera el estado (pausa, bingos, Salón de la Fama).

**Resultado de tests:** pasan (12 archivos, 213 tests). Incluyen reclamaciones concurrentes, empates, el anfitrión, etapas, pausas y estados de sala. Además:
- 28 + 5 comprobaciones de extremo a extremo contra `wrangler dev`: ronda completa con 3 jugadores, bingo falso con descalificación, línea válida, etapas, pausa, salida con bingo pendiente, cartón lleno, nueva ronda, reinicio, empate y bingo del anfitrión;
- migración de una sala guardada en formato de la Fase 5;
- prueba de interfaz en Chrome sin pantalla (móvil y escritorio): selector de cartón, avisos, panel de validación con casillas resaltadas, anuncio con confeti, Salón de la Fama y nueva ronda. Sin errores de consola.

**Pendiente / problemas conocidos:**
- Partir `src/room.js` (Fase 8).
- Sonidos (Fase 7). El diseño de los avisos y el confeti es funcional; el pulido visual es de la Fase 7.

**Siguiente paso recomendado:**
- Tras la aprobación del usuario, empezar la **Fase 7**: tema navideño venezolano, sonido y vista de proyección.

## [2026-12-20] Fase 7 — Tema navideño venezolano, sonido y vista TV
**Agente/herramienta:** Claude Code (Claude Opus 5.5)

**Qué se hizo:**
- **Fuentes OFL autoalojadas** en `public/fonts/`:
  - Nunito (texto, variable 200-1000) y Pacifico (logo y "¡BINGO!");
  - recortadas a latín y español (unos 30 KB cada una), con sus licencias.
- **Tema** en `theme.css` (nuevas variables de noche y luces) y `base.css`:
  - cielo nocturno con estrellas y guirnalda de luces que parpadea (quieta con "reducir movimiento");
  - fila de adornos: estrella de aguinaldo, cuatro, maracas, pesebre, hallaca y pan de jamón (SVG propios en `public/img/deco/`).
- **Bolas como bolas de árbol de Navidad** con gancho dorado y letra y número en dorado. Las de la N son azul noche.
- **Fichas de marcado** a elegir en "Mis cartones": Clásica, Hallaca, Pan de jamón o Estrella. Es una preferencia de cada dispositivo (`localStorage`) y solo cambia el aspecto de la casilla marcada.
- **Sonidos sintetizados** con Web Audio en `public/js/ui/sound.js`:
  - giro del bombo, caída de la bola, campana de bingo, válido, falso y fanfarria;
  - interruptor "Sonidos del juego" en jugador, panel y TV, guardado por dispositivo, encendido por defecto.
- **Audios propios:** en `public/audio/sounds.json` se puede poner el nombre de un archivo de `public/audio/` para cada sonido. Si falla, se usa el sintetizado.
- **Vista TV** en `/tv` (botón "📺 Vista para compartir pantalla" del panel):
  - muestra el bombo grande, la figura y el premio, las últimas bolas, los avisos con confeti, el Salón de la Fama y el enlace para entrar;
  - enseña solo lo que ven los jugadores: el historial si está permitido, y el premio solo si es visible o ya hay ganador.
- **Textos con sabor local** (sala de espera, fin de ronda, Salón de la Fama vacío).
- **Arreglo:** la caja "Figura y premio" del panel se salía de la tarjeta en escritorio. Un `fieldset` crece por defecto hasta su contenido; ahora tiene `min-width: 0`.

**Archivos creados/modificados:**
- nuevos:
  - `public/fonts/*`, `public/img/deco/*.svg`, `public/audio/sounds.json`;
  - `public/js/ui/sound.js`, `public/js/tv/main.js`, `public/tv.html`, `public/css/tv.css`;
- modificados:
  - `public/css/theme.css`, `public/css/base.css`;
  - `public/index.html`, `public/admin.html`;
  - `public/js/player/main.js`, `public/js/admin/main.js`;
  - `public/js/ui/cards-panel.js`, `public/js/ui/game-events.js`, `public/js/i18n/es.js`;
- documentación: `AGENT.md` (§4), `PLAN.md`.

**Decisiones tomadas (y por qué):**
- **Pacifico en lugar de Lobster** para el logo. Lobster tiene "Reserved Font Name", y la licencia OFL no deja publicar una versión recortada con ese nombre. Pacifico no tiene esa restricción.
- **La vista TV usa la sesión del anfitrión y no envía nada salvo `hello`.** No hace falta tocar el servidor ni crear un rol nuevo. Se abre con `window.open` desde el panel, que copia `sessionStorage` a la ventana nueva. Abierta a mano sin sesión, pide abrirla desde el panel.
- **La TV oculta en el navegador lo que los jugadores no ven** (premio sorpresa, historial). Recibe el estado de admin porque es el anfitrión, en su propio ordenador, quien la comparte. Por eso no se envía a nadie más.
- **El sonido está encendido por defecto** (el plan solo pide poder silenciarlo). Solo suena después del primer toque o tecla, que es lo que exigen los navegadores. El giro no suena con "reducir movimiento".
- **Las fichas temáticas son solo visuales y por dispositivo.** No pasan por el servidor.

**Cómo probarlo en local:**
1. `npm test` → 213 tests en verde. `npm run dev` y recargar con Ctrl+Shift+R, para que el navegador no use CSS viejo.
2. Jugador (móvil): ver las luces arriba, la fila de adornos y el título en letra Pacifico.
3. Pedir un cartón. Con la ronda en marcha, marcar un número y probar las fichas Hallaca, Pan de jamón y Estrella.
4. Sacar bolas: debe sonar el giro y la caída. Cantar bingo: campana; válido o falso: su sonido; anunciar ganador: fanfarria con confeti.
5. Quitar "Sonidos del juego": silencio total, y se recuerda al recargar.
6. Panel → **📺 Vista para compartir pantalla**: se abre una ventana con el bombo grande, la figura y el premio (🎁 si es sorpresa), el enlace para entrar y los avisos. Compartir esa ventana en la videollamada.
7. (Opcional) Activar "reducir movimiento" en el sistema: luces quietas y sin animaciones.
8. (Opcional) Audios propios: copiar un `campana.mp3` en `public/audio/` y poner `"bingo": "campana.mp3"` en `public/audio/sounds.json`.

**Resultado de tests:** pasan (12 archivos, 213 tests; esta fase no cambia el servidor). Además, prueba de interfaz en Chrome sin pantalla (móvil y escritorio):
- fuentes cargadas, fichas, interruptor de sonido guardado;
- vista TV con historial y premio oculto, TV sin sesión;
- panel sin desbordes con 2 etapas, luces quietas con movimiento reducido;
- sin errores de consola.

**Pendiente / problemas conocidos:**
- Partir `src/room.js` (Fase 8).
- Los sonidos se han comprobado sin errores, pero no se han escuchado en un dispositivo real: conviene que el usuario los escuche y diga si alguno molesta.

**Siguiente paso recomendado:**
- Tras la aprobación del usuario, empezar la **Fase 8**: robustez y pruebas de carga.

## [2026-12-20] Fase 8 — Pulido, accesibilidad, robustez y seguridad
**Agente/herramienta:** Claude Code (Claude Opus 5.5)

**Qué se hizo:**
- **`src/room.js` partido** (de 806 a unas 690 líneas), con la lógica sacada a módulos puros con tests:
  - `room-state.js`: estado inicial, migración de guardados antiguos y caducidad;
  - `room-view.js`: qué ve cada rol; los tests comprueban que a un jugador nunca le llegan tokens, cartones ajenos, el historial oculto, premios sorpresa ni datos de admin.
- **Limpieza de salas:** alarma del Durable Object. Una sala con 24 h sin actividad se borra entera y quien siga conectado recibe `room_not_found`.
  - `ROOM_IDLE_MINUTES` en `.dev.vars` sirve para probarlo en local.
  - La actividad no mueve la alarma (sería una escritura por mensaje): si suena antes de tiempo, se reprograma.
- **Letra y contraste:**
  - Letra normal, grande o extra grande, y alto contraste, en "🔍 Letra más grande y contraste" (jugador y panel). La vista TV usa la misma elección del ordenador del anfitrión.
  - Archivos: `ui/display-prefs.js` y `css/a11y.css`.
  - Botones y casillas pequeñas suben a 44 px como mínimo. Con un solo cartón, ocupa todo el ancho.
- **Pantalla encendida** (Wake Lock) mientras se está en la sala, en el jugador, el panel y la TV.
- **Reconexión:**
  - Al volver a la pestaña o recuperar la red, se comprueba la conexión con un ping. Si no contesta en 4 s, se abandona y se reconecta en el acto, sin esperar los 50 s.
  - Lo que se toca sin conexión (marcar, ¡BINGO!, sacar bola…) no se envía ni se guarda para después: se avisa "Sin conexión: no se envió…".
- **`npm run simulate`** (`scripts/simulate.js`) hace una partida con 1-100 bots:
  - los bots entran, piden cartones (algunos mixtos), un tercio marca solo y el resto a mano;
  - cantan bingos válidos y falsos;
  - hay cortes de conexión de bots y del anfitrión con un bingo pendiente;
  - el anfitrión-bot valida y anuncia ganadores, con una o dos etapas;
  - al final comprueba la ronda, el Salón de la Fama y que cada casilla tenga la marca correcta en el servidor.
  - Usa el WebSocket incluido en Node 22: **no hace falta la dependencia `ws`** prevista en el plan.
- **Revisión de seguridad** (checklist de §6). Todo lo que se exige se cumple. Además se añadió:
  - `public/_headers` con CSP de solo el propio sitio, `frame-ancestors 'none'` (el panel no se puede meter en un iframe), `nosniff` y `no-referrer`;
  - límite de mensajes por socket (`src/rate-limit.js`: ráfaga de 30 y 10 por segundo; el exceso se descarta y se avisa una vez con `rate_limited`);
  - lectura por trozos con límite del cuerpo del login (antes, un envío por trozos sin `Content-Length` se leía entero).
- **`README.md`** para el anfitrión, en español: preparación, la partida paso a paso y consejos.

**Archivos creados/modificados:**
- servidor:
  - nuevos: `src/room-state.js`, `src/room-view.js`, `src/rate-limit.js`;
  - modificados: `src/room.js`, `src/worker.js`;
- cliente:
  - nuevos: `public/js/ui/display-prefs.js`, `public/js/ui/wake-lock.js`, `public/css/a11y.css`, `public/_headers`;
  - modificados: `public/js/net/socket.js`, `public/js/{player,admin,tv}/main.js`, `public/{index,admin,tv}.html`, `public/css/base.css`;
- protocolo y textos: `public/js/shared/protocol.js` (`rate_limited`), `public/js/i18n/es.js`;
- tests: `test/room-state.test.js`, `test/room-view.test.js`, `test/rate-limit.test.js`;
- herramientas y docs: `scripts/simulate.js`, `package.json` (`npm run simulate`), `.dev.vars.example`, `README.md`, `AGENT.md` (§4, §6, §7, §9, §10), `PLAN.md`.

**Decisiones tomadas (y por qué):**
- **Sin `ws`:** Node 22 ya trae WebSocket. Una dependencia menos. La app sigue funcionando con Node 20; solo la simulación pide 22.
- **Lo enviado sin conexión no se reenvía al volver:** un "¡BINGO!" o una bola que llegan un minuto tarde confunden más que un aviso.
- **Letra y contraste por dispositivo** (`localStorage`), no por sala: cada abuelo elige lo suyo.
- **CSP con `connect-src 'self' ws: wss:`** en vez de solo `'self'`: algunos Safari antiguos no aplican `'self'` a WebSocket. Igualmente el cliente solo conecta a su propio host.
- **El código de sala sigue siendo de 4 letras** (unas 105 000 combinaciones). Alguien podría adivinar uno y colarse como jugador: el anfitrión lo ve en la lista y lo puede expulsar. Para una familia basta; no se añade más.
- **Contraseña de admin:** el retraso en los fallos frena los intentos de uno en uno, no muchos en paralelo. Lo que protege de verdad es una contraseña larga, y así lo dice el README.

**Cómo probarlo en local:**
1. `npm test` → 230 tests en verde. `npm run dev` y recargar con Ctrl+Shift+R.
2. **Simulación:** en otra terminal, `npm run simulate` (20 bots, alrededor de 1 minuto) y `npm run simulate -- --bots 100 --etapas 2` (100 bots, línea y cartón lleno, unos 3-4 minutos). Debe acabar en "✔ Todo en orden". Puedes mirar la sala desde el panel mientras juegan (aparece en el registro como "Sala XXXX creada").
3. **Letra y contraste:** abajo de la página, "🔍 Letra más grande y contraste": probar la A grande y el alto contraste en el jugador y en el panel. Se recuerda al recargar.
4. **Señal:** en el móvil, con una ronda en marcha:
   - Activar el modo avión unos segundos: sale "Se fue la señal. Reconectando…", y tocar un número dice "Sin conexión: no se envió…".
   - Quitar el modo avión: vuelve solo, con sus cartones.
   - Bloquear el móvil un minuto y desbloquearlo: debe reconectar en pocos segundos.
5. **Pantalla encendida:** con la sala abierta en el móvil, la pantalla no debe apagarse sola (en Android con Chrome y en iOS 16.4 o posterior).
6. **Prueba real (pendiente, la haces tú):**
   - unos 5 dispositivos (iOS y Android), con el anfitrión jugando desde su propio móvil;
   - si quieres, gente de fuera de casa con un túnel gratuito (`cloudflared tunnel --url http://localhost:8787`; verificar el comando vigente).

**Resultado de tests:** pasan (15 archivos, 230 tests). Además:
- **Simulación de 100 bots con 2 etapas, 10 cortes y 3 bingos falsos: "✔ Todo en orden".** La bola tarda en llegar a los bots una mediana de 7 ms y un máximo de 13 ms (en local, ya con el límite de mensajes activo).
- Pruebas de extremo a extremo de la Fase 6 (28 + 5) en verde con el servidor ya partido.
- Limpieza con inactividad de 1 minuto: la sala inactiva se borra, se cierra con 4004 y ya no se puede entrar; la sala con actividad sigue abierta.
- Límite de mensajes: con 60 seguidos se aceptan 30 y llega un solo aviso, y al rato responde de nuevo. El login con 2 MB enviados por trozos se rechaza.
- **Interfaz en Chrome sin pantalla:**
  - letra extra grande y contraste sin desbordes en móvil ni en el panel;
  - cartón a todo el ancho;
  - servidor caído a mitad de ronda: aviso, "Sin conexión" al tocar o cantar, y reconexión en unos 3 s con los cartones;
  - temas, TV y bingos repetidos con la CSP activa, sin ningún error de consola.

**Pendiente / problemas conocidos:**
- Pruebas en móviles reales y, opcionalmente, con gente de fuera (casillas sin marcar en `PLAN.md`). La aceptación de la fase pide la prueba real con unos 5 dispositivos.
- Wake Lock y sonidos solo se han probado en Chrome de escritorio sin pantalla.

**Siguiente paso recomendado:**
- Hacer la prueba real con la familia en local o con un túnel. Si sale bien y el usuario lo aprueba, empezar la **Fase 9**: despliegue en Cloudflare.

## [2026-12-20] Fase 9 — Despliegue en Cloudflare
**Agente/herramienta:** Claude Code
**Qué se hizo:**
- Revisada la documentación vigente de Cloudflare: el plan gratuito solo admite Durable Objects con SQLite; los límites son diarios (se reinician a las 00:00 UTC) y, al superarlos, las operaciones fallan. Lo primero que se agotaría en una partida grande son las filas escritas (una por cada acción guardada).
- `wrangler.jsonc`: la clase se declara con `exports` (formato actual; sustituye a `migrations` y son excluyentes), con `workers_dev: true` y `preview_urls: false` (las URL de versión no existen para Workers con Durable Objects).
- `package.json`: `predeploy` pasa los tests antes de cada `npm run deploy`.
- README: sección "Publicarlo en internet" con login, publicación, secretos, prueba con bots, cambio de contraseña y capa gratuita.
**Archivos creados/modificados:**
- `wrangler.jsonc`, `package.json`, `README.md`, `PLAN.md`, `AGENT.md` (§9)
**Decisiones tomadas (y por qué):**
- `exports` en vez de `migrations`: es lo que recomienda la documentación actual y aún no había nada desplegado (después ya no se puede cambiar).
- Orden: publicar primero y poner los secretos después. Sin secretos, el login responde 503 y nadie puede entrar; así se evita el aviso interactivo de `wrangler secret put` sobre un Worker que aún no existe.
- No se despliega con la sesión actual: viene de un `CF_API_TOKEN` de la cuenta de trabajo (MapTiler). Hace falta la cuenta gratuita personal.
**Cómo probarlo en local:**
1. `npm run dev` sigue igual. `npx wrangler deploy --dry-run --outdir /tmp/dist` comprueba la configuración sin publicar: 67 archivos, unos 78 KiB.
**Resultado de tests:** 230 pasan; simulación de 20 bots con 2 etapas en local con la nueva configuración: todo en orden.
**Pendiente / problemas conocidos:**
- Login con la cuenta personal, `npm run deploy`, secretos, prueba completa en `workers.dev`, URL final en este log y ensayo con 3-4 familiares.
**Siguiente paso recomendado:**
- Seguir el README, "Publicarlo en internet".

**Actualización 2026-12-21:** el usuario entró con su cuenta personal (`wrangler whoami` lo confirma) y se publicó con `npm run deploy`, quitando de la terminal las variables del token de trabajo. La clase se creó con `exports` ("Created: BingoRoom").
- **URL:** https://bingo-familia-llatas-plus.bolosig.workers.dev
- **Comprobado en producción:**
  - `/`, `/admin`, `/tv` y los estáticos responden 200; `/_headers` y `/.dev.vars`, 404.
  - Las cabeceras CSP, nosniff, Referrer-Policy y Permissions-Policy están activas.
  - Login: sin secretos responde 503 `admin_not_configured`; desde otro Origin, 403.
  - El WebSocket a una sala inexistente recibe `room_not_found` y se cierra con 4004.
- **Cambiar la contraseña del admin:** `npx wrangler secret put ADMIN_PASS` (se aplica al momento). Para cerrar también las sesiones abiertas, cambia `SESSION_SECRET`: `openssl rand -hex 32 | npx wrangler secret put SESSION_SECRET`. Ver README, "Publicarlo en internet".
- **Secretos:** el usuario puso `ADMIN_USER`, `ADMIN_PASS` y `SESSION_SECRET` con `wrangler secret put`, entró en `/admin` y creó una sala. Un login con credenciales falsas responde 401 `bad_credentials` tras ~1,3 s.
- **Cierre (2026-12-21):** el usuario probó la web publicada y la aprobó ("Funciona"). Fase 9 terminada.

## [2026-12-21] Ajuste entre fases — La bola en el centro de la pantalla
**Agente/herramienta:** Claude Code
**Qué se hizo:**
- Antes, la bola se veía solo dentro del bombo, arriba de la página. En el móvil, quien estaba mirando el cartón no la veía sin subir.
- Ahora el giro del bombo y la bola salen en una tarjeta flotante en el centro de la pantalla, encima de lo que se esté mirando y sin mover la página. Se cierra sola al pasar los segundos de bola visible, o antes al tocarla (o con Escape).
- La tarjeta sale en la pantalla del jugador y en el panel del anfitrión solo si "Jugar yo también" está activo. Si no juega, la bola sigue en el bombo del panel para no tapar los controles. La vista TV no cambia.
**Archivos creados/modificados:**
- `public/js/ui/drum.js` — opción `popup` de `createDrum` y tarjeta `.drum-popup` (se crea la primera vez que hace falta)
- `public/js/player/main.js`, `public/js/admin/main.js` — activan la tarjeta
- `public/css/base.css` — estilos de `.drum-popup` (z-index 40, por debajo de los avisos de bingo y del confeti)
- `public/js/i18n/es.js` — `game.ballPopupClose`
- `AGENT.md` §4
**Decisiones tomadas (y por qué):**
- La tarjeta no oscurece ni bloquea el resto de la pantalla: se puede seguir tocando el cartón alrededor y basta un toque para quitarla de en medio.
- Al reconectar a mitad de una bola, la secuencia se retoma en la tarjeta igual que antes en el bombo.
**Cómo probarlo en local:**
1. `npm run dev`, crea una sala y entra como jugador desde el móvil (o con el modo móvil del navegador).
2. Elige un cartón, empieza la ronda, baja hasta el cartón y saca una bola desde el panel: debe verse el bombo girando y luego la bola en el centro.
3. Tócala: se cierra. Saca otra y no la toques: se cierra sola.
**Resultado de tests:** 230 pasan. En Chrome sin pantalla (390×844 y 1280×800):
- la tarjeta sale centrada y la página no se mueve;
- en el bombo de arriba no aparece la bola;
- se cierra al tocarla y sola;
- se ve bien con alto contraste;
- en el panel solo sale si el anfitrión juega;
- sin errores en la consola.
**Pendiente / problemas conocidos:**
- Ninguno: el usuario lo aprobó y se publicó con `npm run deploy` (2026-12-21).
**Siguiente paso recomendado:**
- Fase 10, si el usuario la pide.

## [2026-12-21] Fase 10 — Extras: reacciones, estadísticas, ruleta y comodines
**Agente/herramienta:** Claude Code
**Qué se hizo:**
- **Reacciones:** fila de 6 emojis (🎉 👏 🔥 😂 ❤️ 🎄) pegada abajo en el jugador y en el panel. El emoji sube flotando en todas las pantallas (también la TV) con el nombre de quien lo manda.
  - Mensaje `react` → `reaction`. No se guarda nada (ninguna escritura en el almacenamiento).
  - Límites: una cada 700 ms por socket y ráfagas de 12 y 6 por segundo en toda la sala; el exceso se descarta.
- **Estadísticas de la sesión** (`src/stats.js`): rondas y bolas, quién gana más, los más apurados (bingos falsos), el bingo más rápido, la bola que más sale y los comodines usados.
  - Solo cuentan las rondas terminadas; se borran con "Reiniciar sala".
  - Se ven en el jugador, el panel y la TV.
- **Ruleta del premio:** si el premio era sorpresa para esa pantalla, al anunciar el ganador gira una ruleta (8 casillas con emoji y el texto bajo la flecha) que se para en el premio real.
  - Es solo espectáculo: el premio lo decide el servidor.
  - Sale en los jugadores y en la TV; el panel del anfitrión no la muestra porque ya conoce el premio.
  - Se salta tocándola y respeta el movimiento reducido.
- **Comodines** (`src/wildcards.js`), las dos opciones que eligió el usuario:
  - Premio "Bola comodín" (`power-wildcard`, en "Poderes"): el ganador recibe un comodín utilizable desde la ronda siguiente.
  - Ajuste "Bolas comodín por ronda" (0-3): una bola ★ dorada sale del bombo en sorteos al azar y da un comodín a cada cartón para esa ronda.
  - Cómo se usa: botón "★ Usar comodín (N)" y luego se toca la casilla. Queda dorada con estrella y no se puede desmarcar.
  - Al validar, el anfitrión ve "★ Usó comodín en B 1".
  - "Completado en la bola #X" tiene en cuenta cuándo se usó el comodín.
- `scripts/simulate.js`: opciones `--comodines N` y `--reacciones`, y comprobación de que las estadísticas cuadran.
**Archivos creados/modificados:**
- Nuevos:
  - `src/wildcards.js`, `src/stats.js`
  - `public/js/ui/reactions.js`, `public/js/ui/stats.js`, `public/js/ui/roulette.js`
  - `test/wildcards.test.js`, `test/stats.test.js`
- Servidor:
  - `src/room.js`, `src/game-ops.js`, `src/claims.js`
  - `src/room-state.js` (y migración de salas guardadas), `src/room-view.js`
  - `src/card-ops.js`, `src/permissions.js` (nivel `joined`), `src/rate-limit.js`
- Compartido:
  - `public/js/shared/protocol.js`, `constants.js` (`REACTIONS`, `WILD_BALL`, `MAX_WILD_BALLS`)
  - `validate.js`, `patterns.js` (`completedAt` con comodines), `prizes.js`
- Cliente:
  - `public/js/ui/drum.js` (bola comodín y `ballText`), `voice.js`, `card-view.js`, `cards-panel.js`, `game-events.js`
  - `public/js/admin/claims-view.js`, `public/js/{player,admin,tv}/main.js`
  - `public/{index,admin,tv}.html`, `public/css/base.css`, `public/css/tv.css`, `public/js/i18n/es.js`
- Documentación: `AGENT.md` (§4, §5 y §10), `PLAN.md`, `README.md`
**Decisiones tomadas (y por qué):**
- El comodín de premio no caduca y, si se anula la ronda en la que se gastó, se devuelve. Los de la bola comodín son de esa ronda.
- Se gasta primero el comodín del cartón (caduca antes) y luego el del jugador.
- Un comodín no se puede usar en la casilla libre, en un número ya cantado ni dos veces en la misma casilla (`wild_not_needed`).
- Bola comodín:
  - Los sorteos en los que sale se deciden al empezar la ronda (del 4.º al 30.º) y nunca salen del servidor. Así se garantiza el número elegido; con "probabilidad por bola" podría no salir ninguna.
  - No cuenta como bola cantada y no se puede deshacer: "Deshacer" quita el último número.
- Solo 6 reacciones: con 8, en el móvil ocupaban dos filas y la barra fija tapaba demasiado.
- La ruleta se muestra a quien no conocía el premio (premio "sorpresa"); si `showPrizeToPlayers` está activo, el anuncio sale directo.
- "Varias salas a la vez" se descartó a petición del usuario.
**Cómo probarlo en local:**
1. `npm run dev` y recarga cada pantalla con Ctrl+Shift+R.
2. Reacciones: toca un emoji en el móvil; debe subir en el móvil, en el panel y en la vista TV con tu nombre.
3. Comodín de premio:
   - En "Figura y premio", elige el premio "Bola comodín" en "Poderes".
   - Juega la ronda: al ganar sale la ruleta y luego el aviso.
   - El ganador ve "★ Ganaste un comodín…".
   - En la ronda siguiente le aparece "★ Usar comodín (1)": tócalo y luego una casilla.
4. Bola comodín: en "Ajustes de la sala", pon "Bolas comodín por ronda" a 1-3 y saca bolas. Entre la 4.ª y la 30.ª sale una bola ★ dorada con el aviso, y cada cartón muestra "★ 1 comodín en este cartón".
5. Canta bingo con una casilla de comodín: en el panel se ve la estrella y "★ Usó comodín en …".
6. Estadísticas: al terminar una ronda aparecen bajo el Salón de la Fama.
7. Bots: `npm run simulate -- --bots 100 --etapas 2 --comodines 3 --reacciones`.
**Resultado de tests:**
- 256 pruebas pasan.
- Simulación en local con 100 bots, 2 etapas, 3 bolas comodín, reacciones y 10 cortes: "✔ Todo en orden".
  - 621 comodines usados, que cuadran con las estadísticas.
  - 909 reacciones.
  - La bola llega en una mediana de 8 ms (máximo 32 ms).
- Chrome sin pantalla: reacciones, ruleta, comodín de premio y de bola, casilla con comodín que no se desmarca, bingo con comodín en el panel, ajuste del panel y TV. Sin errores en la consola.
**Pendiente / problemas conocidos:**
- Ninguno. El usuario la aprobó y se publicó el 2026-12-21 (versión 41cf5bd6). Producción respondió bien, incluidos los archivos nuevos.
**Siguiente paso recomendado:**
- Ensayo con la familia.
