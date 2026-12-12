// Jaringan air minum menurut RDTR (A3 Rencana Adaptasi) dalam bentuk ruang: garis untuk lapis peta,
// potongan di sekitar titik untuk peta mini (aplikasi dan PDF), dan sel yang turun cepat tanpa jaringan.
// Garis ditulis pipeline/07d_air_minum.py (berkas.airGaris di kepala grid). Peta RENCANA: ruas bisa belum dibangun.
import type { Grid, RGBA } from './grid'
import type { Position } from './types'
import { keMeterLokal } from './ukur'

export type JenisRuas = 'transmisi' | 'distribusi'
export const LABEL_RUAS: Record<JenisRuas, string> = { transmisi: 'Pipa transmisi (utama)', distribusi: 'Pipa distribusi (pembagi)' }

export interface RuasAir {
  jenis: JenisRuas
  /** garis-garis [lon, lat] */
  garis: Position[][]
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const titikSah = (p: unknown): p is Position => Array.isArray(p) && p.length >= 2 && Number.isFinite(p[0]) && Number.isFinite(p[1])
const garisSah = (g: unknown): g is Position[] => Array.isArray(g) && g.length >= 2 && g.every(titikSah)

/** FeatureCollection garis -> daftar ruas per jenis. null bila bentuknya tidak dikenali. */
export function bacaGarisAir(raw: unknown): RuasAir[] | null {
  if (!isObj(raw) || raw.type !== 'FeatureCollection' || !Array.isArray(raw.features)) return null
  const per = new Map<JenisRuas, Position[][]>()
  for (const f of raw.features) {
    if (!isObj(f) || !isObj(f.geometry) || !isObj(f.properties)) continue
    const jenis: JenisRuas = f.properties.jenis === 'transmisi' ? 'transmisi' : 'distribusi'
    const { type, coordinates } = f.geometry
    const garis = type === 'LineString' ? [coordinates] : type === 'MultiLineString' && Array.isArray(coordinates) ? coordinates : []
    const sah = (garis as unknown[]).filter(garisSah).map((g) => g.map((p) => [p[0], p[1]] as Position))
    if (sah.length) per.set(jenis, [...(per.get(jenis) ?? []), ...sah])
  }
  // pipa utama digambar terakhir supaya di atas pipa pembagi
  const urut: JenisRuas[] = ['distribusi', 'transmisi']
  const out = urut.filter((j) => per.has(j)).map((jenis) => ({ jenis, garis: per.get(jenis)! }))
  return out.length ? out : null
}

/** Muat garis jaringan (sekitar 0,7 MB, hanya saat lapis atau peta mini diminta). */
export async function ambilGarisAir(url: string): Promise<RuasAir[] | null> {
  try {
    const r = await fetch(url)
    if (!r.ok) return null
    return bacaGarisAir(await r.json())
  } catch (e) {
    console.warn('Garis jaringan air tidak termuat.', e)
    return null
  }
}

/** Kembali ke GeoJSON untuk sumber peta (satu fitur per jenis). */
export function geojsonAir(ruas: RuasAir[] | null) {
  return {
    type: 'FeatureCollection' as const,
    features: (ruas ?? []).map((r) => ({ type: 'Feature' as const, properties: { jenis: r.jenis }, geometry: { type: 'MultiLineString' as const, coordinates: r.garis } })),
  }
}

export interface RuasLokal {
  jenis: JenisRuas
  /** meter [timur, utara] dari titik, sudah dipotong ke kotak [-radius, radius] */
  titik: [number, number][]
}

/** Potong satu ruas ke kotak [-r, r] (Liang-Barsky). null bila ruas di luar kotak. */
function potongRuas(a: [number, number], b: [number, number], r: number): [[number, number], [number, number]] | null {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  let t0 = 0
  let t1 = 1
  const uji: [number, number][] = [
    [-dx, a[0] + r],
    [dx, r - a[0]],
    [-dy, a[1] + r],
    [dy, r - a[1]],
  ]
  for (const [p, q] of uji) {
    if (p === 0) {
      if (q < 0) return null
      continue
    }
    const t = q / p
    if (p < 0) {
      if (t > t1) return null
      if (t > t0) t0 = t
    } else {
      if (t < t0) return null
      if (t < t1) t1 = t
    }
  }
  return [
    [a[0] + t0 * dx, a[1] + t0 * dy],
    [a[0] + t1 * dx, a[1] + t1 * dy],
  ]
}

const sama = (p: [number, number], q: [number, number]) => Math.abs(p[0] - q[0]) < 1e-6 && Math.abs(p[1] - q[1]) < 1e-6

/** Ruas jaringan di dalam kotak sekitar titik (radius m), dalam meter lokal untuk peta mini. */
export function ruasDekat(ruas: RuasAir[] | null, pusat: Position, radiusM: number): RuasLokal[] {
  if (!ruas) return []
  const dLat = (radiusM * 1.2) / 110540
  const dLon = (radiusM * 1.2) / (111320 * Math.cos((pusat[1] * Math.PI) / 180))
  const out: RuasLokal[] = []
  for (const r of ruas) {
    for (const g of r.garis) {
      // saring cepat: lewati garis yang seluruhnya jauh dari kotak (garis dua titik selalu diperiksa,
      // karena ruas panjang bisa melintasi kotak tanpa titik di dalamnya)
      let dekat = g.length <= 2
      for (let i = 0; !dekat && i < g.length; i++) {
        const p = g[i]!
        if (Math.abs(p[0] - pusat[0]) <= dLon && Math.abs(p[1] - pusat[1]) <= dLat) dekat = true
      }
      if (!dekat) continue
      let kini: [number, number][] = []
      const lepas = () => {
        if (kini.length > 1) out.push({ jenis: r.jenis, titik: kini })
        kini = []
      }
      for (let i = 0; i + 1 < g.length; i++) {
        const s = potongRuas(keMeterLokal(g[i]!, pusat), keMeterLokal(g[i + 1]!, pusat), radiusM)
        if (!s) {
          lepas()
          continue
        }
        if (kini.length && sama(kini[kini.length - 1]!, s[0])) kini.push(s[1])
        else {
          lepas()
          kini = [s[0], s[1]]
        }
      }
      lepas()
    }
  }
  return out
}

/** Sel yang turun minimal `ambangCm` per tahun di dalam dan di luar jangkauan jaringan. null tanpa lapis air. */
export function sebaranAir(g: Grid | null, ambangCm: number): { nCepat: number; nTanpa: number; km2Tanpa: number; persenDalam: number } | null {
  if (!g?.air) return null
  const { nodata, luar, skalaLaju, ukuranSelM } = g.kepala
  let nCepat = 0
  let nTanpa = 0
  for (let i = 0; i < g.laju.length; i++) {
    const v = g.laju[i]!
    if (v === nodata || v === luar || v * skalaLaju < ambangCm) continue
    nCepat++
    if (g.air[i] !== 1) nTanpa++
  }
  return { nCepat, nTanpa, km2Tanpa: (nTanpa * ukuranSelM * ukuranSelM) / 1e6, persenDalam: nCepat ? Math.round((100 * (nCepat - nTanpa)) / nCepat) : 0 }
}

/** Gambar RGBA: sel yang turun cepat tanpa jaringan diberi `warna`, sisanya transparan. */
export function lukisTanpaAir(g: Grid, ambangCm: number, warna: RGBA): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(g.laju.length * 4)
  if (!g.air) return out
  const { nodata, luar, skalaLaju } = g.kepala
  for (let i = 0; i < g.laju.length; i++) {
    const v = g.laju[i]!
    if (v === nodata || v === luar || v * skalaLaju < ambangCm || g.air[i] === 1) continue
    const o = i * 4
    out[o] = warna[0]
    out[o + 1] = warna[1]
    out[o + 2] = warna[2]
    out[o + 3] = warna[3]
  }
  return out
}
