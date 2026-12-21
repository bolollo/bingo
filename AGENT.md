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
│  ├─ room.js                # clase Durable Object BingoRoom (orquesta: estado, permisos, difusión, alarma de limpieza)
│  ├─ room-state.js          # forma del estado, valores por defecto, migración de guardados y caducidad (puras, con tests)
│  ├─ room-view.js           # qué ve cada rol del estado: lo que nunca sale del servidor (puras, con tests)
│  ├─ rate-limit.js          # límite de mensajes por socket (cubeta de fichas, pura, con tests)
│  ├─ players.js             # registro de jugadores (funciones puras, con tests)
│  ├─ card-ops.js            # cartones de la sala: límite, bloqueo, duplicados (puras, con tests)
│  ├─ game-ops.js            # ronda, sorteo, deshacer, marcado y marcado automático (puras, con tests)
│  ├─ round-setup.js         # etapas de la ronda y figura y premio de cada una (puras, con tests)
│  ├─ claims.js              # cantar bingo, validar, cerrar etapa, pausa, nueva ronda, Salón de la Fama (puras, con tests)
│  ├─ wildcards.js           # comodines: premio para la próxima ronda y bola comodín del bombo (puras, con tests)
│  ├─ stats.js               # estadísticas de la sesión (puras, con tests)
│  ├─ random.js              # aleatoriedad segura (crypto.getRandomValues, sin sesgo)
│  └─ protocol.js            # reexporta public/js/shared/protocol.js
├─ public/                   # todo lo que se sirve al navegador
│  ├─ _headers              # cabeceras de seguridad de los estáticos (CSP, sin iframes, nosniff)
│  ├─ index.html             # jugadores
│  ├─ admin.html             # anfitrión (el navegador lo sirve también en /admin)
│  ├─ css/                  # theme.css (variables y fuentes), base.css (componentes y decoración), tv.css
│  ├─ js/
│  │  ├─ shared/             # LÓGICA PURA usada por servidor y cliente (sin DOM, sin APIs de Workers)
│  │  │  ├─ constants.js  protocol.js  cards.js  patterns.js  validate.js  prizes.js
│  │  ├─ net/socket.js       # WebSocket con reconexión y ping
│  │  ├─ ui/card-view.js     # dibuja un cartón (vista, editor y, desde la Fase 4, marcado)
│  │  ├─ ui/cards-panel.js   # "Mis cartones": carrusel, al azar, editor mixto/manual y marcado (jugador y anfitrión)
│  │  ├─ ui/drum.js          # bombo SVG animado y bola-adorno; la bola sale en una tarjeta centrada (jugador, y anfitrión si juega)
│  │  ├─ ui/board.js         # tablero 1-75 del anfitrión
│  │  ├─ ui/pattern-view.js  # mini-cuadrícula de la figura y caja "Esta ronda" (figura + premio)
│  │  ├─ admin/setup-box.js  # etapas y, por etapa, selector de figura (con editor personalizado) y de premio
│  │  ├─ admin/claims-view.js # bingos cantados: cartón, cálculo del servidor, Válido / Falso y "Anunciar ganador"
│  │  ├─ ui/announce.js      # avisos grandes ("¡María cantó BINGO!", ganador) · ui/confetti.js (canvas)
│  │  ├─ ui/game-events.js   # mensajes de bingo del servidor → avisos y textos de estado (jugador y anfitrión)
│  │  ├─ ui/hall.js          # Salón de la Fama · ui/stats.js (estadísticas de la sesión)
│  │  ├─ ui/reactions.js     # reacciones con emoji: barra para mandarlas y emojis flotantes
│  │  ├─ ui/roulette.js      # ruleta del premio sorpresa (solo espectáculo: el premio lo decide el servidor)
│  │  ├─ ui/voice.js         # voz sintética opcional (speechSynthesis)
│  │  ├─ ui/display-prefs.js # letra normal/grande/extra grande y alto contraste (por dispositivo) · css/a11y.css
│  │  ├─ ui/wake-lock.js     # pantalla encendida mientras se está en la sala (Screen Wake Lock)
│  │  ├─ ui/sound.js         # sonidos sintetizados (Web Audio), interruptor general y audios propios vía audio/sounds.json
│  │  ├─ tv/main.js          # vista /tv para compartir pantalla (sesión del anfitrión, solo muestra lo que ven los jugadores)
│  │  ├─ player/  admin/     # pantallas
│  │  ├─ ui/                 # drum.js, sound.js, voice.js, confetti.js...
│  │  └─ i18n/es.js          # TODOS los textos visibles
│  ├─ tv.html               # vista para compartir pantalla (se abre desde el panel)
│  ├─ img/deco/             # adornos SVG propios (estrella, cuatro, maracas, pesebre, hallaca, pan de jamón)
│  ├─ audio/sounds.json     # audios propios opcionales: nombre de archivo de public/audio/ por sonido, o null
│  ├─ fonts/                # Nunito y Pacifico (OFL, recortadas a latín), con sus licencias
├─ test/                     # vitest
└─ scripts/simulate.js       # partida simulada con 1-100 bots por WebSocket (Node 22+, sin dependencias)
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
- **Etapas (premios intermedios):** una ronda puede tener de 1 a 3 etapas, cada una con su figura y su premio (p. ej. columna G y luego cartón lleno). Al anunciar el ganador de una etapa se sigue jugando la siguiente con las mismas bolas. La jugada rápida solo existe con una etapa.
- **Ganadores:** la etapa la cierra el admin ("Anunciar ganador") cuando no queda ningún bingo pendiente y hay al menos uno válido. Varios válidos = empate. Si todos son falsos, la partida sigue sola. Los ganadores pasan al **Salón de la Fama** de la sesión.
- **Bingos del anfitrión:** si el anfitrión juega y canta bingo, el servidor resuelve su reclamación automáticamente y el admin **no puede** validarla ni anularla.
- **Comodines** (Fase 10). Un comodín marca una casilla cuyo número aún no ha salido; para el bingo cuenta desde el momento en que se usó, y el anfitrión lo ve señalado al validar. Hay dos fuentes:
  - **Premio "Bola comodín"** (`power-wildcard`): cada ganador recibe uno, que puede usar desde la ronda siguiente en cualquier cartón; no caduca, y si se anula la ronda se devuelve.
  - **Bola comodín del bombo**: con el ajuste `wildBallsPerRound` (0-3, apagado por defecto), en sorteos al azar entre el 4.º y el 30.º sale una bola ★ en vez de un número. Cada cartón gana un comodín para esa ronda. El plan de esos sorteos nunca sale del servidor, y la bola comodín no se deshace.
- Los jugadores **no ven el historial** de bolas por defecto (solo la última, unos segundos). El admin sí lo ve siempre. El servidor **no envía el historial a los jugadores** salvo que el admin lo active.

## 6. Reglas de seguridad (el agente debe cumplirlas siempre)

- Toda acción del admin se valida en el servidor comprobando el token. Un mensaje de admin desde un socket de jugador se rechaza y se ignora.
- El login compara credenciales en tiempo constante, añade un retraso en los fallos y emite un token firmado (HMAC) con caducidad. El token se envía en el primer mensaje del WebSocket, no en la URL.
- Nunca enviar a un jugador los cartones de otro, las bolas pendientes ni datos de admin.
- Validar y limitar el tamaño de **cada** mensaje entrante (tipo conocido, campos esperados, longitudes máximas, rangos). Los nombres: 1-24 caracteres, sin HTML (escapar siempre al renderizar; usar `textContent`, nunca `innerHTML` con datos de usuario).
- Una sala solo existe si el admin la creó. Los jugadores no pueden crear salas.
- El socket del anfitrión solo puede enviar mensajes de **jugador** si `hostPlays` está activo, y nunca puede resolver sus propias reclamaciones de bingo. El resto de sockets de jugador siguen sin poder enviar mensajes de admin.
- Limpieza de salas viejas con una alarma del Durable Object (24 h sin actividad; `ROOM_IDLE_MINUTES` para probar) para no acumular almacenamiento. Al borrarla, los sockets abiertos reciben `room_not_found` (4004).
- Límite de mensajes por socket (ráfaga de 30, 10 por segundo sostenidos): el exceso se descarta y se avisa una vez con `rate_limited`.
- Cabeceras de seguridad en `public/_headers` (CSP solo del propio sitio, `frame-ancestors 'none'`). Nada de estilos ni scripts en línea en el HTML.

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
5. **Dependencias**: pocas y justificadas. Pide confirmación antes de añadir una. Previstas: `wrangler`, `vitest`. (`ws` ya no hace falta: la simulación usa el WebSocket incluido en Node 22.)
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
npm run simulate   # partida simulada: -- --bots 100 --etapas 2 --url http://localhost:8787 (Node 22+)
npm run deploy     # pasa los tests (predeploy) y hace wrangler deploy. Pasos completos: README, "Publicarlo en internet"
```

Probar desde otros dispositivos de la misma red: `npx wrangler dev --ip 0.0.0.0` y abrir `http://<IP-del-PC>:8787` en el móvil.
Probar con gente de fuera antes de desplegar (opcional): un túnel gratuito tipo `cloudflared tunnel --url http://localhost:8787` (verificar el comando vigente en la documentación).

## 10. Protocolo WebSocket

Definido en la Fase 1 y ampliado en las Fases 2, 3, 4, 5, 6 y 10. Constantes en `public/js/shared/protocol.js` (reexportadas por `src/protocol.js`). Validación de forma de cada mensaje entrante en `public/js/shared/validate.js` (`parseClientMessage`). **Quién** puede enviar cada tipo, en `src/permissions.js` (`ACCESS` + `checkAccess`): todo tipo nuevo debe añadirse a `ACCESS` (hay un test que lo exige).

**Conexión:** `GET /ws?sala=CODIGO` (código de 4 consonantes, alfabeto `BCDFGHJKMNPRSTVWXZ`). El Worker rechaza con HTTP 400 un código mal formado y con 403 un `Origin` de otro sitio (sin `Origin`, como en los bots de prueba, se permite). Si la sala no existe, el socket se abre solo para enviar `error room_not_found` y se cierra con 4004.

**Mantenimiento:** el cliente envía el texto plano `ping` cada 20 s y el runtime responde `pong` sin despertar al Durable Object. Si el cliente no recibe nada en 50 s, reconecta. Al volver a la pestaña o recuperar la red tras más de 15 s sin noticias, envía un `ping` y, si no llega respuesta en 4 s, abandona esa conexión y reconecta en el acto (típico al desbloquear el móvil). Lo que se intenta enviar sin conexión **no se guarda para después** (un "¡BINGO!" tardío sería peor): la interfaz avisa "Sin conexión" (`errors.offline`, solo del cliente).

**Formato:** JSON `{ t: "tipo", ...datos }`, máximo 2048 caracteres. Campos desconocidos → `bad_message`. Tipos desconocidos → `unknown_type`.

### Niveles de acceso

| Nivel | Quién |
|---|---|
| `any` | cualquier socket, también sin identificar |
| `player` | solo jugadores normales (no el anfitrión) |
| `playerOrHost` | jugadores y el socket de admin si `settings.hostPlays` está activo (desde la Fase 3: cartones, marcas, bingo) |
| `admin` | solo sockets autenticados con token de admin |
| `joined` | cualquier socket identificado: jugadores y anfitrión, juegue o no (Fase 10: reacciones) |

Un socket sin identificar que envía algo distinto de `hello` → `not_joined`. Sin permiso → `forbidden` (o `host_not_playing` si el anfitrión envía un mensaje de jugador sin "Jugar yo también").

### Cliente → servidor

| `t` | Campos | Acceso | Notas |
|---|---|---|---|
| `hello` (jugador) | `role: "player"`, `name?`, `playerToken?` (32 hex) | any | Al menos uno de `name` o `playerToken`. Con token conocido se reanuda la sesión (el nombre se ignora). Con token desconocido y nombre, entra como nuevo. |
| `hello` (admin) | `role: "admin"`, `adminToken` | any | Token inválido → `auth_failed`; caducado → `auth_expired`; ambos fatales (cierre 4005). Puede haber varias pestañas de admin a la vez. |
| `leave` | — | player | Borra al jugador de la sala (su nombre queda libre) y cierra con 4000. |
| `player.kick` | `playerId` (16 hex) | admin | Borra al jugador y cierra sus sockets con `kicked` (4002). Puede volver a entrar con el enlace. No se puede expulsar al anfitrión (→ `forbidden`). |
| `host.play` | `enabled`, `name` (obligatorio si `enabled`) | admin | Activa o desactiva "Jugar yo también". El nombre del anfitrión no puede coincidir con el de **ningún** jugador, ni siquiera desconectado (→ `name_taken`). Al desactivarlo se borran sus cartones. |
| `settings.update` | `maxCardsPerPlayer?` (1-10), `ballDisplaySeconds?` (3-15), `showHistoryToPlayers?`, `allowAutoMark?`, `showPrizeToPlayers?`, `disqualifyOnFalseBingo?`, `wildBallsPerRound?` (0-3) | admin | Al menos un campo. Los cartones existentes se conservan aunque el nuevo límite sea menor. Permitir `allowAutoMark` a mitad de ronda marca de golpe lo ya cantado a quien lo tenga activado. Todos reciben un `state` nuevo. |
| `cards.random` | `count` (1-10) | playerOrHost | Añade `count` cartones al azar. Si se pasaría del límite → `card_limit` y no añade ninguno. |
| `cards.mixed` | `fixed`: 5×5 de enteros 0-75 o `null` (vacía) | playerOrHost | El servidor completa los `null` al azar. Si no hay ningún `null`, equivale a manual. |
| `cards.manual` | `grid`: 5×5 de enteros 0-75 | playerOrHost | Las 24 casillas rellenas; el centro, `0`. |
| `cards.remove` | `cardId` (8 hex) | playerOrHost | Solo los propios (ajeno o inexistente → `card_not_found`). |
| `cards.regenerate` | `cardId` | playerOrHost | Cambia los números al azar conservando el id y la posición. |

| `round.start` | — | admin | `lobby` → `playing`. Suma 1 a `round`, borra bolas y marcas. Fuera del lobby → `round_running`. |
| `round.cancel` | — | admin | Anula la ronda (sin ganadores): vuelve a `lobby`, borra bolas, marcas y bingos, y conserva los cartones. Solo en `playing` o `paused` (si no → `round_not_running`). |
| `round.pause` / `round.resume` | — | admin | Pausa manual (no se reanuda sola). Reanudar con un bingo pendiente → `claims_pending`; con uno válido sin anunciar → `stage_won`. |
| `round.next` | — | admin | Solo en `round_over` (si no → `round_not_over`): vuelve a `lobby` y borra bolas, marcas y bingos. El Salón de la Fama se conserva. |
| `room.reset` | — | admin | Reiniciar sala: `lobby`, ronda 0 y Salón de la Fama vacío. Jugadores y cartones se conservan. |
| `stages.set` | `count` (1-3) | admin | Solo entre rondas. Las nuevas etapas son "cartón lleno" sin premio. Con más de una, se quita la jugada rápida. |
| `bingo.claim` | `cardId` | playerOrHost | En `playing` o `paused`. Pausa la partida y avisa a todos (`claim.new`). El servidor calcula `completedAt` con las bolas cantadas (no con las marcas). Errores: `round_not_running`, `card_not_found`, `disqualified`, `claim_exists` (ya tiene uno pendiente o ese cartón ya ganó la etapa), `too_many_claims` (tope por ronda). El del anfitrión lo resuelve el servidor en el acto: si es falso, la partida ni se para. |
| `claim.resolve` | `claimId` (8 hex), `valid` | admin | Solo bingos pendientes de la etapa en curso (`claim_not_found`, `claim_not_pending`). Los del anfitrión → `claim_auto`. Falso con `disqualifyOnFalseBingo` → fuera de esa ronda. Si ya no queda nada pendiente ni válido (y la pausa no era manual), la partida sigue sola. |
| `stage.close` | — | admin | "Anunciar ganador": exige ningún bingo pendiente (`claims_pending`) y al menos uno válido (`no_winner`). Pasa a la siguiente etapa (`playing`) o a `round_over` si era la última. Envía `stage.won` a todos. |
| `ball.draw` | — | admin | Solo en `playing` (en pausa → `round_paused`). Elige al azar (`crypto.getRandomValues`, sin sesgo) entre las que quedan, en ese momento. Menos de 3 s desde la anterior → `too_soon`. Sin bolas → `no_balls_left`. Con jugada rápida (`fast` en la figura de la etapa) solo elige entre las 15 de esa letra. Marca sola la bola a quien tenga `autoMark` si `allowAutoMark`. |
| `ball.undo` | — | admin | Devuelve la última bola al bombo y la quita de las marcas de todos. Sin bolas, o solo bolas de etapas ya cerradas → `nothing_to_undo`. Con un bingo pendiente o válido sin anunciar → `claims_pending`. Permite sacar otra enseguida. |
| `mark` | `cardId`, `row`, `col` (0-4), `on` | playerOrHost | En `playing` o `paused`. Marcar exige que el número ya haya salido (`not_called`); desmarcar siempre se puede. El centro libre no se guarda. Los errores llevan `cardId` y `cell`. La respuesta es siempre un `cards` con el estado real. |
| `wildcard.use` | `cardId`, `row`, `col` (0-4) | playerOrHost | Usa un comodín en esa casilla, en `playing` o `paused`. Gasta primero el del cartón (bola comodín) y, si no hay, uno de premio del jugador. Errores: `no_wildcard`; `wild_not_needed` (casilla libre, número ya cantado o casilla que ya tiene comodín). Llevan `cardId` y `cell`. Respuesta: `cards` y, si se gastó uno de premio, `state` a sus sockets. |
| `react` | `e` (índice 0-5 en `REACTIONS`: 🎉 👏 🔥 😂 ❤️ 🎄) | joined | Se reenvía a todos como `reaction` y no se guarda. Como mucho una cada 700 ms por socket y, en toda la sala, ráfagas de 12 y 6 por segundo sostenidas. Lo que pasa del límite se descarta sin avisar. |
| `prefs` | `autoMark` | playerOrHost | Activarlo sin `allowAutoMark` → `auto_mark_off` (desactivarlo siempre se puede). Se guarda en el servidor (sobrevive a recargas); si el admin deja de permitirlo, la preferencia se conserva pero no actúa. Al activarlo a mitad de ronda marca de golpe lo ya cantado. Respuesta: `state` a sus sockets. |
| `pattern.set` | `stage?` (0-2, defecto 0), `id` (máx. 32), `cells?` (solo si `id` es `custom`: índices 0-24, fila×5+columna), `fast?` (solo en `col-b`…`col-o` y con una sola etapa; por defecto `true`) | admin | Solo en `lobby` o `round_over` (si no → `round_running`). Id desconocido, personalizada sin ninguna casilla además del centro, o `fast` en otra figura → `bad_pattern`. Todos reciben un `state` nuevo. |
| `prize.set` | `stage?` (0-2, defecto 0) y **uno** de: `id` (catálogo), `text` (propio, 1-80 caracteres, sin `<` `>`), `surprise: true` (al azar del catálogo, lo elige el servidor), `clear: true` (sin premio) | admin | Se puede cambiar en cualquier momento. Errores: `bad_prize`, `prize_text_invalid`. Todos reciben un `state` nuevo. |

Todos los `cards.*` fallan con `cards_locked` si la sala no está en `lobby`. Los cartones inválidos devuelven `error` con `cell: {row, col}` (fila y columna 0-4) cuando el fallo está en una casilla concreta: `card_shape`, `card_center`, `card_out_of_range`, `card_repeated`, `card_incomplete`. Un cartón idéntico (mismos números en las mismas casillas) a otro de la sala → `card_duplicate`. Salir, ser expulsado o dejar de jugar (anfitrión) borra los cartones de ese jugador y sus bingos pendientes (si era el único, la partida sigue).

Un segundo `hello` en un socket ya identificado → `already_joined` (un jugador no puede "subir" a admin). Si la sesión de admin caduca con el socket abierto, el siguiente mensaje recibe `auth_expired` y se cierra con 4005.

### Servidor → cliente

| `t` | Campos | A quién |
|---|---|---|
| `welcome` | `role`, `you`, `playerToken` (solo jugadores) | Al socket que acaba de entrar. Para admin, `you` es su registro de jugador (`{id, name, isHost: true}`) o `null` si no juega. También se reenvía a los sockets de admin al cambiar `host.play`. |
| `state` | `room: {code, status, round}`, `players`, `settings` (jugador: `{maxCardsPerPlayer, ballDisplaySeconds, showHistoryToPlayers, allowAutoMark, wildBallsPerRound}`; admin: todos), `cards: [{id, grid, marks, wild, wildTokens}]` (los propios; para admin, los del anfitrión si juega; `wild`: números con comodín; `wildTokens`: comodines de la bola comodín sin usar), `prefs: {autoMark, wildcards: {available, next}}` (comodines de premio: los que puede usar ya y los ganados para la próxima ronda), `setup: {stages: [{pattern: {id, cells?, fast?}, prize: {kind: 'catalog', id} \| {kind: 'custom', text} \| {kind: 'hidden'} \| null}], current}` (`hidden`: al jugador, si hay premio, no `showPrizeToPlayers` y esa etapa aún no tiene ganador), `claims` (bingos de la etapa en curso; jugador: `{id, playerId, name, isHost, status, auto, disqualified}`; admin: además `cardId, grid, wild, ballCount, completedAt, currentCount, cells` con las casillas ganadoras), `hall: [{round, stage, stages, pattern, prize, winners: [{name, isHost}]}]`, `stats: {rounds, balls, wildUsed, topWinners, topFalses, fastest, hot}` (estadísticas de la sesión, iguales para todos; se borran con `room.reset`), `game: {count, last: {ball, agoMs} \| null (bola 0 si lo último fue una bola comodín), history?, disqualified, manualPause, lockedBalls (admin)}` | Al entrar o reconectar, a los admin tras `host.play`, y a todos tras cualquier cambio de ajustes, ronda, etapas, figura, premio o bingos. `history` solo va al admin o si `showHistoryToPlayers`. `agoMs` lo calcula el servidor para no depender del reloj del cliente. |
| `players` | `players: [{id, name, isHost, connected, cardCount}]` | A todos los sockets identificados (jugadores y admin) cuando cambia la lista o el número de cartones de alguien. Ordenada por nombre. Nunca lleva tokens ni números de cartones. |
| `cards` | `cards: [{id, grid, marks, wild, wildTokens}]` | Solo a los sockets del dueño tras cualquier cambio en sus cartones o marcas. |
| `ball.drawn` | `ball`, `count`, `spinMs`, `wild?` | A todos. Cada cliente gira el bombo `spinMs` (2,5 s) y luego muestra la bola `ballDisplaySeconds`. La bola comodín llega como `ball: 0` con `wild: true`: no cuenta en `count` ni va al historial. |
| `ball.undone` | `ball`, `count`, `last` | A todos. |
| `claim.new` | `claim` (pública) | A todos, al cantar bingo. |
| `claim.resolved` | `claim` (pública, con `status` y `disqualified`) | A todos, al resolver (o en el acto si es del anfitrión). |
| `reaction` | `e`, `name` (o `null` si es el anfitrión que no juega), `isHost` | A todos. |
| `stage.won` | `round`, `stage`, `stages`, `last`, `winners: [{name, isHost}]`, `pattern`, `prize` (revelado), `next: {pattern} \| null` | A todos, al anunciar ganador. |
| `error` | `code`, `fatal?` | Al socket que causó el error. Los textos de cada `code` están en `i18n/es.js` → `errors`. |

**Códigos de error:** `bad_message`, `message_too_large`, `unknown_type`, `room_not_found`, `room_full`, `name_empty`, `name_too_long`, `name_invalid`, `name_taken`, `unknown_player`, `not_joined`, `already_joined`, `session_replaced`, `forbidden`, `host_not_playing`, `auth_failed`, `auth_expired`, `kicked`, `player_not_found`, `card_limit`, `cards_locked`, `card_not_found`, `card_shape`, `card_center`, `card_out_of_range`, `card_repeated`, `card_incomplete`, `card_duplicate`, `round_running`, `round_not_running`, `too_soon`, `no_balls_left`, `nothing_to_undo`, `not_called`, `bad_pattern`, `bad_prize`, `prize_text_invalid`, `auto_mark_off`, `bad_stage`, `round_paused`, `round_not_over`, `claim_exists`, `claim_not_found`, `claim_not_pending`, `claim_auto`, `claims_pending`, `stage_won`, `no_winner`, `disqualified`, `too_many_claims`, `no_wildcard`, `wild_not_needed`, `rate_limited` (más de 30 mensajes seguidos o más de 10 por segundo sostenidos; se avisa una vez por racha y lo demás se descarta).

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
