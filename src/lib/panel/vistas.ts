export type Vista = 'panel' | 'reportes' | 'alertas' | 'validacion' | 'datos' | 'capas' | 'grupos'

export const TITULO_VISTA: Record<Vista, { titulo: string; subtitulo: string }> = {
  panel: { titulo: 'Panel en vivo', subtitulo: 'Reportes ciudadanos en tiempo real' },
  reportes: { titulo: 'Reportes ciudadanos', subtitulo: 'Todos los reportes recibidos, con filtros y búsqueda' },
  alertas: { titulo: 'Alertas prioritarias', subtitulo: 'Reportes de prioridad alta, del mayor al menor puntaje de criticidad' },
  validacion: { titulo: 'Validación en campo', subtitulo: 'Cola de reportes por revisar y verificar' },
  datos: { titulo: 'Datos abiertos', subtitulo: 'Histórico territorial y descarga' },
  capas: { titulo: 'Capas INVEMAR', subtitulo: 'Cobertura de manglar usada como referencia' },
  grupos: { titulo: 'Colegios y grupos', subtitulo: 'Participación por código de grupo' },
}

/** Etapa (1, 2 o 3) a la que pertenece cada vista; null si no pertenece a ninguna. */
export const ETAPA_DE_VISTA: Record<Vista, 1 | 2 | 3 | null> = {
  panel: 1,
  reportes: 1,
  alertas: 1,
  validacion: 2,
  datos: 3,
  capas: null,
  grupos: null,
}
