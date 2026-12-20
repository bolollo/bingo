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
    forbidden: 'No tienes permiso para hacer eso.',
    host_not_playing: 'Activa "Jugar yo también" para usar tus cartones.',
    auth_failed: 'Tu sesión de anfitrión no es válida. Vuelve a entrar.',
    auth_expired: 'Tu sesión de anfitrión caducó. Vuelve a entrar.',
    kicked: 'El anfitrión te sacó de la sala.',
    player_not_found: 'Ese jugador ya no está en la sala.',
    generic: 'Algo salió mal. Inténtalo de nuevo.',
  },

  admin: {
    subtitle: 'Panel del anfitrión',
    loginTitle: 'Entrar como anfitrión',
    userLabel: 'Usuario',
    passLabel: 'Contraseña',
    login: 'Entrar',
    loggingIn: 'Comprobando…',
    badCredentials: 'Usuario o contraseña incorrectos.',
    notConfigured: 'Faltan las credenciales del anfitrión en el servidor (.dev.vars o wrangler secret).',
    loginFailed: 'No se pudo conectar con el servidor.',

    roomsTitle: 'Tus salas',
    create: 'Crear sala nueva',
    creating: 'Creando…',
    createFailed: 'No se pudo crear la sala.',
    openTitle: 'Volver a una sala',
    openLabel: 'Código de sala',
    open: 'Abrir',
    logout: 'Cerrar sesión',

    roomTitle: (/** @type {string} */ code) => `Sala ${code}`,
    linkLabel: 'Enlace para los jugadores',
    copy: 'Copiar enlace',
    copied: '¡Copiado!',
    changeRoom: 'Cambiar de sala',

    hostPlayTitle: 'Jugar yo también',
    hostPlayHint: 'Juegas con tus propios cartones. Tus bingos los valida el servidor, no tú.',
    hostNameLabel: 'Tu nombre en la sala',
    hostDefaultName: 'Anfitrión',
    hostPlaying: (/** @type {string} */ name) => `Juegas como 👑 ${name}`,

    playersTitle: 'Jugadores',
    noPlayers: 'Todavía no ha entrado nadie. ¡Comparte el enlace!',
    kick: 'Sacar',
    kickLabel: (/** @type {string} */ name) => `Sacar a ${name} de la sala`,
    kickConfirm: (/** @type {string} */ name) => `¿Sacar a ${name} de la sala? Podrá volver a entrar con el enlace.`,
  },
});
