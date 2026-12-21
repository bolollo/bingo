# PLAN.md — Bingo Familia Llatas Plus

> Reglas de trabajo y restricciones: ver `AGENT.md`. Historial y estado actual: ver `LOG.md`.
> Marca `[x]` las tareas al completarlas. Última revisión del plan: 2026-12-20.

## 1. Objetivo

Un bingo online, gratuito y de temática navideña venezolana, para que una familia repartida en varios países juegue junta durante una videollamada. Entrar es instantáneo (código de sala + nombre). Un anfitrión con usuario y contraseña saca las bolas, elige la figura de cada ronda, valida los bingos y reparte premios virtuales.

## 2. Decisiones cerradas

| Tema | Decisión |
|---|---|
| Formato | 75 bolas, cartón 5×5 B-I-N-G-O, centro libre |
| Hosting | Cloudflare gratis: Worker + Durable Object (SQLite) + static assets, en `*.workers.dev` |
| Frontend | HTML/CSS/JS vanilla, sin build, móvil primero |
| Salas | Las crea el admin; código corto de 4 letras (sin letras ambiguas como O/0, I/1) y enlace `?sala=CODIGO` |
| Jugadores | Sin cuenta. Nombre único por sala (sin distinguir mayúsculas). Token en `localStorage` para reconectar |
| Aforo | Sin tope duro; objetivo cómodo ~100 por sala. Tope configurable (por defecto 100) |
| Cartones | Máx. por jugador configurable por el admin (defecto 4). Se eligen **antes** de que empiece la ronda y quedan bloqueados mientras dura |
| Marcado | Manual (solo números ya cantados). Opción por jugador de marcado automático, si el admin la permite |
| Bolas | Se ve la bola grande unos segundos (defecto 6 s, el admin puede ajustar entre 3 y 15). Luego se oculta. Los jugadores no ven el historial salvo que el admin lo active |
| Bingo | Siempre manual: botón del jugador → partida en pausa → el servidor calcula → el admin valida |
| Voz sintética | Opcional, **desactivada por defecto**, y es una preferencia de cada dispositivo. El anfitrión canta en la videollamada |
| Premios | Virtuales (ver catálogo) |
| Idioma | Solo español |
| Admin juega | **Sí, opcional.** Interruptor "Jugar yo también": el anfitrión juega con sus propios cartones. Para evitar conflicto de intereses, el servidor resuelve automáticamente sus propios bingos (ver 3.4 y 3.8) |
| Bingo falso | Aviso al jugador y, si el admin lo activa, queda inhabilitado esa ronda |

## 3. Reglas del juego (especificación)

### 3.1 Cartón
- Columnas: B 1-15, I 16-30, N 31-45, G 46-60, O 61-75. Sin repetidos dentro de una columna. Centro (fila 3, columna N) = libre, cuenta siempre como marcado.
- Representación sugerida: matriz 5×5 de filas; `0` = casilla libre.
- No se permiten dos cartones idénticos en la misma sala.
- Tres formas de crearlo:
  1. **Aleatorio**: el jugador pide N cartones.
  2. **Mixto**: el jugador fija algunos números (respetando el rango de su columna y sin repetir) y el servidor completa el resto al azar.
  3. **Manual**: el jugador rellena las 24 casillas. UI con selector limitado al rango de cada columna y números ya usados deshabilitados.
- El servidor valida **todos** los cartones recibidos aunque el cliente ya lo haya hecho.

### 3.2 Sorteo
- Al iniciar la ronda se crea un bombo con 1-75. Cada vez que el admin pulsa "Sacar bolita", el servidor elige al azar entre las restantes (`crypto.getRandomValues`, sin sesgo de módulo).
- Separación mínima entre sorteos (~3 s) para evitar doble clic accidental.
- Todos los clientes reciben el evento y reproducen la **misma animación** del bombo (giro ~2,5 s) antes de revelar la bola.
- "Deshacer última bola" (admin, con confirmación): devuelve la bola al bombo y limpia esa marca a los jugadores.

### 3.3 Marcado
- El jugador envía `mark`; el servidor acepta solo si el número ya fue cantado y está en ese cartón. Las marcas se guardan en el servidor (para reconexión).
- Con marcado automático el servidor marca al cantarse cada bola.

### 3.4 Bingo y validación
1. El jugador pulsa "¡BINGO!" y elige el cartón (si tiene varios).
2. El servidor pone la partida en **pausa**, crea una *reclamación* y avisa a todos ("María cantó BINGO, ¡verificando!").
3. El servidor calcula: `válido` (según figura y bolas cantadas), `completado en bola #X`, `bola actual #Y`.
4. El admin ve el cartón con las casillas de la figura resaltadas y decide **Válido** o **Falso**.
5. Si hay varias reclamaciones seguidas, se revisan por orden de llegada. Varias válidas = **empate**, el premio se comparte.
6. Al resolver todas: si hubo al menos una válida, el admin cierra la ronda (se anuncia ganador/es, confeti, Salón de la Fama). Si todas fueron falsas, se reanuda la partida.
   - Con **etapas** (premios intermedios, Fase 6): "cerrar" anuncia el ganador de la etapa y la partida sigue con las mismas bolas en la siguiente; la ronda termina al cerrar la última.
7. Reclamaciones recibidas con la ronda ya cerrada se rechazan.
8. Si quien canta bingo es **el propio anfitrión** (cuando juega), el admin no puede resolverlo: el servidor aplica su cálculo (válido o falso) y lo anuncia a todos. Ver 3.8.

### 3.5 Estados de sala
`lobby` → `playing` ⇄ `paused` → `round_over` → (nueva ronda) → `lobby`

- `lobby`: se eligen cartones; el admin escoge figura y premio.
- Nueva ronda: se reinician bolas y marcas; los cartones se conservan (el jugador puede cambiarlos).
- Quien entra con la ronda en curso puede mirar y prepararse para la siguiente.

### 3.6 Catálogo de figuras
Estructura de datos de un patrón: `{ id, nameKey, category, kind, ... }` con tres `kind`:
- `shape`: lista fija de casillas que deben estar completas.
- `anyOf`: gana si se completa **cualquiera** de varias figuras (p. ej. "cualquier línea").
- `lines`: gana si se completan **al menos N líneas** (p. ej. doble línea).

La casilla libre central cuenta siempre como marcada.

| Categoría | Figuras |
|---|---|
| Líneas | Horizontal (una fila concreta o cualquiera), vertical (columna concreta o cualquiera), diagonal (cualquiera), cualquier línea, doble línea |
| Una letra | Columna B, I, N, G u O |
| Figuras | Cuatro esquinas, X, cruz (+), marco/perímetro, rombo, sello postal (esquina de 4 casillas) |
| Letras | T, L, H, Z, N, U, C |
| Navideñas | Árbol de Navidad, estrella, corazón |
| Grande | Cartón lleno |
| Libre | **Personalizada**: el admin dibuja la figura tocando casillas en una cuadrícula 5×5 |

El admin elige la figura al preparar cada ronda y la ve (y los jugadores también) como una mini-cuadrícula resaltada.

### 3.7 Catálogo de premios virtuales
Archivo `public/js/shared/prizes.js`. El admin puede elegir uno del catálogo, escribir uno propio o pulsar **"Premio sorpresa"** (aleatorio). Los **títulos** pasan al Salón de la Fama.

- **Títulos honoríficos:** Rey/Reina de la Hallaca · Gran Maestro del Pan de Jamón · Parrandero/a del Año · Embajador/a del Ponche Crema · Estrella del Aguinaldo · Cuatrista Honorario/a · Capitán/Capitana de la Gaita.
- **Poderes del ganador:** **bola comodín para la próxima ronda** (Fase 10) · elige la figura de la próxima ronda · elige el aguinaldo o gaita de fondo en la videollamada · **cantante por un día** (canta las próximas 5 bolas en la videollamada) · decide el tema de la foto familiar (suéter feo, gorro navideño, pijama) · nombra al "brindis oficial" de la noche.
- **Retos suaves:** cantar un aguinaldo ante todos · mandar una dedicatoria a quien quiera · contar su mejor anécdota navideña · bailar 10 segundos frente a la cámara · ponerle un reto simpático al anfitrión · imitar al familiar que los demás adivinen.
- **Banquete virtual (con emoji):** una hallaca 🫔 · un pernil 🍖 · pan de jamón 🥖 · torta negra 🎂 · dulce de lechosa 🍬 · ponche crema 🥛 · un estreno de Navidad 👗 · un abrazo virtual 🤗.
- **Cupones familiares:** cupón por una receta de la abuela · cupón por una videollamada privada de 10 min con quien el ganador elija.
- **Premio sorpresa:** sale al azar del catálogo.

La bola comodín y la ruleta de premios animada se añadieron en la Fase 10.

### 3.8 El anfitrión también juega (opcional)
- **Interruptor** "Jugar yo también" en el panel del admin (`settings.hostPlays`). Al activarlo se pide el nombre con el que aparecerá (defecto "Anfitrión"), con la misma regla de nombre único de la sala.
- Se crea un registro de jugador especial (`isHost: true`) ligado a la sesión de admin. **El mismo socket** (autenticado con el token de admin) puede enviar mensajes de admin y, mientras `hostPlays` esté activo, también mensajes de jugador. Si se desconecta y vuelve, conserva cartones y marcas.
- Aparece en la lista de jugadores con una insignia (👑). Mismas reglas de cartones que los demás: límite, tres formas de crearlos, bloqueo al empezar la ronda, marcado manual o automático.
- **UI:** el panel de admin tiene dos pestañas, **Control** y **Mis cartones**. En pantallas anchas, "Mis cartones" puede ir en una columna lateral. El botón "¡BINGO!" funciona igual que para los demás.
- **Imparcialidad:** el anfitrión **no puede validar ni rechazar sus propias reclamaciones**. El servidor aplica su cálculo y lo anuncia a todos ("El anfitrión cantó bingo: ¡VÁLIDO!"). Las reclamaciones de los demás las sigue resolviendo el admin. Si hay empate con otro jugador, se comparte el premio.
- **Ventaja inherente:** el anfitrión conoce todas las bolas porque las saca él. Se acepta como parte del rol. Su marcado sigue siendo solo de números cantados, y no puede ver los cartones de otros salvo los de quien canta bingo.
- **Cambios en mitad de una ronda:** desactivar "Jugar yo también" durante una ronda pide confirmación y retira sus cartones de esa ronda. Activarlo durante una ronda no le da cartones hasta la siguiente (igual que a quien entra tarde).
- **Premios:** puede ganar como cualquiera y sale en el Salón de la Fama.

## 4. Arquitectura

### 4.1 Flujo general
```
Navegador ──HTTP──► Worker ──► static assets (public/)
    │                 │
    │                 ├─ POST /api/admin/login   → token firmado
    │                 ├─ POST /api/admin/room    → crea sala (requiere token) → código
    │                 └─ GET  /ws?sala=CODIGO    → upgrade a WebSocket → Durable Object "BingoRoom"
    └──WebSocket JSON──► BingoRoom (estado + reglas + difusión)
```
Un Durable Object por sala (`idFromName(codigo)`). Usar la **WebSocket Hibernation API** (`ctx.acceptWebSocket`, `serializeAttachment`) y reconstruir el estado desde el almacenamiento al despertar (`blockConcurrencyWhile`). Snapshot del estado en almacenamiento tras cada mutación.

### 4.2 Estado de la sala (boceto)
`{ code, createdAt, lastActivity, status, settings, patternId/custom, prize, round, balls[], remaining[], players{}, cards{}, claims[], winners[], hallOfFame[] }`

`settings`: `maxCardsPerPlayer`, `ballDisplaySeconds`, `showHistoryToPlayers`, `disqualifyOnFalseBingo`, `maxPlayers`, `hostPlays`.
Cada entrada de `players` incluye `isHost` (verdadero solo para el registro del anfitrión).

### 4.3 Mensajes (boceto; se fija en la Fase 1 y se documenta en `AGENT.md`)
Formato `{ t: "tipo", ... }`.

| Dirección | Mensajes |
|---|---|
| Cliente → servidor (todos) | `hello {role, sala, name?, playerToken?, adminToken?}` |
| Jugador → servidor | `cards.random {count}` · `cards.mixed {fixed}` · `cards.manual {grid}` · `cards.remove {cardId}` · `mark {cardId, row, col}` · `prefs {autoMark}` · `bingo.claim {cardId}` |
| Admin → servidor | `settings.update` · `host.play {enabled, name?}` · `pattern.set` · `prize.set` · `round.start` · `ball.draw` · `ball.undo` · `round.pause` · `round.resume` · `claim.resolve {claimId, valid}` · `round.close` · `round.next` · `player.kick {playerId}` |
| Servidor → clientes | `state` (instantánea personalizada por rol) · `players` · `ball.drawn {ball}` · `claim.pending` · `claim.resolved` · `round.won {winners, prize}` · `error {code}` |

### 4.4 Privacidad de la información
El servidor envía a cada jugador **solo**: su estado, sus cartones y marcas, la última bola (y el historial únicamente si el admin lo permite), la figura/premio actual y la lista de nombres conectados. El socket del anfitrión recibe además todo lo de admin; si `hostPlays` está activo, recibe también su propia vista de jugador (sus cartones y marcas).

## 5. Fases

> Cada fase termina con: criterios cumplidos, tests verdes, `LOG.md` actualizado y pasos de prueba entregados al usuario.

### Fase 0 — Andamiaje y entorno local
**Objetivo:** proyecto que arranca en local mostrando una página.
- [x] `package.json` con scripts `dev`, `test`, `deploy` (y dependencias `wrangler`, `vitest`).
- [x] `wrangler.jsonc` mínimo (Worker, `assets` → `./public`, binding del Durable Object). Consultar documentación actual.
- [x] `.gitignore`, `.dev.vars.example` (ADMIN_USER, ADMIN_PASS, SESSION_SECRET).
- [x] `src/worker.js` que sirve assets y responde `/api/health`.
- [x] `public/index.html` con el nombre del juego, variables CSS del tema y un estilo base móvil.
- [x] Estructura de carpetas de `AGENT.md` creada.
- [x] `git init` y primer commit (si el usuario quiere git).

**Aceptación:** `npm install && npm run dev` abre una página con el título "Bingo Familia Llatas Plus" y `/api/health` devuelve OK.
**Cómo probar:** abrir `http://localhost:8787`.

### Fase 1 — Salas y jugadores en tiempo real
**Objetivo:** varias pestañas se ven entre sí en una sala.
- [x] Clase `BingoRoom` con Hibernation API y persistencia del estado.
- [x] Endpoint `/ws?sala=` y protocolo `hello` / `state` / `players` / `error`.
- [x] Pantalla de entrada: código de sala + nombre (valida longitud y nombre repetido).
- [x] Token de jugador en `localStorage`; reconexión automática con reintentos (backoff).
- [x] Lista de jugadores conectados/desconectados.
- [x] Creación provisional de sala para pruebas (se protege con login en Fase 2).
- [x] Tests de validación de nombres y mensajes.
- [x] Documentar el protocolo en `AGENT.md`.

**Aceptación:** dos pestañas con nombres distintos se ven mutuamente; recargar una conserva la identidad; una sala inexistente da error claro.

### Fase 2 — Administrador
**Objetivo:** solo el anfitrión controla la sala.
- [x] `POST /api/admin/login` con comparación en tiempo constante, retraso en fallos y token HMAC con caducidad.
- [x] Secretos desde `.dev.vars` (local) y `wrangler secret` (producción).
- [x] `admin.html`: login, "Crear sala" (devuelve código y enlace copiable), panel con lista de jugadores y opción de expulsar.
- [x] Autorización de mensajes de admin en el servidor. Tests de rechazo de acciones sin permiso.
- [x] Cierre/reapertura del panel conserva la sesión (token en `sessionStorage`).
- [x] Interruptor "Jugar yo también" (ver 3.8): registro de jugador `isHost`, nombre único, el socket de admin acepta mensajes de jugador solo si `hostPlays` está activo, reconexión conserva su identidad. Tests de permisos.

**Aceptación:** sin login no se crea sala ni se ejecutan acciones de admin; con login sí. Probar enviando manualmente un mensaje de admin desde un jugador: se rechaza.

### Fase 3 — Cartones
**Objetivo:** cada jugador arma sus cartones.
- [x] `shared/cards.js`: generación aleatoria, completar mixto, validar manual, detección de duplicados. Tests exhaustivos (rangos, sin repetidos, centro libre).
- [x] Mensajes `cards.*` y límite por jugador.
- [x] UI: elegir cuántos aleatorios; modo mixto; constructor manual con selector por columna; borrar y regenerar un cartón.
- [x] Vista de "mis cartones" (carrusel horizontal en móvil).
- [x] Bloqueo de cambios al empezar la ronda. *(Hecho en servidor y UI, con tests; se comprueba a mano en la Fase 4, cuando exista `round.start`.)*
- [x] Pestaña "Mis cartones" en el panel del admin reutilizando los mismos componentes de cartones que los jugadores (solo visible con `hostPlays` activo).

**Aceptación:** se pueden crear cartones de las tres formas; los inválidos se rechazan con mensaje claro; el límite se respeta.

### Fase 4 — Bombo y sorteo
**Objetivo:** se puede jugar cantando bolas.
- [x] `round.start`, `ball.draw` (aleatorio seguro, separación mínima), `ball.undo`.
- [x] Bombo animado (jaula giratoria con bolas-adorno; CSS/SVG/canvas) que gira al pulsar y suelta la bola; misma animación sincronizada en todos los clientes.
- [x] Bola grande visible `ballDisplaySeconds`, luego se oculta; el admin ve tablero 1-75 con las cantadas y el historial.
- [x] Marcado manual con validación del servidor y opción de marcado automático.
- [x] Voz sintética **opcional** (interruptor por dispositivo, apagado por defecto) con `speechSynthesis`.
- [x] Respeto de `prefers-reduced-motion`.

**Aceptación:** admin saca bolas, todos ven el giro y la bola; un jugador marca solo números cantados; recargar conserva marcas y estado.

### Fase 5 — Figuras y premios
**Objetivo:** el admin prepara cada ronda.
- [x] `shared/patterns.js` con el catálogo (3.6) y función `isPatternComplete(card, calledSet)`; tests por figura.
- [x] Selector de figura con mini-vista previa y **editor de figura personalizada**.
- [x] `shared/prizes.js` con el catálogo (3.7), selector, texto libre y "premio sorpresa".
- [x] Mostrar la figura y el premio a todos los jugadores (y resaltar en el cartón las casillas que cuentan).

- [x] Ajustes pedidos por el usuario tras probar la fase: el admin permite (o no) el marcado automático; el premio es sorpresa para los jugadores salvo que el admin lo muestre; **jugada rápida** en figuras de una columna (solo salen bolas de esa letra, casilla marcada por defecto).

**Aceptación:** cada figura del catálogo se evalúa correctamente en los tests; el admin cambia figura y premio entre rondas.

### Fase 6 — Cantar bingo, validación y ganadores
**Objetivo:** una ronda completa de principio a fin.
- [x] Botón "¡BINGO!" del jugador, con selección de cartón.
- [x] Pausa automática, cola de reclamaciones, cálculo "completado en bola #X / actual #Y".
- [x] Panel del admin para validar: cartón con casillas resaltadas, indicador del servidor y botones Válido / Falso.
- [x] Empates, bingo falso (aviso y descalificación opcional), reanudar partida.
- [x] Cierre de ronda: anuncio a todos, confeti, premio, **Salón de la Fama** de la sesión.
- [x] Siguiente ronda (reinicia bolas y marcas, conserva cartones), pausa/reanudar, reiniciar sala.
- [x] Tests de reclamaciones concurrentes y de los estados de sala.
- [x] Reclamaciones del anfitrión: resolución automática por el servidor, el admin no puede anularla, anuncio a todos y empate con otro jugador. Tests.
- [x] **Premios intermedios por etapas** (pedido por el usuario): 1-3 etapas por ronda, cada una con figura y premio; al anunciar el ganador de una se sigue con las mismas bolas.

**Aceptación:** se juega una ronda completa con varios jugadores, incluyendo un bingo falso y un empate.

### Fase 7 — Tema navideño venezolano, sonido y vista de proyección
**Objetivo:** que se vea y suene a Navidad.
- [x] Sistema de diseño con variables CSS: rojo navideño, verde pino, dorado, crema; fuentes OFL autoalojadas.
- [x] Bolas del bombo como **bolas de árbol de Navidad** con letra y número en dorado.
- [x] Fondo con luces navideñas y detalles venezolanos (nacimiento/pesebre, estrellas de aguinaldo, cuatro y maracas, hallaca y pan de jamón como fichas de marcado).
- [x] Textos con sabor local en `i18n/es.js`.
- [x] Sonidos sintetizados (giro del bombo, caída de bola, campana de bingo, fanfarria) con interruptor general. Soporte para audios propios en `public/audio/`.
- [x] (Opcional) `/tv`: vista limpia de solo bombo y bola cantada, por si el anfitrión comparte pantalla.

**Aceptación:** el tema se aplica en todas las pantallas sin romper la legibilidad; el sonido se puede silenciar globalmente.

### Fase 8 — Pulido, accesibilidad y pruebas reales
**Objetivo:** listo para la familia.
- [x] Tamaños de letra (normal / grande / extra grande) y alto contraste; botones táctiles grandes.
- [x] Wake Lock para que la pantalla no se apague.
- [x] Manejo de desconexiones, pérdida de señal y reconexión durante pausa o reclamación.
- [x] `scripts/simulate.js`: 20 y 100 bots que entran, eligen cartones, marcan y cantan bingo.
- [ ] Pruebas en varios móviles reales (iOS y Android) y navegadores, incluyendo el anfitrión jugando desde su propio dispositivo.
- [ ] Prueba con gente de fuera de casa mediante un túnel gratuito (opcional).
- [x] Alarma de limpieza de salas inactivas.
- [x] Revisión de seguridad (checklist de `AGENT.md` §6).
- [x] Documentar en un `README.md` corto cómo usarlo (para el anfitrión, en español).

**Aceptación:** una partida simulada de 100 bots termina sin errores; la prueba real con ~5 dispositivos sale bien.

### Fase 9 — Despliegue en Cloudflare (gratis)
**Objetivo:** enlace público para la familia.
- [x] Cuenta gratuita de Cloudflare y `wrangler login`.
- [x] Secretos de producción: `wrangler secret put ADMIN_USER`, `ADMIN_PASS`, `SESSION_SECRET`.
- [x] Verificar en la documentación vigente los límites de la capa gratuita y que la configuración del Durable Object (SQLite) es correcta. (2026-12-20: se pasó de `migrations` a `exports`, el formato actual)
- [x] `npm run deploy` y prueba completa en el dominio `workers.dev`.
- [x] Anotar en `LOG.md` la URL final y cómo cambiar la contraseña del admin.
- [x] Ensayo general con 3-4 familiares antes del día D.

**Aceptación:** la familia entra con el enlace y juega una ronda sin problemas.

### Fase 10 — Extras (opcional, según el tiempo)
- [x] Reacciones con emojis flotantes: 🎉 👏 🔥 😂 ❤️ 🎄, con el nombre de quien la manda, en todas las pantallas (también la TV). Con límite de envío por persona y por sala, y no se guardan.
- [x] Ruleta animada de premios: si el premio era sorpresa, al anunciar el ganador gira y se para en el premio real (en los jugadores y en la TV).
- [x] Bola comodín (decidido con el usuario, 2026-12-21; detalle en `AGENT.md` §5):
  - premio "Bola comodín" para usar desde la ronda siguiente;
  - bola comodín que sale del bombo (0-3 por ronda) y da un comodín a cada cartón.
- [x] Estadísticas de la sesión: rondas y bolas, quién gana más, los más apurados (bingos falsos), el bingo más rápido, la bola que más sale y los comodines usados.
- ~~Varias salas simultáneas con panel de salas del admin.~~ Descartado por el usuario (2026-12-21).

## 6. Riesgos y notas

- **Latencia de la videollamada:** los jugadores oirán la bola unos segundos después (o antes) de verla. Por eso existen "completado en bola #X" y la tolerancia del admin, y el tiempo de bola visible es ajustable.
- **Límites de la capa gratuita:** una partida familiar queda muy por debajo, pero verifica los límites vigentes antes del despliegue. Si se excedieran, las operaciones fallan hasta el reinicio diario; mantener los mensajes pequeños y pocos.
- **Cambios en Cloudflare:** la configuración de Durable Objects y Wrangler evoluciona; seguir siempre la documentación actual.
- **Autoplay de audio y voz en móviles:** los navegadores exigen un gesto del usuario antes de reproducir sonido; hay que "desbloquear" el audio al entrar o al pulsar un botón.
- **Privacidad:** solo se guardan nombres en sala, que se borra con la alarma de limpieza.
- **Anfitrión que juega:** conflicto de intereses al validar. Resuelto con la validación automática de sus propios bingos (3.8). Ventaja de conocer las bolas: inherente al rol y aceptada.
