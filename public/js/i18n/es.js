// @ts-check
// TODOS los textos visibles al usuario viven aquí.
export const es = Object.freeze({
  appName: 'Bingo Familia Llatas Plus',
  tagline: '¡Llegó la parranda de números! Bingo navideño para toda la familia.',
  footer: 'Hecho con cariño para la familia 🎄',

  join: {
    title: 'Entra a la parranda',
    roomLabel: 'Código de sala',
    roomHint: '4 letras, te lo da el anfitrión',
    nameLabel: 'Tu nombre',
    nameHint: 'Así te verán los demás',
    submit: 'Entrar',
    connecting: 'Entrando…',
    badRoomCode: 'El código son 4 letras, por ejemplo BKTR.',
  },

  lobby: {
    roomTitle: (/** @type {string} */ code) => `Sala ${code}`,
    hello: (/** @type {string} */ name) => `¡Hola, ${name}!`,
    waiting: 'Esperando a que el anfitrión arranque la partida…',
    playersTitle: 'Jugadores',
    playersCount: (/** @type {number} */ on, /** @type {number} */ total) =>
      total === 1 ? `${on} de 1 conectado` : `${on} de ${total} conectados`,
    you: '(tú)',
    host: 'Anfitrión',
    connected: 'Conectado',
    disconnected: 'Desconectado',
    leave: 'Salir de la sala',
    leaveConfirm: '¿Seguro que quieres salir? Tu nombre quedará libre.',
  },

  conn: {
    connecting: 'Conectando…',
    reconnecting: 'Se fue la señal. Reconectando…',
    replaced: 'Abriste el juego en otra pestaña o dispositivo.',
    useHere: 'Jugar aquí',
  },

  /** Mensaje para cada código de error del servidor (ver shared/protocol.js). */
  errors: {
    bad_message: 'El servidor no entendió el mensaje.',
    message_too_large: 'Mensaje demasiado grande.',
    unknown_type: 'Acción desconocida.',
    room_not_found: 'Esa sala no existe. Revisa el código con el anfitrión.',
    room_full: 'La sala está llena.',
    name_empty: 'Escribe tu nombre.',
    name_too_long: 'El nombre es muy largo (máximo 24 caracteres).',
    name_invalid: 'El nombre tiene caracteres no permitidos.',
    name_taken: 'Ese nombre ya está en uso en la sala. Prueba con otro (por ejemplo, añade tu inicial).',
    unknown_player: 'Tu sesión anterior ya no existe. Vuelve a entrar con tu nombre.',
    not_joined: 'Todavía no has entrado a la sala.',
    already_joined: 'Ya estás dentro de la sala.',
    session_replaced: 'Abriste el juego en otra pestaña o dispositivo.',
    generic: 'Algo salió mal. Inténtalo de nuevo.',
  },

  devAdmin: {
    title: 'Panel del anfitrión (provisional)',
    note: 'Página temporal de la Fase 1 para crear salas de prueba. En la Fase 2 llegará el panel con usuario y contraseña.',
    create: 'Crear sala de prueba',
    creating: 'Creando…',
    created: 'Sala creada',
    linkLabel: 'Enlace para los jugadores',
    copy: 'Copiar enlace',
    copied: '¡Copiado!',
    open: 'Abrir como jugador',
    disabled: 'La creación de salas de prueba está desactivada. Copia .dev.vars.example a .dev.vars (con DEV_ROOMS=1) y reinicia npm run dev.',
    failed: 'No se pudo crear la sala.',
  },
});
