export const fps = 24;
export const duracion = 48;

export const escenas = [
  { desde: 0, hasta: 4, tipo: 'inicio', texto: '¿Viste algo que amenaza el manglar?' },
  { desde: 4, hasta: 8.5, tipo: 'qr', texto: 'Escanea el QR y abre Manglar Alerta.', voz: 'Escanea el código cu erre y abre Manglar Alerta.' },
  { desde: 8.5, hasta: 12.4, tipo: 'reporte', texto: 'Escoge qué viste. No necesitas una cuenta.' },
  { desde: 12.4, hasta: 17.15, tipo: 'foto', texto: 'Agrega una foto. El celular registra la ubicación.' },
  { desde: 17.15, hasta: 23, tipo: 'pendiente', texto: 'Si pierdes la conexión, el reporte queda guardado.' },
  { desde: 23, hasta: 27.5, tipo: 'seguimiento', texto: 'Al enviarse, recibes un código para seguirlo.' },
  { desde: 27.5, hasta: 32.25, tipo: 'mapa', texto: 'La CRA recibe el reporte en su mapa.', voz: 'La ce erre a recibe el reporte en su mapa.' },
  { desde: 32.25, hasta: 37.6, tipo: 'evidencia', texto: 'El equipo revisa la evidencia y la urgencia del caso.' },
  { desde: 37.6, hasta: 42.6, tipo: 'decision', texto: 'Un revisor registra su decisión y puede responderte.' },
  { desde: 42.6, hasta: duracion, tipo: 'cierre', texto: 'Manglar Alerta. Reporta lo que ves.' },
];
