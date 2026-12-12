"""Langkah 7d: jaringan air minum menurut RDTR, dirasterkan ke grid aplikasi (Rencana Adaptasi Tenor, A3).

Sumber: WFS geoportal Kota Pekalongan, lapis palapa:STRUKTURAIRMINUM_LN_5K (rencana struktur ruang jaringan
air minum RDTR 2024-2044, skala 1:5.000). Ini peta RENCANA: ruas di peta bisa belum dibangun, jadi aplikasi
selalu menulis "menurut RDTR". Wilayah lain belum punya data jaringan terbuka (Semarang: tidak ada di 71 layer
geoportal Pemkot; Jakarta: belum dicek), jadi skrip ini hanya untuk Pekalongan.

Langkah:
1. Unduh semua ruas lewat WFS per 1.000 fitur, dalam UTM (keluaran derajat dibulatkan server ke 4 desimal).
2. Rasterkan garis ke grid aplikasi (sel 0,00072 derajat, sekitar 80 m); setiap sel yang disentuh ruas = 1.
3. Perlebar 1 sel ke segala arah (3 x 3), sehingga 1 berarti ada jaringan dalam sekitar 120 m dari titik.

Keluaran di public/data (ditinjau dulu sebelum terbit):
    pekalongan-grid-air.bin   Uint8 per sel grid, baris 0 = paling utara: 1 = ada jaringan dalam sekitar 120 m
    pekalongan-grid.json      ditambah berkas.air dan metadata air (judul, sumber, tanggal ambil)

Jalankan:
    PA_WILAYAH=pekalongan python pipeline/07d_air_minum.py
"""
from __future__ import annotations

import importlib
import json
from datetime import date

import geopandas as gpd
import numpy as np
from rasterio import features
from rasterio.transform import from_origin
from scipy import ndimage

konteks = importlib.import_module("07_konteks")
from umum import WILAYAH  # noqa: E402

SUMBER = {
    "pekalongan": {
        "wfs": "https://geoportal.pekalongankota.go.id/geoserver/palapa/wfs",
        "lapis": "palapa:STRUKTURAIRMINUM_LN_5K",
        "judul": "Jaringan air minum menurut RDTR Kota Pekalongan 2024-2044 (peta rencana)",
        "sumber": [
            {
                "nama": "Rencana Struktur Ruang Jaringan Air Minum RDTR Kota Pekalongan 2024-2044, skala 1:5.000, Geoportal Kota Pekalongan",
                "url": "https://geoportal.pekalongankota.go.id/",
                "catatan": "Layanan WFS palapa:STRUKTURAIRMINUM_LN_5K. Peta rencana: ruas di peta bisa belum dibangun.",
            }
        ],
    }
}
# 1 sel ke segala arah: sel 80 m ditambah tetangga, sekitar 120 m dari titik di dalam sel
PERLEBAR_SEL = 1
LEBAR_M = 120
# garis untuk peta aplikasi: disederhanakan 2 m (skala 1:5.000), koordinat 5 desimal (sekitar 1 m)
SEDERHANA_M = 2
DESIMAL = 5
JENIS_RUAS = {"Jaringan Transmisi Air Minum": "transmisi", "Jaringan Distribusi Pembagi": "distribusi"}


def tulis_garis(ruas: gpd.GeoDataFrame) -> str:
    """Garis jaringan untuk lapis peta (A3 di peta): digabung per jenis, disederhanakan, derajat 5 desimal."""
    from shapely import set_precision
    from shapely.geometry import mapping
    from shapely.ops import linemerge, unary_union

    fitur = []
    for nama, jenis in JENIS_RUAS.items():
        bagian = ruas[ruas["NAMOBJ"] == nama]
        if bagian.empty:
            continue
        gabung = linemerge(unary_union(list(bagian.geometry)))
        g = gpd.GeoSeries([gabung], crs=konteks.EPSG_UTM).simplify(SEDERHANA_M).to_crs(4326)
        g = set_precision(g.values[0], 10**-DESIMAL)
        if g.is_empty:
            continue
        fitur.append({"type": "Feature", "properties": {"jenis": jenis}, "geometry": mapping(g)})
    nama_berkas = f"{WILAYAH}-air-minum.geojson"
    teks = json.dumps({"type": "FeatureCollection", "features": fitur}, separators=(",", ":"))
    # mapping() menulis float panjang dari pembulatan biner: rapikan ke DESIMAL angka
    import re

    teks = re.sub(r"-?\d+\.\d{6,}", lambda m: f"{float(m.group()):.{DESIMAL}f}", teks)
    (konteks.KELUAR / nama_berkas).write_text(teks, encoding="utf-8")
    print(f"garis peta: {nama_berkas} ({len(teks) / 1e6:.2f} MB, {len(fitur)} jenis)")
    return nama_berkas


def main() -> None:
    sumber = SUMBER.get(WILAYAH)
    if not sumber:
        print(f"{WILAYAH}: tidak ada data jaringan air minum terbuka; lewati.")
        return
    berkas_wfs = konteks.unduh_wfs(sumber, f"air_minum_{WILAYAH}")
    if berkas_wfs is None:
        raise SystemExit("Layanan jaringan air minum tidak bisa diakses; grid air tidak dibuat.")
    # unduh_wfs meminta UTM, tetapi GeoJSON dibaca sebagai derajat bila tidak membawa CRS: tetapkan UTM
    ruas = gpd.read_file(berkas_wfs).set_crs(konteks.EPSG_UTM, allow_override=True)
    ruas = ruas[ruas.geometry.notna() & ~ruas.geometry.is_empty]

    f_kepala = konteks.KELUAR / f"{WILAYAH}-grid.json"
    kepala = json.loads(f_kepala.read_text(encoding="utf-8"))
    barat, _, _, utara = kepala["bbox"]
    sel = kepala["selDerajat"]
    bentuk = (kepala["ny"], kepala["nx"])
    tr = from_origin(barat, utara, sel, sel)

    garis = ruas.to_crs(4326).geometry
    kena = features.rasterize(((g, 1) for g in garis), out_shape=bentuk, transform=tr, fill=0, all_touched=True, dtype="uint8")
    air = ndimage.binary_dilation(kena.astype(bool), structure=np.ones((2 * PERLEBAR_SEL + 1,) * 2, bool)).astype("uint8")

    nama_bin = f"{WILAYAH}-grid-air.bin"
    (konteks.KELUAR / nama_bin).write_bytes(air.tobytes())
    kepala["berkas"]["air"] = nama_bin
    kepala["berkas"]["airGaris"] = tulis_garis(ruas)
    kepala["air"] = {
        "judul": sumber["judul"],
        "sumber": sumber["sumber"],
        "dibuat": date.today().isoformat(),
        "lebarM": LEBAR_M,
        "nRuas": int(len(ruas)),
    }
    f_kepala.write_text(json.dumps(kepala, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    # ringkasan cepat untuk ditinjau: piksel yang turun minimal 4 cm/tahun dalam dan di luar jangkauan jaringan
    laju = np.frombuffer((konteks.KELUAR / kepala["berkas"]["laju"]).read_bytes(), dtype="<i2").reshape(bentuk)
    terukur = (laju != kepala["luar"]) & (laju != kepala["nodata"])
    tinggi = terukur & (laju * kepala["skalaLaju"] >= 4)
    km_sel = (kepala["ukuranSelM"] / 1000) ** 2
    dalam = int((tinggi & (air == 1)).sum())
    n = int(tinggi.sum())
    print(f"{len(ruas)} ruas, {int(kena.sum())} sel dilewati, {int(air.sum())} sel dalam sekitar {LEBAR_M} m")
    print(f"piksel >= 4 cm/th: {n}, dalam jangkauan {dalam} ({100 * dalam / max(1, n):.0f}%), tanpa jaringan {n - dalam} = {(n - dalam) * km_sel:.1f} km2")
    print(f"ditulis: {nama_bin} ({air.nbytes} byte) dan berkas.air di {f_kepala.name}")


if __name__ == "__main__":
    main()
