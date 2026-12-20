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
│  ├─ auth.js                # login admin y tokens firmados (HMAC)
│  ├─ room.js                # clase Durable Object BingoRoom (orquesta: estado, permisos, difusión)
│  ├─ players.js             # registro de jugadores (funciones puras, con tests)
│  ├─ random.js              # aleatoriedad segura (crypto.getRandomValues, sin sesgo)
│  └─ protocol.js            # reexporta public/js/shared/protocol.js
├─ public/                   # todo lo que se sirve al navegador
│  ├─ index.html             # jugadores
│  ├─ admin.html             # anfitrión
│  ├─ css/
│  ├─ js/
│  │  ├─ shared/             # LÓGICA PURA usada por servidor y cliente (sin DOM, sin APIs de Workers)
│  │  │  ├─ constants.js  protocol.js  cards.js  patterns.js  validate.js  prizes.js
│  │  ├─ net/socket.js       # WebSocket con reconexión y ping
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
- **Marcado manual** por el jugador (el servidor solo acepta marcar números ya cantados). Opción por jugador de **marcado automático**.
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

Definido en la Fase 1. Constantes en `public/js/shared/protocol.js` (reexportadas por `src/protocol.js`); validación de cada mensaje entrante en `public/js/shared/validate.js` (`parseClientMessage`).

**Conexión:** `GET /ws?sala=CODIGO` (código de 4 consonantes, alfabeto `BCDFGHJKMNPRSTVWXZ`). El Worker rechaza con HTTP 400 un código mal formado y con 403 un `Origin` de otro sitio (sin `Origin`, como en los bots de prueba, se permite). Si la sala no existe, el socket se abre solo para enviar `error room_not_found` y se cierra con 4004.

**Mantenimiento:** el cliente envía el texto plano `ping` cada 20 s y el runtime responde `pong` sin despertar al Durable Object. Si el cliente no recibe nada en 50 s, reconecta.

**Formato:** JSON `{ t: "tipo", ...datos }`, máximo 2048 caracteres. Campos desconocidos → `bad_message`. Tipos desconocidos → `unknown_type`.

### Cliente → servidor

| `t` | Campos | Quién | Notas |
|---|---|---|---|
| `hello` | `role: "player"`, `name?`, `playerToken?` (32 hex) | cualquier socket aún sin identificar | Al menos uno de `name` o `playerToken`. Con token conocido se reanuda la sesión (el nombre se ignora). Con token desconocido y nombre, entra como nuevo. Un segundo `hello` en el mismo socket → `already_joined`. |
| `leave` | — | jugador identificado | Borra al jugador de la sala (su nombre queda libre) y cierra el socket con 4000. |

### Servidor → cliente

| `t` | Campos | A quién |
|---|---|---|
| `welcome` | `you: {id, name, isHost}`, `playerToken` | Solo al socket que acaba de entrar. El token es secreto y solo lo recibe su dueño. |
| `state` | `room: {code, status}`, `players: [...]` | Al entrar o reconectar (instantánea). |
| `players` | `players: [{id, name, isHost, connected}]` | A todos los jugadores identificados cuando alguien entra, sale, se desconecta o reconecta. Ordenada por nombre. |
| `error` | `code`, `fatal?` | Al socket que causó el error. Los textos para cada `code` están en `i18n/es.js` → `errors`. |

**Códigos de error:** `bad_message`, `message_too_large`, `unknown_type`, `room_not_found`, `room_full`, `name_empty`, `name_too_long`, `name_invalid`, `name_taken`, `unknown_player`, `not_joined`, `already_joined`, `session_replaced`.

**Códigos de cierre propios** (el cliente no reintenta con ellos): `4000` salió de la sala · `4001` sesión sustituida por otra pestaña o dispositivo · `4004` sala inexistente.

**Reglas de identidad:**
- Nombre: 1-24 caracteres tras normalizar (NFC, espacios colapsados), sin `<` `>` ni caracteres de control o de dirección. Único en la sala sin distinguir mayúsculas.
- Si el nombre pertenece a alguien **conectado** → `name_taken`. Si pertenece a alguien **desconectado**, quien entra toma su lugar (caso "cambié de móvil") y se genera un token nuevo, de modo que el dispositivo anterior pierde la sesión. Nunca se puede tomar el lugar del anfitrión.
- El mismo token en una segunda pestaña sustituye a la primera (`session_replaced`, cierre 4001).
- El cliente guarda `{token, name}` en `localStorage` (`bingoLlatas.session.<CODIGO>`) y reconecta solo con backoff (1, 2, 4, 8 y 15 s, con variación aleatoria).

**Creación de salas (provisional, Fase 1):** `POST /api/dev/room` → `{ok, code}`. Solo funciona con `DEV_ROOMS=1` en `.dev.vars`. En la Fase 2 se sustituye por `POST /api/admin/room` con token de admin.

## 11. Cómo retomar la sesión (para ti, agente nuevo)

1. Lee este archivo, luego `PLAN.md` y por último **la última entrada de `LOG.md`** (indica la fase actual, lo hecho, lo pendiente y los problemas conocidos).
2. Ejecuta `git status` y `git log --oneline -10` si hay git. Ejecuta `npm test` y `npm run dev` para confirmar que el estado coincide con el log.
3. Si el log y el código no coinciden, dilo al usuario antes de seguir.
4. Continúa por la primera tarea sin marcar de la fase en curso.
