# Manglar Alerta

Aplicación web para ManglarHack Atlántico 2026. Una persona reporta desde el celular lo que ve en el manglar. El revisor recibe el reporte en un mapa, consulta la evidencia y registra su decisión. Quien reportó consulta el resultado con su código.

## Documentación

- [Guía de uso y funcionamiento](docs/Guia-de-uso.md)
- [Servidor MCP del panel para ChatGPT y Claude](supabase/functions/mcp-panel/README.md)
- [Pitch de siete minutos para ManglarHack](docs/Pitch-ManglarHack.md)

## Cómo correr

```bash
npm install
cp .env.example .env.local   # completa VITE_SUPABASE_URL y VITE_SUPABASE_PUBLISHABLE_KEY
npm run dev
```

Otros comandos: `npm run build`, `npm run lint`, `npm run preview`.

Rutas: `/reportar`, `/panel`, `/seguimiento/:codigo` y `/demo/comparador`.

## Modelos 3D

El selector de especies (caza y tala) muestra modelos 3D. Los de la lisa, el cangrejo azul, la iguana verde, el mapache cangrejero y el mangle rojo se generaron con Tripo AI y están en `public/modelos/` (entre 300 y 700 KB cada uno). Los originales de Tripo pesan cerca de 150 MB cada uno y no se incluyen en el repositorio: se optimizaron antes de añadirlos (simplificación de malla a entre 15.000 y 30.000 triángulos, textura base de 512 px en JPEG y cuantización). Los demás modelos se generan en código (`src/lib/especies/modelos3d.ts`) y sirven de respaldo si un GLB no carga. Three.js y los GLB solo se descargan cuando aparece el selector.

## Fuentes de datos

- Manglar: INVEMAR – MinAmbiente, Capa Nacional de Manglares (mosaico Sentinel 2020, escala 1:25.000), filtrada al Atlántico. Archivo en `public/data/`.
- Imágenes satelitales históricas: Esri World Imagery Wayback.
- Mapas base: © OpenStreetMap, Esri, EOX/Copernicus, OpenTopoMap y CARTO, con la atribución de cada proveedor.

## Código previo declarado

- `src/lib/basemaps.ts`: origen geovisor-luruaco (commit d9be3eb), autor Ángel Zambrano Jaraba. Código previo declarado en la ficha técnica.
