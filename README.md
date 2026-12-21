# Bingo Familia Llatas Plus 🎄

Bingo navideño para jugar en familia por videollamada.
- **El anfitrión** saca las bolas, elige la figura y el premio, y valida los bingos.
- **Los demás** juegan desde el móvil con un enlace.
- **Sin cuentas, sin anuncios y gratis.**

**Para jugar:** https://bingo-familia-llatas-plus.bolosig.workers.dev
- Jugadores: abren el enlace (o el que comparte el anfitrión con el código de sala).
- Anfitrión: https://bingo-familia-llatas-plus.bolosig.workers.dev/admin

## Antes de la partida (una vez)

Hace falta [Node.js](https://nodejs.org) 20 o superior (22 para la partida simulada).

```bash
npm install
cp .dev.vars.example .dev.vars    # y edítalo: usuario, contraseña y un secreto largo
npm run dev                       # abre http://localhost:8787
```

En `.dev.vars` pon una **contraseña larga**: es lo único que protege el panel del anfitrión.
Ese archivo no se sube a git.

Para jugar con la familia de verdad, el juego debe estar publicado en internet (ver "Publicarlo en internet", más abajo).
Para probar en casa antes, con los móviles en la misma wifi:
1. Arranca con `npx wrangler dev --ip 0.0.0.0`.
2. En el móvil, abre `http://<IP-del-ordenador>:8787`.

## La partida, paso a paso

1. **Entra al panel:** ve a `/admin`, entra con tu usuario y pulsa **Crear sala nueva**. Te da un código de 4 letras.
2. **Comparte el enlace:** pulsa **Copiar enlace** y mándalo al grupo de la familia. Cada uno entra con su nombre; no hace falta registrarse.
3. **Comparte la pantalla en la videollamada:** pulsa **📺 Vista para compartir pantalla** y comparte esa ventana. Se ve el bombo grande, la figura, los avisos y quién gana. Solo muestra lo que pueden ver los jugadores, así que el premio sorpresa sigue siendo sorpresa.
4. **Prepara la ronda:** en **Figura y premio** elige la figura (línea, cartón lleno, letras, árbol…) y el premio.
   - **Etapas:** puedes poner hasta 3 premios en la misma ronda; por ejemplo, primero la columna G y luego cartón lleno.
   - **Premio sorpresa:** el premio no se ve hasta que alguien gana, salvo que lo cambies en los ajustes.
5. **Cartones:** cada jugador pide los suyos (al azar o armados a mano) mientras la sala está en espera. En **Ajustes de la sala** decides cuántos puede tener cada uno.
6. **Empieza la ronda:** pulsa **Empezar ronda** y luego **Sacar bolita**. Tú cantas el número en la llamada; la voz del navegador es opcional.
7. **¡BINGO!:**
   - Cuando alguien pulsa ¡BINGO!, la partida se pausa y ves su cartón.
   - El juego te dice si de verdad está completo y desde qué bola.
   - Pulsa **✅ Válido** o **❌ Falso**. Si es válido, pulsa **🎉 Anunciar ganador**: sale el confeti y el ganador pasa al **Salón de la Fama**.
   - Si el premio era sorpresa, antes del anuncio gira la **ruleta del premio** en los móviles y en la vista TV.
8. **Nueva ronda:** pulsa **Nueva ronda** para volver a la sala de espera con los mismos jugadores.

### Extras

- **Reacciones:** abajo de la pantalla hay una fila de emojis (🎉 👏 🔥 😂 ❤️ 🎄). El que toques sube flotando en las pantallas de todos, también en la TV, con tu nombre.
- **Comodines:** con un comodín se marca una casilla cuyo número todavía no ha salido. Se usa con el botón **★ Usar comodín** de "Mis cartones", tocando después la casilla. Al validar un bingo verás dónde se usó. Se consiguen de dos maneras:
  - **Premio "Bola comodín":** está entre los premios ("Poderes"). Quien gana recibe un comodín para usarlo desde la ronda siguiente.
  - **Bolas comodín del bombo:** en **Ajustes de la sala** elige cuántas por ronda (de ninguna a 3). En algún momento al azar, en vez de un número sale una bola ★ dorada, y cada cartón gana un comodín para esa ronda.
- **Estadísticas de la sesión:** debajo del Salón de la Fama. Muestran quién gana más, los más apurados con los bingos falsos, el bingo más rápido y la bola que más sale. Se borran con **Reiniciar sala**.

**¿Quieres jugar tú también?** Activa **Jugar yo también** en el panel. Tus bingos los valida el juego solo, para que nadie diga que hiciste trampa.

## Consejos

- **Pantalla encendida:** mientras está abierta la sala, la pantalla del móvil no se apaga sola (en navegadores que lo permiten).
- **Letra y contraste:** abajo de la página, en **🔍 Letra más grande y contraste**, cada uno puede poner letra grande o extra grande y alto contraste. Es ideal para los abuelos.
- **Sonidos:** se quitan con el interruptor **Sonidos del juego**.
  - Para usar tus propios audios, copia los archivos en `public/audio/` y pon sus nombres en `public/audio/sounds.json`.
- **Si se va la señal:**
  - Si alguien pierde la conexión o cierra el navegador, al volver a abrir el enlace recupera su sitio y sus cartones.
  - Lo que toque sin conexión no se envía, y se le avisa.
- **Expulsar:** a quien sobre lo puedes sacar desde la lista de jugadores.
- **Salas viejas:** las salas se borran solas tras 24 horas sin actividad.

## Publicarlo en internet (Cloudflare, gratis)

Hace falta una cuenta **gratuita y personal** de Cloudflare (no la del trabajo). El enlace será `https://bingo-familia-llatas-plus.<tu-subdominio>.workers.dev`. La versión de la familia está en https://bingo-familia-llatas-plus.bolosig.workers.dev.

1. **Entrar con la cuenta personal.** Wrangler usa primero la variable `CLOUDFLARE_API_TOKEN` (o la antigua `CF_API_TOKEN`) si existe en la terminal. Ábrela sin ellas:
   ```bash
   unset CLOUDFLARE_API_TOKEN CF_API_TOKEN CLOUDFLARE_ACCOUNT_ID CF_ACCOUNT_ID
   npx wrangler login       # abre el navegador: entra con TU cuenta
   npx wrangler whoami      # comprueba que sale tu cuenta y no otra
   ```
2. **Publicar:** `npm run deploy`. Primero pasan los tests. La primera vez te pide elegir el subdominio `workers.dev`.
   Hasta el paso 3, el panel dice "Faltan las credenciales del anfitrión en el servidor" y nadie puede entrar.
3. **Secretos** (en esa misma terminal; cada uno se aplica al momento, sin volver a publicar):
   ```bash
   npx wrangler secret put ADMIN_USER     # escribe tu usuario
   npx wrangler secret put ADMIN_PASS     # una contraseña LARGA, distinta de la de .dev.vars
   openssl rand -hex 32 | npx wrangler secret put SESSION_SECRET   # secreto al azar, no hace falta verlo
   ```
4. **Probar:** abre el enlace, entra en `/admin` y crea una sala. Desde el ordenador también puedes lanzar unos bots contra la versión publicada:
   ```bash
   BINGO_ADMIN_USER='tu-usuario' BINGO_ADMIN_PASS='tu-contraseña' npm run simulate -- --bots 10 --url https://bingo-familia-llatas-plus.bolosig.workers.dev
   ```

**Cambiar la contraseña:** `npx wrangler secret put ADMIN_PASS`. Las sesiones ya abiertas siguen valiendo hasta que caducan (12 h); para cerrarlas todas, cambia también `SESSION_SECRET` con el comando del paso 3.

**Actualizar el juego:** `npm run deploy`. Mejor entre partidas: quien esté conectado se reconecta solo.

**Capa gratuita:** de sobra para una partida familiar; los límites son diarios y se reinician a las 00:00 UTC (si se superaran, el juego falla hasta esa hora). Lo que antes se acerca al límite es la escritura en almacenamiento: cada acción (marcar un número, sacar una bola) es una escritura. Con 20 jugadores son unas pocas miles por ronda; con 100 jugadores y muchos cartones, conviene no jugar decenas de rondas el mismo día. Consulta las cifras vigentes en la documentación de Cloudflare (Workers y Durable Objects, apartado "Pricing").

## Para quien mantiene el juego

- `npm test`: pruebas de las reglas.
- `npm run simulate`: partida simulada con 20 bots contra el servidor local.
  - Opciones: `-- --bots 100`, `--etapas 2` (línea y luego cartón lleno), `--comodines 3` (bolas comodín) y `--reacciones`.
  - Usa las credenciales de `.dev.vars` o de las variables `BINGO_ADMIN_USER` y `BINGO_ADMIN_PASS`.
- **Documentación:**
  - Cómo trabajar y protocolo: `AGENT.md`.
  - Plan por fases: `PLAN.md`.
  - Diario: `LOG.md`.
