#!/usr/bin/env python3
"""Genera supabase/seed/capa_manglar_NN.sql a partir del GeoJSON de INVEMAR.

Uso (desde cualquier carpeta):  python3 -I scripts/generar_seed_manglar.py
Cada archivo de salida pesa como maximo 500 KB. El primero borra las filas
previas de la misma fuente para poder re-ejecutarse sin duplicar.
"""
import json
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
ENTRADA = RAIZ / "public" / "data" / "manglares_atlantico_invemar_2020.geojson"
SALIDA = RAIZ / "supabase" / "seed"
FUENTE = "INVEMAR – Capa Nacional de Manglares"
MAX_BYTES = 480_000  # margen bajo 500 KB


def lit(texto: str) -> str:
    return "'" + texto.replace("'", "''") + "'"


def sentencia(feat: dict) -> str:
    props = feat.get("properties") or {}
    geom = json.dumps(feat["geometry"], separators=(",", ":"), ensure_ascii=False)
    area = props.get("AREA_HA")
    fecha = props.get("FECHA_IMAG")
    return (
        "insert into public.capa_manglar (fuente, fecha_imagen, area_ha, geom) values ("
        f"{lit(FUENTE)}, "
        f"{lit(str(fecha)) if fecha is not None else 'null'}, "
        f"{repr(float(area)) if area is not None else 'null'}, "
        "extensions.st_multi(extensions.st_setsrid(extensions.st_geomfromgeojson("
        f"{lit(geom)}), 4326)));\n"
    )


def main() -> None:
    datos = json.loads(ENTRADA.read_text(encoding="utf-8"))
    feats = [f for f in datos["features"] if f.get("geometry")]
    SALIDA.mkdir(parents=True, exist_ok=True)
    for viejo in SALIDA.glob("capa_manglar_*.sql"):
        viejo.unlink()

    lotes, actual, tam = [], [], 0
    for f in feats:
        s = sentencia(f)
        n = len(s.encode("utf-8"))
        if actual and tam + n > MAX_BYTES:
            lotes.append(actual)
            actual, tam = [], 0
        actual.append(s)
        tam += n
    if actual:
        lotes.append(actual)

    for i, lote in enumerate(lotes, start=1):
        cab = f"-- Semilla capa_manglar {i}/{len(lotes)} ({len(lote)} poligonos). Fuente: {FUENTE}.\nbegin;\n"
        if i == 1:
            cab += f"delete from public.capa_manglar where fuente = {lit(FUENTE)};\n"
        ruta = SALIDA / f"capa_manglar_{i:02d}.sql"
        ruta.write_text(cab + "".join(lote) + "commit;\n", encoding="utf-8")
        print(f"{ruta.name}: {ruta.stat().st_size} bytes")
    print(f"Total: {len(feats)} poligonos en {len(lotes)} archivos")


if __name__ == "__main__":
    main()
