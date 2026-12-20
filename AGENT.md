# AGENT.md — Bingo Familia Llatas Plus

> Léelo completo antes de tocar nada. Es la fuente de verdad sobre **cómo trabajar** en este proyecto.
> Archivos hermanos: `PLAN.md` (qué construir y en qué orden) y `LOG.md` (qué se ha hecho y dónde nos quedamos).

## 1. Qué es esto

Juego de bingo online para una familia repartida en **varios países** que juega junta por **videollamada**.
Nombre oficial: **Bingo Familia Llatas Plus**. Temática: **Navidad venezolana** (aguinaldos, gaitas, hallacas, pan de jamón, parranda).

- Unos 20 jugadores, pero puede crecer (diseñar cómodamente para ~100 por sala).
- Los jugadores **no tienen cuenta**: entran con un código de sala y un nombre.
- Hay **un administrador (anfitrión)** que entra con usuario y contraseña, saca las bolas, elige el tipo de juego y **valida** los bingos cantados.
- El administrador **canta los números en la videollamada**. La voz sintética del navegador es solo una opción, desactivada por defecto.
- Los premios son **virtuales** (títulos, retos divertidos, "poderes" del ganador), porque nadie está físicamente junto.
- El anfitrión **puede jugar también** (opción "Jugar yo también"). Ver `PLAN.md` §3.8.

## 2. Restricciones no negociables

1. **Todo gratis.** Hosting en la capa gratuita de Cloudflare (Workers + Durable Objects con almacenamiento SQLite + static assets). Nada de servicios de pago, ni dominio propio, ni APIs externas con coste. Se usará el subdominio `*.workers.dev`.
2. **Probar en local primero.** Cada fase debe poder ejecutarse con `npm run dev` (Wrangler en modo local) antes de pensar en desplegar.
3. **Servidor autoritativo.** El navegador nunca decide nada importante (sorteo, validez de marcas, validez de bingos, permisos de admin).
4. **Sin pasos de compilación en el frontend.** HTML, CSS y JavaScript (módulos ES) servidos tal cual. Cero frameworks, cero bundler. Esto mantiene el proyecto simple de retomar.
5. **Sin CDNs externos** para scripts, fuentes ni imágenes. Todo se aloja en `public/` (fiabilidad y privacidad). Fuentes: solo con licencia abierta (OFL) y autoalojadas.
6. **Sin música con derechos de autor.** Los sonidos se sintetizan con Web Audio. Si el usuario añade audios propios, van en `public/audio/` con interruptor de silencio.
7. **Las credenciales del admin jamás van en el código ni en el frontend.** Local: `.dev.vars` (ignorado por git). Producción: `wrangler secret put`.

## 3. Stack

| Capa | Decisión |
|---|---|
| Runtime / hosting | Cloudflare Workers + **Durable Object** `BingoRoom` (un objeto por sala, con WebSocket Hibernation API) + static assets |
| Persistencia | Almacenamiento del propio Durable Object (SQLite-backed). El estado de la sala es pequeño: guardar un snapshot tras cada mutación |
| Lenguaje | **JavaScript (ES modules) con JSDoc** y `// @ts-check` donde ayude. Sin TypeScript, sin build |
| Frontend | HTML + CSS (variables CSS para el tema) + JS vanilla |
| Tiempo real | WebSocket, mensajes JSON |
| Tests | **Vitest** para la lógica pura (`public/js/shared/`). Script de simulación con bots (`scripts/simulate.js`) para pruebas de carga |
| Node | 20 o superior |

> Las APIs y la configuración de Wrangler / Durable Objects cambian con el tiempo (por ejemplo, el formato de migraciones de clases ha evolucionado). **Ante la duda, consulta la documentación oficial actual de Cloudflare** antes de escribir la configuración, no la recuerdes de memoria. Los límites de la capa gratuita también cambian: no escribas cifras concretas en el código o la documentación sin verificarlas.

## 4. Estructura prevista

```
bingo/
├─ AGENT.md  PLAN.md  LOG.md  CLAUDE.md
├─ package.json
├─ wrangler.jsonc            # Worker, assets (./public), binding del Durable Object
├─ .dev.vars.example         # plantilla; el real (.dev.vars) NO se sube a git
├─ .gitignore                # node_modules, .wrangler, .dev.vars
├─ src/                      # código del servidor
│  ├─ worker.js              # entrada: /api/*, /ws, assets
│  ├─ auth.js                # login admin (tiempo constante) y tokens firmados (HMAC)
│  ├─ permissions.js         # quién puede enviar cada mensaje (función pura, con tests)
│  ├─ room.js                # clase Durable Object BingoRoom (orquesta: estado, permisos, difusión)
│  ├─ players.js             # registro de jugadores (funciones puras, con tests)
│  ├─ card-ops.js            # cartones de la sala: límite, bloqueo, duplicados (puras, con tests)
│  ├─ game-ops.js            # ronda, sorteo, deshacer, marcado y marcado automático (puras, con tests)
│  ├─ round-setup.js         # figura y premio de la ronda (puras, con tests)
│  ├─ random.js              # aleatoriedad segura (crypto.getRandomValues, sin sesgo)
│  └─ protocol.js            # reexporta public/js/shared/protocol.js
├─ public/                   # todo lo que se sirve al navegador
│  ├─ index.html             # jugadores
│  ├─ admin.html             # anfitrión (el navegador lo sirve también en /admin)
│  ├─ css/
│  ├─ js/
│  │  ├─ shared/             # LÓGICA PURA usada por servidor y cliente (sin DOM, sin APIs de Workers)
│  │  │  ├─ constants.js  protocol.js  cards.js  patterns.js  validate.js  prizes.js
│  │  ├─ net/socket.js       # WebSocket con reconexión y ping
│  │  ├─ ui/card-view.js     # dibuja un cartón (vista, editor y, desde la Fase 4, marcado)
│  │  ├─ ui/cards-panel.js   # "Mis cartones": carrusel, al azar, editor mixto/manual y marcado (jugador y anfitrión)
│  │  ├─ ui/drum.js          # bombo SVG animado y bola-adorno
│  │  ├─ ui/board.js         # tablero 1-75 del anfitrión
│  │  ├─ ui/pattern-view.js  # mini-cuadrícula de la figura y caja "Esta ronda" (figura + premio)
│  │  ├─ admin/setup-box.js  # selector de figura (con editor personalizado) y de premio del anfitrión
│  │  ├─ ui/voice.js         # voz sintética opcional (speechSynthesis)
│  │  ├─ player/  admin/     # pantallas
│  │  ├─ ui/                 # drum.js, sound.js, voice.js, confetti.js...
│  │  └─ i18n/es.js          # TODOS los textos visibles
│  ├─ img/  audio/  fonts/
├─ test/                     # vitest
└─ scripts/simulate.js       # bots por WebSocket
```

El Worker importa desde `../public/js/shared/...` con rutas relativas (Wrangler lo empaqueta). Así hay una sola implementación de las reglas.

## 5. Reglas del dominio (resumen; el detalle está en PLAN.md)

- **75 bolas.** Letras: B 1-15, I 16-30, N 31-45, G 46-60, O 61-75.
- **Cartón 5×5**, centro libre. Columna N con 4 números más el centro libre.
- El **sorteo** se hace en el servidor con `crypto.getRandomValues` (muestreo sin sesgo), eligiendo al azar entre las bolas restantes **en el momento de sacar**. Nunca se envía a los clientes qué bolas quedan.
- **Marcado manual** por el jugador (el servidor solo acepta marcar números ya cantados). Opción por jugador de **marcado automático**, solo si el admin la permite (ajuste de sala, apagado por defecto).
- **Premio sorpresa por defecto:** el servidor no envía el premio a los jugadores salvo que el admin lo active (se revela al haber ganador).
- **Jugada rápida:** en las figuras de una columna (B, I, N, G u O) el admin puede hacer que solo salgan bolas de esa letra (activado por defecto).
- **El bingo no es automático.** El jugador pulsa "¡BINGO!"; el servidor pausa la partida, calcula si es válido y se lo muestra al admin, que decide.
- La **validez** se calcula contra las bolas cantadas (no contra las marcas del jugador). Se informa "completado en la bola #X, actual #Y" para que el admin sea justo con el retraso de la videollamada.
- **Bingos del anfitrión:** si el anfitrión juega y canta bingo, el servidor resuelve su reclamación automáticamente y el admin **no puede** validarla ni anularla.
- Los jugadores **no ven el historial** de bolas por defecto (solo la última, unos segundos). El admin sí lo ve siempre. El servidor **no envía el historial a los jugadores** salvo que el admin lo active.

## 6. Reglas de seguridad (el agente debe cumplirlas siempre)

- Toda acción del admin se valida en el servidor comprobando el token. Un mensaje de admin desde un socket de jugador se rechaza y se ignora.
- El login compara credenciales en tiempo constante, añade un retraso en los fallos y emite un token firmado (HMAC) con caducidad. El token se envía en el primer mensaje del WebSocket, no en la URL.
- Nunca enviar a un jugador los cartones de otro, las bolas pendientes ni datos de admin.
- Validar y limitar el tamaño de **cada** mensaje entrante (tipo conocido, campos esperados, longitudes máximas, rangos). Los nombres: 1-24 caracteres, sin HTML (escapar siempre al renderizar; usar `textContent`, nunca `innerHTML` con datos de usuario).
- Una sala solo existe si el admin la creó. Los jugadores no pueden crear salas.
- El socket del anfitrión solo puede enviar mensajes de **jugador** si `hostPlays` está activo, y nunca puede resolver sus propias reclamaciones de bingo. El resto de sockets de jugador siguen sin poder enviar mensajes de admin.
- Limpieza de salas viejas con una alarma del Durable Object (p. ej. tras 24 h sin actividad) para no acumular almacenamiento.

## 7. Cómo trabajar (obligatorio)

1. **Una fase cada vez**, en el orden de `PLAN.md`. No empieces la siguiente sin que el usuario haya probado y aprobado la actual.
2. **Antes de empezar una fase**: lee `LOG.md` (última entrada), confirma en qué fase estás y resume al usuario lo que vas a hacer.
3. **Durante la fase**: cambios pequeños y verificables. Si una decisión no está cerrada en `PLAN.md`, propón la opción por defecto y pregunta solo si el impacto es grande.
4. **Al terminar una fase** (definición de "hecho"):
   - [ ] Los criterios de aceptación de la fase se cumplen.
   - [ ] `npm test` pasa (si hay tests en esa fase).
   - [ ] Se puede arrancar con `npm run dev` y probar siguiendo la sección "Cómo probar en local" de la fase.
   - [ ] Marcaste las casillas de la fase en `PLAN.md`.
   - [ ] Añadiste una entrada nueva al **final** de `LOG.md` (formato en ese archivo).
   - [ ] Le diste al usuario los pasos exactos para probar y qué mirar.
   - [ ] (Si hay git) hiciste commit: `fase N: descripción corta`.
5. **Dependencias**: pocas y justificadas. Pide confirmación antes de añadir una. Previstas: `wrangler`, `vitest`, `ws` (solo para el script de simulación).
6. **Nunca** subas secretos, ni los pegues en logs, ni los dejes en archivos versionados.
7. Si descubres que algo del plan es mala idea o está desactualizado, **dilo y actualiza `PLAN.md`** (con una nota en `LOG.md`), no lo ignores en silencio.

## 8. Convenciones de código

- Identificadores y nombres de archivo en **inglés**. Comentarios útiles en **español**, breves y solo donde aporten (el porqué, no el qué).
- Textos visibles al usuario **solo** en `public/js/i18n/es.js`. Español cercano y con sabor venezolano sin exagerar ("¡Cantó bingo!", "Parranda de números").
- Lógica de reglas en `shared/` como **funciones puras** con tests. El Durable Object solo orquesta (estado, permisos, difusión).
- Mensajes WebSocket: objetos JSON `{ t: "tipo", ...datos }`. Los tipos viven en `src/protocol.js` y se documentan en la sección "Protocolo" de este archivo cuando se definan (Fase 1).
- Estilos: todo color, fuente y radio sale de **variables CSS** (`:root`), para poder cambiar el tema entero sin tocar componentes.
- Móvil primero (la mayoría jugará desde el teléfono). Respetar `prefers-reduced-motion`.
- Mantener los archivos de tamaño razonable; si `room.js` crece demasiado, dividir en módulos por responsabilidad.

## 9. Comandos (confirmados en la Fase 0 con wrangler 4.176 y vitest 5.1)

```bash
npm install
npm run dev        # wrangler dev (local). Por defecto http://localhost:8787
npm test           # vitest run (una vez)
npm run test:watch # vitest en modo observación
npm run simulate   # bots de prueba (a partir de la fase 8)
npm run deploy     # wrangler deploy (solo fase 9)
```

Probar desde otros dispositivos de la misma red: `npx wrangler dev --ip 0.0.0.0` y abrir `http://<IP-del-PC>:8787` en el móvil.
Probar con gente de fuera antes de desplegar (opcional): un túnel gratuito tipo `cloudflared tunnel --url http://localhost:8787` (verificar el comando vigente en la documentación).

## 10. Protocolo WebSocket

Definido en la Fase 1 y ampliado en las Fases 2, 3, 4 y 5. Constantes en `public/js/shared/protocol.js` (reexportadas por `src/protocol.js`). Validación de forma de cada mensaje entrante en `public/js/shared/validate.js` (`parseClientMessage`). **Quién** puede enviar cada tipo, en `src/permissions.js` (`ACCESS` + `checkAccess`): todo tipo nuevo debe añadirse a `ACCESS` (hay un test que lo exige).

**Conexión:** `GET /ws?sala=CODIGO` (código de 4 consonantes, alfabeto `BCDFGHJKMNPRSTVWXZ`). El Worker rechaza con HTTP 400 un código mal formado y con 403 un `Origin` de otro sitio (sin `Origin`, como en los bots de prueba, se permite). Si la sala no existe, el socket se abre solo para enviar `error room_not_found` y se cierra con 4004.

**Mantenimiento:** el cliente envía el texto plano `ping` cada 20 s y el runtime responde `pong` sin despertar al Durable Object. Si el cliente no recibe nada en 50 s, reconecta.

**Formato:** JSON `{ t: "tipo", ...datos }`, máximo 2048 caracteres. Campos desconocidos → `bad_message`. Tipos desconocidos → `unknown_type`.

### Niveles de acceso

| Nivel | Quién |
|---|---|
| `any` | cualquier socket, también sin identificar |
| `player` | solo jugadores normales (no el anfitrión) |
| `playerOrHost` | jugadores y el socket de admin si `settings.hostPlays` está activo (desde la Fase 3: cartones, marcas, bingo) |
| `admin` | solo sockets autenticados con token de admin |

Un socket sin identificar que envía algo distinto de `hello` → `not_joined`. Sin permiso → `forbidden` (o `host_not_playing` si el anfitrión envía un mensaje de jugador sin "Jugar yo también").

### Cliente → servidor

| `t` | Campos | Acceso | Notas |
|---|---|---|---|
| `hello` (jugador) | `role: "player"`, `name?`, `playerToken?` (32 hex) | any | Al menos uno de `name` o `playerToken`. Con token conocido se reanuda la sesión (el nombre se ignora). Con token desconocido y nombre, entra como nuevo. |
| `hello` (admin) | `role: "admin"`, `adminToken` | any | Token inválido → `auth_failed`; caducado → `auth_expired`; ambos fatales (cierre 4005). Puede haber varias pestañas de admin a la vez. |
| `leave` | — | player | Borra al jugador de la sala (su nombre queda libre) y cierra con 4000. |
| `player.kick` | `playerId` (16 hex) | admin | Borra al jugador y cierra sus sockets con `kicked` (4002). Puede volver a entrar con el enlace. No se puede expulsar al anfitrión (→ `forbidden`). |
| `host.play` | `enabled`, `name` (obligatorio si `enabled`) | admin | Activa o desactiva "Jugar yo también". El nombre del anfitrión no puede coincidir con el de **ningún** jugador, ni siquiera desconectado (→ `name_taken`). Al desactivarlo se borran sus cartones. |
| `settings.update` | `maxCardsPerPlayer?` (1-10), `ballDisplaySeconds?` (3-15), `showHistoryToPlayers?`, `allowAutoMark?`, `showPrizeToPlayers?` | admin | Al menos un campo. Los cartones existentes se conservan aunque el nuevo límite sea menor. Permitir `allowAutoMark` a mitad de ronda marca de golpe lo ya cantado a quien lo tenga activado. Todos reciben un `state` nuevo. |
| `cards.random` | `count` (1-10) | playerOrHost | Añade `count` cartones al azar. Si se pasaría del límite → `card_limit` y no añade ninguno. |
| `cards.mixed` | `fixed`: 5×5 de enteros 0-75 o `null` (vacía) | playerOrHost | El servidor completa los `null` al azar. Si no hay ningún `null`, equivale a manual. |
| `cards.manual` | `grid`: 5×5 de enteros 0-75 | playerOrHost | Las 24 casillas rellenas; el centro, `0`. |
| `cards.remove` | `cardId` (8 hex) | playerOrHost | Solo los propios (ajeno o inexistente → `card_not_found`). |
| `cards.regenerate` | `cardId` | playerOrHost | Cambia los números al azar conservando el id y la posición. |

| `round.start` | — | admin | `lobby` → `playing`. Suma 1 a `round`, borra bolas y marcas. Fuera del lobby → `round_running`. |
| `round.cancel` | — | admin | Anula la ronda: vuelve a `lobby`, borra bolas y marcas y conserva los cartones. En el lobby → `round_not_running`. |
| `ball.draw` | — | admin | Solo en `playing`. Elige al azar (`crypto.getRandomValues`, sin sesgo) entre las que quedan, en ese momento. Menos de 3 s desde la anterior → `too_soon`. Sin bolas → `no_balls_left`. Con jugada rápida (`pattern.fast`) solo elige entre las 15 de esa letra. Marca sola la bola a quien tenga `autoMark` si `allowAutoMark`. |
| `ball.undo` | — | admin | Devuelve la última bola al bombo y la quita de las marcas de todos. Sin bolas → `nothing_to_undo`. Permite sacar otra enseguida. |
| `mark` | `cardId`, `row`, `col` (0-4), `on` | playerOrHost | En `playing` o `paused`. Marcar exige que el número ya haya salido (`not_called`); desmarcar siempre se puede. El centro libre no se guarda. Los errores llevan `cardId` y `cell`. La respuesta es siempre un `cards` con el estado real. |
| `prefs` | `autoMark` | playerOrHost | Activarlo sin `allowAutoMark` → `auto_mark_off` (desactivarlo siempre se puede). Se guarda en el servidor (sobrevive a recargas); si el admin deja de permitirlo, la preferencia se conserva pero no actúa. Al activarlo a mitad de ronda marca de golpe lo ya cantado. Respuesta: `state` a sus sockets. |
| `pattern.set` | `id` (máx. 32), `cells?` (solo si `id` es `custom`: índices 0-24, fila×5+columna), `fast?` (solo en `col-b`…`col-o`; por defecto `true`) | admin | Solo en `lobby` o `round_over` (si no → `round_running`). Id desconocido, personalizada sin ninguna casilla además del centro, o `fast` en otra figura → `bad_pattern`. Todos reciben un `state` nuevo. |
| `prize.set` | **uno** de: `id` (catálogo), `text` (propio, 1-80 caracteres, sin `<` `>`), `surprise: true` (al azar del catálogo, lo elige el servidor), `clear: true` (sin premio) | admin | Se puede cambiar en cualquier momento. Errores: `bad_prize`, `prize_text_invalid`. Todos reciben un `state` nuevo. |

Todos los `cards.*` fallan con `cards_locked` si la sala no está en `lobby`. Los cartones inválidos devuelven `error` con `cell: {row, col}` (fila y columna 0-4) cuando el fallo está en una casilla concreta: `card_shape`, `card_center`, `card_out_of_range`, `card_repeated`, `card_incomplete`. Un cartón idéntico (mismos números en las mismas casillas) a otro de la sala → `card_duplicate`. Salir, ser expulsado o dejar de jugar (anfitrión) borra los cartones de ese jugador.

Un segundo `hello` en un socket ya identificado → `already_joined` (un jugador no puede "subir" a admin). Si la sesión de admin caduca con el socket abierto, el siguiente mensaje recibe `auth_expired` y se cierra con 4005.

### Servidor → cliente

| `t` | Campos | A quién |
|---|---|---|
| `welcome` | `role`, `you`, `playerToken` (solo jugadores) | Al socket que acaba de entrar. Para admin, `you` es su registro de jugador (`{id, name, isHost: true}`) o `null` si no juega. También se reenvía a los sockets de admin al cambiar `host.play`. |
| `state` | `room: {code, status, round}`, `players`, `settings` (jugador: `{maxCardsPerPlayer, ballDisplaySeconds, showHistoryToPlayers, allowAutoMark}`; admin: todos), `cards: [{id, grid, marks}]` (los propios; para admin, los del anfitrión si juega), `prefs: {autoMark}`, `setup: {pattern: {id, cells?, fast?}, prize: {kind: 'catalog', id} \| {kind: 'custom', text} \| {kind: 'hidden'} \| null}` (`hidden`: al jugador, si hay premio y no `showPrizeToPlayers`), `game: {count, last: {ball, agoMs} \| null, history?}` | Al entrar o reconectar, a los admin tras `host.play`, a todos tras `settings.update`, `round.start`, `round.cancel`, `pattern.set` y `prize.set`. `history` solo va al admin o si `showHistoryToPlayers`. `agoMs` lo calcula el servidor para no depender del reloj del cliente. |
| `players` | `players: [{id, name, isHost, connected, cardCount}]` | A todos los sockets identificados (jugadores y admin) cuando cambia la lista o el número de cartones de alguien. Ordenada por nombre. Nunca lleva tokens ni números de cartones. |
| `cards` | `cards: [{id, grid, marks}]` | Solo a los sockets del dueño tras cualquier cambio en sus cartones o marcas. |
| `ball.drawn` | `ball`, `count`, `spinMs` | A todos. Cada cliente gira el bombo `spinMs` (2,5 s) y luego muestra la bola `ballDisplaySeconds`. |
| `ball.undone` | `ball`, `count`, `last` | A todos. |
| `error` | `code`, `fatal?` | Al socket que causó el error. Los textos de cada `code` están en `i18n/es.js` → `errors`. |

**Códigos de error:** `bad_message`, `message_too_large`, `unknown_type`, `room_not_found`, `room_full`, `name_empty`, `name_too_long`, `name_invalid`, `name_taken`, `unknown_player`, `not_joined`, `already_joined`, `session_replaced`, `forbidden`, `host_not_playing`, `auth_failed`, `auth_expired`, `kicked`, `player_not_found`, `card_limit`, `cards_locked`, `card_not_found`, `card_shape`, `card_center`, `card_out_of_range`, `card_repeated`, `card_incomplete`, `card_duplicate`, `round_running`, `round_not_running`, `too_soon`, `no_balls_left`, `nothing_to_undo`, `not_called`, `bad_pattern`, `bad_prize`, `prize_text_invalid`, `auto_mark_off`.

**Códigos de cierre propios** (el cliente no reintenta con ellos): `4000` salió de la sala · `4001` sesión sustituida por otra pestaña o dispositivo · `4002` expulsado · `4004` sala inexistente · `4005` sesión de admin inválida o caducada.

**Reglas de identidad:**
- Nombre: 1-24 caracteres tras normalizar (NFC, espacios colapsados), sin `<` `>` ni caracteres de control o de dirección. Único en la sala sin distinguir mayúsculas.
- Si el nombre pertenece a alguien **conectado** → `name_taken`. Si pertenece a alguien **desconectado**, quien entra toma su lugar (caso "cambié de móvil") y se genera un token nuevo, de modo que el dispositivo anterior pierde la sesión. Nunca se puede tomar el lugar del anfitrión.
- El mismo token en una segunda pestaña sustituye a la primera (`session_replaced`, cierre 4001).
- El registro de jugador del anfitrión (`isHost`) no tiene token de jugador: se liga a **cualquier** socket de admin autenticado (`room.hostPlayerId`), así que conserva su identidad al reconectar o al cambiar de dispositivo.
- El cliente del jugador guarda `{token, name}` en `localStorage` (`bingoLlatas.session.<CODIGO>`). El panel guarda el token de admin y la sala abierta en `sessionStorage` (`bingoLlatas.admin`, `bingoLlatas.adminRoom`). Ambos reconectan solos con backoff (1, 2, 4, 8 y 15 s, con variación aleatoria).

### HTTP

| Ruta | Notas |
|---|---|
| `GET /api/health` | `{ok: true}` |
| `POST /api/admin/login` | Cuerpo `{user, pass}` (máx. 1 KB, cada campo máx. 128). Éxito → `{ok, token, exp}` (caduca a las 12 h). Fallo → 401 tras 1-1,5 s de retraso. Sin secretos configurados → 503 `admin_not_configured`. Origin ajeno → 403. |
| `POST /api/admin/room` | `Authorization: Bearer <token>` → 201 `{ok, code}`. Sin token o con token inválido → 401. |

**Token de admin:** `v1.<payload>.<firma>` (base64url). Payload `{sub: "admin", iat, exp}`, firmado con HMAC-SHA256 usando `SESSION_SECRET` (mínimo 32 caracteres). Cambiar `SESSION_SECRET` invalida todas las sesiones abiertas.

## 11. Cómo retomar la sesión (para ti, agente nuevo)

1. Lee este archivo, luego `PLAN.md` y por último **la última entrada de `LOG.md`** (indica la fase actual, lo hecho, lo pendiente y los problemas conocidos).
2. Ejecuta `git status` y `git log --oneline -10` si hay git. Ejecuta `npm test` y `npm run dev` para confirmar que el estado coincide con el log.
3. Si el log y el código no coinciden, dilo al usuario antes de seguir.
4. Continúa por la primera tarea sin marcar de la fase en curso.
