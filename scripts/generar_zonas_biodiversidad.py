#!/usr/bin/env python3
"""Genera supabase/seed/zonas_biodiversidad.sql a partir de la API publica de GBIF.

Uso (desde cualquier carpeta):  python3 -I scripts/generar_zonas_biodiversidad.py [cache.json]

Descarga los registros de presencia con coordenadas de especies en categoria
UICN CR, EN, VU o NT dentro del bbox del proyecto, los agrega en celdas de
0,01 grados y escribe un INSERT ... ON CONFLICT DO UPDATE por celda.
La celda se identifica por su esquina suroeste en centesimas de grado:
"<lon*100>_<lat*100>" (ej. "-7485_1100" = lon -74.85, lat 11.00).
El archivo de salida pesa menos de 60 KB; si no cabe, se conservan en cada
celda las especies con mas registros.
Solo usa la biblioteca estandar. No envia ningun dato del proyecto a GBIF.
"""
import json
import sys
from concurrent.futures import ThreadPoolExecutor
import time
import urllib.error
import urllib.parse
import urllib.request
from collections import defaultdict
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
SALIDA = RAIZ / "supabase" / "seed" / "zonas_biodiversidad.sql"
MAX_BYTES = 60_000

API = "https://api.gbif.org/v1"
LON = (-75.35, -74.65)
LAT = (10.60, 11.12)
CATEGORIAS = ("CR", "EN", "VU", "NT")
LIMITE = 300
PASO = 0.01

GRUPOS = {
    "Aves": "aves",
    "Mammalia": "mamíferos",
    "Reptilia": "reptiles",
    "Amphibia": "anfibios",
    "Actinopterygii": "peces",
    "Teleostei": "peces",
    "Gastropoda": "moluscos",
    "Bivalvia": "moluscos",
    "Malacostraca": "crustáceos",
    "Anthozoa": "corales",
    "Hydrozoa": "corales",
    "Elasmobranchii": "peces",
    "Chondrichthyes": "peces",
    "Insecta": "insectos",
    "Magnoliopsida": "plantas",
    "Liliopsida": "plantas",
    "Pinopsida": "plantas",
    "Polypodiopsida": "plantas",
}


def pedir(url: str, intentos: int = 4):
    for i in range(intentos):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "manglar-alerta-seed/1.0", "Accept": "application/json"})
            with urllib.request.urlopen(req, timeout=30) as r:
                return json.load(r)
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as e:
            if i == intentos - 1:
                raise
            print(f"  reintento ({e})", file=sys.stderr)
            time.sleep(2 * (i + 1))


def descargar_franja(lat0: float, lat1: float) -> list:
    registros = []
    offset = 0
    while True:
        params = [("iucnRedListCategory", c) for c in CATEGORIAS] + [
            ("hasCoordinate", "true"),
            ("occurrenceStatus", "PRESENT"),
            ("decimalLongitude", f"{LON[0]},{LON[1]}"),
            ("decimalLatitude", f"{lat0:.4f},{lat1:.4f}"),
            ("limit", LIMITE),
            ("offset", offset),
        ]
        datos = pedir(f"{API}/occurrence/search?{urllib.parse.urlencode(params)}")
        for r in datos.get("results", []):
            if r.get("speciesKey") and r.get("decimalLongitude") is not None and r.get("decimalLatitude") is not None:
                registros.append({k: r.get(k) for k in (
                    "key", "speciesKey", "species", "scientificName", "iucnRedListCategory",
                    "decimalLatitude", "decimalLongitude", "vernacularName", "class", "kingdom")})
        offset += LIMITE
        if datos.get("endOfRecords") or not datos.get("results") or offset >= 100_000:
            break
    print(f"  franja {lat0:.3f}-{lat1:.3f}: {len(registros)} registros", file=sys.stderr)
    return registros


def descargar():
    """Descarga en franjas de latitud paralelas (los desplazamientos profundos de GBIF son lentos)."""
    n = 8
    ancho = (LAT[1] - LAT[0]) / n
    franjas = [(LAT[0] + i * ancho, LAT[0] + (i + 1) * ancho) for i in range(n)]
    with ThreadPoolExecutor(max_workers=4) as pool:
        listas = list(pool.map(lambda f: descargar_franja(*f), franjas))
    unicos = {}
    for lista in listas:
        for r in lista:
            unicos[r["key"]] = r  # los bordes de franja pueden repetir un registro
    return list(unicos.values())


def nombre_comun(clave: int, cache: dict) -> str | None:
    if clave in cache:
        return cache[clave]
    try:
        datos = pedir(f"{API}/species/{clave}/vernacularNames?limit=100")
    except Exception:
        cache[clave] = None
        return None
    candidatos = [v.get("vernacularName") for v in datos.get("results", []) if v.get("language") == "spa" and v.get("vernacularName")]
    nombre = candidatos[0].strip() if candidatos else None
    if nombre:
        nombre = nombre[:1].upper() + nombre[1:]
    cache[clave] = nombre
    return nombre


def lit(t: str) -> str:
    return "'" + t.replace("'", "''") + "'"


def centesimas(valor: float) -> int:
    # floor robusto ante errores de coma flotante
    return int(((valor * 100) // 1))


def construir(celdas: dict, nombres: dict, tope: int, minimo_registros: int = 0) -> str:
    cab = (
        "-- Zonas de biodiversidad: especies amenazadas (UICN CR, EN, VU, NT) registradas en GBIF.\n"
        "-- Generado por scripts/generar_zonas_biodiversidad.py. Celdas de 0,01 grados; celda = '<lon*100>_<lat*100>' (esquina SO).\n"
        "-- Fuente: GBIF.org. n_amenazadas cuenta todas las especies de la celda; la lista trae las mas amenazadas y de mas registros.\n"
        "insert into public.zonas_biodiversidad (celda, geom, especies, n_amenazadas)\n"
        "select v.c, extensions.st_makeenvelope(split_part(v.c,'_',1)::numeric/100, split_part(v.c,'_',2)::numeric/100,"
        "(split_part(v.c,'_',1)::numeric+1)/100, (split_part(v.c,'_',2)::numeric+1)/100, 4326), v.e::jsonb, v.n\n"
        "from (values\n"
    )
    filas = []
    for (cx, cy), especies in sorted(celdas.items()):
        total = sum(e["n"] for e in especies.values())
        if total < minimo_registros:
            continue
        # primero las mas amenazadas (CR, EN, VU, NT) y, dentro de cada categoria, las de mas registros
        ordenadas = sorted(especies.values(), key=lambda e: (CATEGORIAS.index(e["iucn"]), -e["n"], e["especie"]))[:tope]
        lista = [
            {"especie": e["especie"], "nombre": nombres.get(e["key"]) or e["vernacular"] or e["especie"], "iucn": e["iucn"], "grupo": e["grupo"]}
            for e in ordenadas
        ]
        js = json.dumps(lista, ensure_ascii=False, separators=(",", ":"))
        filas.append(f"({lit(f'{cx}_{cy}')},{lit(js)},{len(especies)})")
    pie = (
        "\n) as v(c, e, n)\n"
        "on conflict (celda) do update set geom = excluded.geom, especies = excluded.especies, n_amenazadas = excluded.n_amenazadas;\n"
    )
    return cab + ",\n".join(filas) + pie


def main() -> None:
    # Argumento opcional: archivo de cache (JSON) para no volver a descargar al reintentar.
    cache_registros = Path(sys.argv[1]) if len(sys.argv) > 1 else None
    if cache_registros and cache_registros.exists():
        registros = json.loads(cache_registros.read_text(encoding="utf-8"))
    else:
        print("Descargando de GBIF...", file=sys.stderr)
        registros = descargar()
        if cache_registros:
            cache_registros.write_text(json.dumps(registros), encoding="utf-8")
    print(f"{len(registros)} registros", file=sys.stderr)

    celdas: dict = defaultdict(dict)
    for r in registros:
        cx, cy = centesimas(r["decimalLongitude"]), centesimas(r["decimalLatitude"])
        if not (LON[0] <= cx / 100 < LON[1] and LAT[0] <= cy / 100 < LAT[1]):
            continue
        iucn = r.get("iucnRedListCategory")
        if iucn not in CATEGORIAS:
            continue
        clave = r["speciesKey"]
        e = celdas[(cx, cy)].setdefault(
            clave,
            {
                "key": clave,
                "especie": r.get("species") or r.get("scientificName"),
                "iucn": iucn,
                "grupo": "plantas" if r.get("kingdom") == "Plantae" else GRUPOS.get(r.get("class"), "otros"),
                "vernacular": r.get("vernacularName"),
                "n": 0,
            },
        )
        e["n"] += 1

    claves = {e["key"] for c in celdas.values() for e in c.values()}
    print(f"{len(celdas)} celdas, {len(claves)} especies; buscando nombres comunes...", file=sys.stderr)
    cache: dict = {}
    with ThreadPoolExecutor(max_workers=6) as pool:
        list(pool.map(lambda k: nombre_comun(k, cache), sorted(claves)))

    # n_amenazadas siempre cuenta todas las especies. Si no cabe: primero se recorta la
    # lista por celda y, como ultimo recurso, se omiten las celdas con menos registros.
    texto = None
    tope = minimo = 0
    for minimo in (0, 2, 3, 5, 8, 12, 20, 40):
        for tope in range(12, 0, -1):
            t = construir(celdas, cache, tope, minimo)
            if len(t.encode("utf-8")) <= MAX_BYTES:
                texto = t
                break
        if texto:
            break
    if texto is None:
        sys.exit("No cabe en 60 KB.")

    SALIDA.parent.mkdir(parents=True, exist_ok=True)
    SALIDA.write_text(texto, encoding="utf-8")
    print(f"Escrito {SALIDA} ({len(texto.encode('utf-8'))} bytes, {len(celdas)} celdas, tope por celda: {tope}, minimo de registros: {minimo})", file=sys.stderr)


if __name__ == "__main__":
    main()
