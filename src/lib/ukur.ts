// Ukur luas rumah dari gambar di peta (isian luas lantai Rencana Adaptasi).
// Poligon derajat diproyeksikan lokal (equirectangular di sekitar titik tengah). Untuk bentuk seukuran
// rumah (puluhan meter) galatnya jauh di bawah 1%, lebih kecil dari ketelitian menggambar di peta.
import type { Position } from './types'

const R_BUMI = 6_371_008.8
const RAD = Math.PI / 180

/** Buang titik penutup bila sama dengan titik awal. */
function bukaCincin(c: Position[]): Position[] {
  if (c.length > 1) {
    const a = c[0]!
    const z = c[c.length - 1]!
    if (a[0] === z[0] && a[1] === z[1]) return c.slice(0, -1)
  }
  return c
}

/** Titik derajat -> meter lokal [timur, utara] terhadap `asal`. */
export function keMeterLokal(p: Position, asal: Position): [number, number] {
  return [(p[0] - asal[0]) * RAD * R_BUMI * Math.cos(asal[1] * RAD), (p[1] - asal[1]) * RAD * R_BUMI]
}

/** Cincin derajat -> meter lokal, berpusat di rata-rata sudutnya. */
function cincinMeter(c: Position[]): [number, number][] {
  const t = bukaCincin(c)
  if (!t.length) return []
  const asal: Position = [t.reduce((a, p) => a + p[0], 0) / t.length, t.reduce((a, p) => a + p[1], 0) / t.length]
  return t.map((p) => keMeterLokal(p, asal))
}

/** Luas poligon (m²). 0 bila kurang dari tiga sudut. */
export function luasM2(cincin: Position[]): number {
  const m = cincinMeter(cincin)
  if (m.length < 3) return 0
  let s = 0
  for (let i = 0; i < m.length; i++) {
    const [x1, y1] = m[i]!
    const [x2, y2] = m[(i + 1) % m.length]!
    s += x1 * y2 - x2 * y1
  }
  return Math.abs(s) / 2
}

/** Panjang tiap sisi (m), termasuk sisi penutup bila tutup = true. */
export function sisiM(cincin: Position[], tutup = true): number[] {
  const m = cincinMeter(cincin)
  const n = tutup && m.length >= 3 ? m.length : m.length - 1
  const out: number[] = []
  for (let i = 0; i < n; i++) {
    const [x1, y1] = m[i]!
    const [x2, y2] = m[(i + 1) % m.length]!
    out.push(Math.hypot(x2 - x1, y2 - y1))
  }
  return out
}

const silang = (o: [number, number], a: [number, number], b: [number, number]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])

/** true bila ada dua sisi tak bertetangga yang saling memotong (bentuk "dasi kupu-kupu"): luasnya salah. */
export function berpotongan(cincin: Position[]): boolean {
  const m = cincinMeter(cincin)
  const n = m.length
  if (n < 4) return false
  for (let i = 0; i < n; i++) {
    const a = m[i]!
    const b = m[(i + 1) % n]!
    for (let j = i + 1; j < n; j++) {
      // sisi bertetangga berbagi satu sudut: lewati
      if ((j + 1) % n === i || (i + 1) % n === j) continue
      const c = m[j]!
      const d = m[(j + 1) % n]!
      const d1 = silang(c, d, a)
      const d2 = silang(c, d, b)
      const d3 = silang(a, b, c)
      const d4 = silang(a, b, d)
      if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return true
    }
  }
  return false
}

/** true bila titik p di dalam cincin (ray casting, derajat cukup untuk bentuk seukuran rumah). */
export function diDalam(p: Position, cincin: Position[]): boolean {
  const c = bukaCincin(cincin)
  let dalam = false
  for (let i = 0, j = c.length - 1; i < c.length; j = i++) {
    const [xi, yi] = c[i]!
    const [xj, yj] = c[j]!
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) dalam = !dalam
  }
  return dalam
}

/**
 * Cincin luar bangunan peta dasar yang memuat titik ketuk `di`. Peta dasar menggabungkan banyak bangunan
 * menjadi satu MultiPolygon, jadi bagian yang dipilih harus yang diketuk, bukan yang terluas.
 * Tanpa `di`: bagian terluas. null bila tidak ada bagian yang memuat titik.
 */
export function cincinBangunan(g: { type: string; coordinates?: unknown } | null | undefined, di?: Position): Position[] | null {
  if (!g || !Array.isArray(g.coordinates)) return null
  const cincin: Position[][] =
    g.type === 'Polygon' ? [(g.coordinates as Position[][])[0] ?? []] : g.type === 'MultiPolygon' ? (g.coordinates as Position[][][]).map((p) => p[0] ?? []) : []
  let terbaik: Position[] | null = null
  let luas = 0
  for (const c of cincin) {
    if (di && !diDalam(di, c)) continue
    const l = luasM2(c)
    if (l > luas) {
      luas = l
      terbaik = bukaCincin(c)
    }
  }
  return terbaik && terbaik.length >= 3 ? terbaik : null
}
