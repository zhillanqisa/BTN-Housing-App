// Mode "Bangunan rawan" di tampilan 3D: bangunan peta dasar di sekitar titik digambar setinggi perkiraan turun
// tanah selama tenor di tempatnya berdiri. Makin tinggi = makin banyak turun. Laju diambil dari piksel grid yang
// dihaluskan (sama seperti simulasi turun tanah), jadi bangunan di satu piksel tidak membentuk anak tangga kasar.
// Tinggi hanya skala gambar (BANGUNAN_RAWAN di config): bukan tinggi bangunan dan bukan ukuran per bangunan.
import { BANGUNAN_RAWAN } from './config'
import type { Grid } from './grid'
import { jarakM, lajuDanCakupan } from './tema3d'
import type { BBox, Position, Tenor } from './types'

const M_PER_DERAJAT = 111_320

export interface BangunanRawan {
  /** cincin poligon: luar lalu lubang */
  cincin: Position[][]
  pusat: Position
  /** laju dihaluskan (cm/tahun, positif = turun); 0 bila data tidak memadai */
  laju: number
  /** perkiraan turun selama tenor (cm) */
  turunCm: number
  /** tinggi gambar (m) */
  tinggiM: number
  memadai: boolean
}

export interface KoleksiRawan {
  type: 'FeatureCollection'
  features: {
    type: 'Feature'
    properties: { laju: number; turun: number; tinggi: number; memadai: boolean }
    geometry: { type: 'Polygon'; coordinates: Position[][] }
  }[]
}

/** Luas (m²) dan titik berat cincin luar, dihitung di bidang datar lokal (cukup untuk bangunan). */
export function ukurCincin(cincin: Position[]): { luasM2: number; pusat: Position } {
  const n = cincin.length
  if (n === 0) return { luasM2: 0, pusat: [0, 0] }
  const [lng0, lat0] = cincin[0]!
  const kx = M_PER_DERAJAT * Math.cos((lat0 * Math.PI) / 180)
  let a2 = 0
  let cx = 0
  let cy = 0
  for (let i = 0; i < n; i++) {
    const p = cincin[i]!
    const q = cincin[(i + 1) % n]!
    const x0 = (p[0] - lng0) * kx
    const y0 = (p[1] - lat0) * M_PER_DERAJAT
    const x1 = (q[0] - lng0) * kx
    const y1 = (q[1] - lat0) * M_PER_DERAJAT
    const k = x0 * y1 - x1 * y0
    a2 += k
    cx += (x0 + x1) * k
    cy += (y0 + y1) * k
  }
  if (Math.abs(a2) < 1e-9) {
    // cincin pipih: rata-rata titik
    let sx = 0
    let sy = 0
    for (const p of cincin) {
      sx += p[0]
      sy += p[1]
    }
    return { luasM2: 0, pusat: [sx / n, sy / n] }
  }
  return { luasM2: Math.abs(a2) / 2, pusat: [lng0 + cx / (3 * a2) / kx, lat0 + cy / (3 * a2) / M_PER_DERAJAT] }
}

/** Batas ubin web mercator z/x/y: [barat, selatan, timur, utara]. */
export function batasUbin(z: number, x: number, y: number): BBox {
  const n = 2 ** z
  const lat = (yy: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * yy) / n))) * 180) / Math.PI
  return [(x / n) * 360 - 180, lat(y + 1), ((x + 1) / n) * 360 - 180, lat(y)]
}

/** Apakah ubin z/x/y memotong kotak pembatas lingkaran radiusM di sekitar pusat (untuk melewati ubin jauh
 *  sebelum geometrinya dibaca). */
export function ubinDekat(z: number, x: number, y: number, pusat: Position, radiusM: number): boolean {
  const [b, s, t, u] = batasUbin(z, x, y)
  const dLng = radiusM / (M_PER_DERAJAT * Math.cos((pusat[1] * Math.PI) / 180))
  const dLat = radiusM / M_PER_DERAJAT
  return t >= pusat[0] - dLng && b <= pusat[0] + dLng && u >= pusat[1] - dLat && s <= pusat[1] + dLat
}

/** Tinggi gambar (m) untuk perkiraan turun (cm). */
export const tinggiRawanM = (turunCm: number): number => BANGUNAN_RAWAN.dasarM + Math.max(0, turunCm) * BANGUNAN_RAWAN.mPerCm

/** Susun bangunan rawan dari poligon bangunan peta dasar di sekitar pusat. Poligon kembar (bangunan yang sama
 *  dari dua ubin) dibuang; bila lebih dari maks, yang terdekat ke pusat dipertahankan. */
export function susunBangunanRawan(
  grid: Grid,
  poligon: Position[][][],
  pusat: Position,
  tenor: Tenor,
  radiusM: number = BANGUNAN_RAWAN.radiusM,
): BangunanRawan[] {
  const kunci = new Set<string>()
  const hasil: (BangunanRawan & { jarak: number })[] = []
  for (const cincin of poligon) {
    const luar = cincin[0]
    if (!luar || luar.length < 4) continue
    const { luasM2, pusat: c } = ukurCincin(luar)
    if (luasM2 < BANGUNAN_RAWAN.minLuasM2) continue
    const jarak = jarakM(pusat, c)
    if (jarak > radiusM) continue
    const k = `${Math.round(c[0] * 1e5)},${Math.round(c[1] * 1e5)},${Math.round(luasM2)}`
    if (kunci.has(k)) continue
    kunci.add(k)
    const { laju, cakupan } = lajuDanCakupan(grid, c)
    const memadai = cakupan >= BANGUNAN_RAWAN.cakupanMin
    const turunCm = memadai ? Math.max(0, laju) * tenor : 0
    hasil.push({
      cincin,
      pusat: c,
      laju: memadai ? laju : 0,
      turunCm,
      tinggiM: memadai ? tinggiRawanM(turunCm) : BANGUNAN_RAWAN.tinggiTanpaDataM,
      memadai,
      jarak,
    })
  }
  if (hasil.length > BANGUNAN_RAWAN.maks) hasil.sort((a, b) => a.jarak - b.jarak).length = BANGUNAN_RAWAN.maks
  return hasil.map(({ jarak: _jarak, ...b }) => b)
}

/** GeoJSON untuk lapis fill-extrusion. Properti laju dan memadai sama dengan lapis kawasan, jadi ekspresi warna
 *  peta (mode Laju atau Kategori) bisa dipakai ulang. */
export function geojsonRawan(daftar: BangunanRawan[]): KoleksiRawan {
  return {
    type: 'FeatureCollection',
    features: daftar.map((b) => ({
      type: 'Feature',
      properties: { laju: Math.round(b.laju * 100) / 100, turun: Math.round(b.turunCm), tinggi: Math.round(b.tinggiM * 10) / 10, memadai: b.memadai },
      geometry: { type: 'Polygon', coordinates: b.cincin },
    })),
  }
}
