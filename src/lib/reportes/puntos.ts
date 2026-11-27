/** Puntos de acceso con QR: `?punto=<slug>` en la URL de /reportar. */
const PUNTOS: Record<string, string> = {
  mallorquin: 'Ecoparque Ciénaga de Mallorquín',
  'bocas-de-ceniza': 'Bocas de Ceniza',
  'puerto-colombia': 'Puerto Colombia',
  balboa: 'Ciénaga de Balboa',
  'puerto-velero': 'Puerto Velero',
  'juan-de-acosta': 'Juan de Acosta',
  totumo: 'Ciénaga del Totumo',
}

/** Nombre del punto, o null si el slug no existe. */
export function nombrePunto(slug: string | null): string | null {
  if (slug === null || !Object.hasOwn(PUNTOS, slug)) return null
  return PUNTOS[slug]
}
