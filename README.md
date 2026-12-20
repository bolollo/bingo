# Bingo Familia Llatas Plus 🎄

Bingo navideño para jugar en familia por videollamada.
- **El anfitrión** saca las bolas, elige la figura y el premio, y valida los bingos.
- **Los demás** juegan desde el móvil con un enlace.
- **Sin cuentas, sin anuncios y gratis.**

## Antes de la partida (una vez)

Hace falta [Node.js](https://nodejs.org) 20 o superior (22 para la partida simulada).

```bash
npm install
cp .dev.vars.example .dev.vars    # y edítalo: usuario, contraseña y un secreto largo
npm run dev                       # abre http://localhost:8787
```

En `.dev.vars` pon una **contraseña larga**: es lo único que protege el panel del anfitrión.
Ese archivo no se sube a git.

Para jugar con la familia de verdad, el juego debe estar publicado en internet (Cloudflare, gratis); ver `PLAN.md`, Fase 9.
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
8. **Nueva ronda:** pulsa **Nueva ronda** para volver a la sala de espera con los mismos jugadores.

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

## Para quien mantiene el juego

- `npm test`: pruebas de las reglas.
- `npm run simulate`: partida simulada con 20 bots contra el servidor local.
  - Opciones: `-- --bots 100`, `--etapas 2` (línea y luego cartón lleno).
  - Usa las credenciales de `.dev.vars` o de las variables `BINGO_ADMIN_USER` y `BINGO_ADMIN_PASS`.
- **Documentación:**
  - Cómo trabajar y protocolo: `AGENT.md`.
  - Plan por fases: `PLAN.md`.
  - Diario: `LOG.md`.
