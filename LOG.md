# LOG.md — Bitácora de desarrollo

> Cada sesión o fase añade una entrada **al final** (orden cronológico). No borres entradas antiguas.
> Su objetivo: que cualquier agente (o el propio usuario) pueda retomar el trabajo exactamente donde se dejó.

## Estado actual (actualizar siempre)

- **Fase en curso:** Fase 0 terminada, pendiente de aprobación del usuario
- **Último paso completado:** Andamiaje (Fase 0)
- **Siguiente paso:** Fase 1 — Salas y jugadores en tiempo real (tras la aprobación)
- **¿Funciona `npm run dev`?** Sí (http://localhost:8787 y /api/health)
- **Problemas conocidos:** ninguno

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
