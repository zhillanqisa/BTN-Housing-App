// Simulasi turun tanah di sekitar titik terpilih (tampilan 3D).
// Laju piksel grid di sekitar titik dihaluskan menjadi permukaan (kernel Gauss), dikali tenor, dilebih-lebihkan
// SIMULASI_TANAH.skalaTegak kali, lalu dipasang sebagai terrain MapLibre lewat ubin DEM buatan (terrarium).
// Di dalam lingkaran simulasi permukaan turun; ke arah tepi meluruh mulus ke permukaan hari ini.
// Nilai tetap milik piksel (sekitar 80 m), bukan ukuran per bangunan.
import { SIMULASI_TANAH } from './config'
import type { Grid } from './grid'
import type { BBox, Position, Tenor } from './types'

const M_PER_DERAJAT_LAT = 110_540
const M_PER_DERAJAT_LON = 111_320

/** Jarak datar (m) dua titik yang berdekatan. */
export function jarakM(a: Position, b: Position): number {
  const kx = M_PER_DERAJAT_LON * Math.cos((a[1] * Math.PI) / 180)
  return Math.hypot((b[0] - a[0]) * kx, (b[1] - a[1]) * M_PER_DERAJAT_LAT)
}

/** Kedalaman turun di peta (m) dari perkiraan turun (cm): dilebih-lebihkan, dibatasi maksDalamM. */
export function kedalamanM(turunCm: number | null): number {
  if (turunCm == null || !Number.isFinite(turunCm) || turunCm <= 0) return 0
  return Math.min(SIMULASI_TANAH.maksDalamM, (turunCm / 100) * SIMULASI_TANAH.skalaTegak)
}

const mulus = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** Bobot tepi: 1 di dalam, meluruh mulus ke 0 di tepi lingkaran. */
export function bobotTepi(d: number, radiusM: number): number {
  return 1 - mulus(SIMULASI_TANAH.tepiMulai * radiusM, radiusM, d)
}

/** Medan turun di sekitar titik pada kisi halus n x n (baris dari utara). */
export interface MedanTurun {
  pusat: Position
  radiusM: number
  bbox: BBox
  n: number
  /** kedalaman di peta (m, positif = turun, dilebih-lebihkan), sudah termasuk bobot tepi */
  dalam: Float32Array
  dalamMaks: number
  /** perkiraan turun nyata (cm) selama tenor, tanpa bobot tepi; NaN di luar lingkaran dalam atau tanpa data */
  cm: Float32Array
  cmMin: number
  cmMaks: number
  /** jarak antargaris kontur (cm); 0 bila permukaan nyaris rata */
  langkahCm: number
}

/** Laju halus (cm/tahun) di satu tempat: rata-rata berbobot Gauss atas piksel valid di sekitarnya.
 *  Tempat yang sebagian besar tanpa data meluruh ke 0 (tidak digambar turun). */
export function lajuHalus(grid: Grid, pos: Position): number {
  return lajuDanCakupan(grid, pos).laju
}

/** Laju halus dan cakupan data (0..1: bagian bobot kernel yang jatuh di piksel valid). */
export function lajuDanCakupan(grid: Grid, pos: Position): { laju: number; cakupan: number } {
  const { bbox, nx, ny, nodata, luar, skalaLaju } = grid.kepala
  const dx = (bbox[2] - bbox[0]) / nx
  const dy = (bbox[3] - bbox[1]) / ny
  const fx = (pos[0] - bbox[0]) / dx - 0.5
  const fy = (bbox[3] - pos[1]) / dy - 0.5
  const s = SIMULASI_TANAH.sigmaSel
  const jari = Math.ceil(s * 2.5)
  const c0 = Math.round(fx)
  const r0 = Math.round(fy)
  let jumlah = 0
  let bobot = 0
  let bobotPenuh = 0
  for (let r = r0 - jari; r <= r0 + jari; r++) {
    for (let c = c0 - jari; c <= c0 + jari; c++) {
      const w = Math.exp(-((c - fx) ** 2 + (r - fy) ** 2) / (2 * s * s))
      bobotPenuh += w
      if (r < 0 || c < 0 || r >= ny || c >= nx) continue
      const v = grid.laju[r * nx + c]!
      if (v === nodata || v === luar) continue
      jumlah += w * v * skalaLaju
      bobot += w
    }
  }
  if (bobot <= 0) return { laju: 0, cakupan: 0 }
  const cakupan = bobot / bobotPenuh
  return { laju: (jumlah / bobot) * mulus(0.25, 0.6, cakupan), cakupan }
}

/** Jarak antargaris kontur (cm): langkah rapi terkecil yang memberi paling banyak 4 garis. */
export function pilihLangkahCm(min: number, maks: number): number {
  if (!(maks - min >= 4)) return 0
  for (const l of [5, 10, 20, 25, 50, 100, 200]) {
    const jumlah = Math.ceil(maks / l) - 1 - Math.floor(min / l)
    if (jumlah <= 4) return l
  }
  return 500
}

/** Susun medan turun di sekitar titik untuk tenor tertentu. */
export function susunMedan(grid: Grid, pusat: Position, tenor: Tenor): MedanTurun {
  const { radiusM, kisi: n } = SIMULASI_TANAH
  const kx = M_PER_DERAJAT_LON * Math.cos((pusat[1] * Math.PI) / 180)
  const bbox: BBox = [pusat[0] - radiusM / kx, pusat[1] - radiusM / M_PER_DERAJAT_LAT, pusat[0] + radiusM / kx, pusat[1] + radiusM / M_PER_DERAJAT_LAT]
  const dalam = new Float32Array(n * n)
  const cm = new Float32Array(n * n).fill(Number.NaN)
  const rDalam = SIMULASI_TANAH.tepiMulai * radiusM
  let dalamMaks = 0
  let cmMin = Infinity
  let cmMaks = -Infinity
  for (let j = 0; j < n; j++) {
    const lat = bbox[3] - ((bbox[3] - bbox[1]) * j) / (n - 1)
    for (let i = 0; i < n; i++) {
      const lng = bbox[0] + ((bbox[2] - bbox[0]) * i) / (n - 1)
      const d = jarakM(pusat, [lng, lat])
      const w = bobotTepi(d, radiusM)
      if (w <= 0) continue
      const { laju, cakupan } = lajuDanCakupan(grid, [lng, lat])
      const turun = Math.max(0, laju) * tenor
      const k = j * n + i
      dalam[k] = kedalamanM(turun) * w
      dalamMaks = Math.max(dalamMaks, dalam[k]!)
      // kontur hanya di lingkaran dalam (tanpa peluruhan tepi) dan di tempat yang datanya cukup
      if (d <= rDalam && cakupan >= 0.6) {
        cm[k] = turun
        cmMin = Math.min(cmMin, turun)
        cmMaks = Math.max(cmMaks, turun)
      }
    }
  }
  if (cmMin > cmMaks) cmMin = cmMaks = 0
  return { pusat, radiusM, bbox, n, dalam, dalamMaks, cm, cmMin, cmMaks, langkahCm: pilihLangkahCm(cmMin, cmMaks) }
}

/** Elevasi simulasi (m, negatif = turun) di satu tempat: interpolasi bilinear kisi medan; 0 di luar medan. */
export function elevasiDi(m: MedanTurun, lng: number, lat: number): number {
  const { bbox, n, dalam } = m
  const fx = ((lng - bbox[0]) / (bbox[2] - bbox[0])) * (n - 1)
  const fy = ((bbox[3] - lat) / (bbox[3] - bbox[1])) * (n - 1)
  if (!(fx >= 0 && fy >= 0 && fx <= n - 1 && fy <= n - 1)) return 0
  const i = Math.min(n - 2, Math.floor(fx))
  const j = Math.min(n - 2, Math.floor(fy))
  const tx = fx - i
  const ty = fy - j
  const a = dalam[j * n + i]!
  const b = dalam[j * n + i + 1]!
  const c = dalam[(j + 1) * n + i]!
  const d = dalam[(j + 1) * n + i + 1]!
  return 0 - ((a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty)
}

/** Kode warna terrarium untuk elevasi e (m): e = R*256 + G + B/256 - 32768. */
export function kodeTerrarium(e: number): [number, number, number] {
  const v = Math.min(65535.99, Math.max(0, e + 32768))
  const r = Math.floor(v / 256)
  const g = Math.floor(v - r * 256)
  const b = Math.floor((v - Math.floor(v)) * 256)
  return [r, g, b]
}

/** Isi satu ubin DEM terrarium (RGBA) untuk ubin web mercator z/x/y. Medan null = ubin datar. */
export function isiUbinTerrarium(m: MedanTurun | null, z: number, x: number, y: number, ukuran = 256): Uint8ClampedArray<ArrayBuffer> {
  const px = new Uint8ClampedArray(ukuran * ukuran * 4)
  const datar = kodeTerrarium(0)
  const skala = 2 ** z
  const lngBarat = (x / skala) * 360 - 180
  const lngTimur = ((x + 1) / skala) * 360 - 180
  const latDari = (yy: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * yy) / skala))) * 180) / Math.PI
  const kena = !!m && !(lngTimur < m.bbox[0] || lngBarat > m.bbox[2] || latDari(y) < m.bbox[1] || latDari(y + 1) > m.bbox[3])
  for (let j = 0; j < ukuran; j++) {
    const lat = kena ? latDari(y + (j + 0.5) / ukuran) : 0
    for (let i = 0; i < ukuran; i++) {
      const k = (j * ukuran + i) * 4
      const rgb = kena ? kodeTerrarium(elevasiDi(m!, lngBarat + ((lngTimur - lngBarat) * (i + 0.5)) / ukuran, lat)) : datar
      px[k] = rgb[0]
      px[k + 1] = rgb[1]
      px[k + 2] = rgb[2]
      px[k + 3] = 255
    }
  }
  return px
}

/** Lingkaran batas simulasi (cincin poligon) untuk garis di peta. */
export function lingkaranSim(pusat: Position, radiusM: number, sisi = 96): Position[] {
  const kx = M_PER_DERAJAT_LON * Math.cos((pusat[1] * Math.PI) / 180)
  const titik: Position[] = []
  for (let k = 0; k <= sisi; k++) {
    const a = (2 * Math.PI * k) / sisi
    titik.push([pusat[0] + (Math.cos(a) * radiusM) / kx, pusat[1] + (Math.sin(a) * radiusM) / M_PER_DERAJAT_LAT])
  }
  return titik
}

/** Garis-garis satu tingkat (cm) pada medan akhir, dengan marching squares; ruas disambung menjadi garis panjang. */
export function garisTingkat(m: MedanTurun, tingkat: number): Position[][] {
  const { n, cm, bbox } = m
  const posTitik = (i: number, j: number): Position => [bbox[0] + ((bbox[2] - bbox[0]) * i) / (n - 1), bbox[3] - ((bbox[3] - bbox[1]) * j) / (n - 1)]
  const titik = new Map<string, Position>()
  // titik potong di sisi antara (i1,j1) dan (i2,j2); kunci sisi sama untuk dua sel yang berbagi sisi
  const potong = (i1: number, j1: number, i2: number, j2: number): string => {
    const kunci = `${i1},${j1},${i2},${j2}`
    if (!titik.has(kunci)) {
      const a = cm[j1 * n + i1]!
      const b = cm[j2 * n + i2]!
      const t = a === b ? 0.5 : (tingkat - a) / (b - a)
      const p = posTitik(i1, j1)
      const q = posTitik(i2, j2)
      titik.set(kunci, [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t])
    }
    return kunci
  }
  const tetangga = new Map<string, string[]>()
  const sambung = (a: string, b: string) => {
    tetangga.set(a, [...(tetangga.get(a) ?? []), b])
    tetangga.set(b, [...(tetangga.get(b) ?? []), a])
  }
  for (let j = 0; j < n - 1; j++) {
    for (let i = 0; i < n - 1; i++) {
      const tl = cm[j * n + i]!
      const tr = cm[j * n + i + 1]!
      const br = cm[(j + 1) * n + i + 1]!
      const bl = cm[(j + 1) * n + i]!
      if (Number.isNaN(tl) || Number.isNaN(tr) || Number.isNaN(br) || Number.isNaN(bl)) continue
      const kasus = (tl >= tingkat ? 8 : 0) | (tr >= tingkat ? 4 : 0) | (br >= tingkat ? 2 : 0) | (bl >= tingkat ? 1 : 0)
      if (kasus === 0 || kasus === 15) continue
      const atas = () => potong(i, j, i + 1, j)
      const kanan = () => potong(i + 1, j, i + 1, j + 1)
      const bawah = () => potong(i, j + 1, i + 1, j + 1)
      const kiri = () => potong(i, j, i, j + 1)
      switch (kasus) {
        case 1: case 14: sambung(kiri(), bawah()); break
        case 2: case 13: sambung(bawah(), kanan()); break
        case 3: case 12: sambung(kiri(), kanan()); break
        case 4: case 11: sambung(atas(), kanan()); break
        case 6: case 9: sambung(atas(), bawah()); break
        case 7: case 8: sambung(kiri(), atas()); break
        case 5: sambung(kiri(), atas()); sambung(bawah(), kanan()); break
        case 10: sambung(atas(), kanan()); sambung(kiri(), bawah()); break
      }
    }
  }
  // telusuri: mulai dari ujung terbuka dulu, lalu lingkaran tertutup
  const dipakai = new Set<string>()
  const ruas = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`)
  const hasil: Position[][] = []
  const telusur = (awal: string) => {
    const jalur = [awal]
    let kini = awal
    for (;;) {
      const lanjut = (tetangga.get(kini) ?? []).find((x) => !dipakai.has(ruas(kini, x)))
      if (lanjut == null) break
      dipakai.add(ruas(kini, lanjut))
      jalur.push(lanjut)
      kini = lanjut
    }
    if (jalur.length > 2) hasil.push(jalur.map((k) => titik.get(k)!))
  }
  for (const [k, v] of tetangga) if (v.length === 1 && !dipakai.has(ruas(k, v[0]!))) telusur(k)
  for (const k of tetangga.keys()) telusur(k)
  return hasil
}

/** Garis kontur turun pada saat f (0..1 dari tenor). Turun saat f = f x turun akhir, jadi tingkat L cm saat f
 *  sama dengan tingkat L/f di medan akhir: garis meriak keluar seiring waktu. */
export function konturTurun(m: MedanTurun, f: number): { cm: number; garis: Position[][] }[] {
  const l = m.langkahCm
  if (!l || f <= 0.02) return []
  const hasil: { cm: number; garis: Position[][] }[] = []
  const lo = m.cmMin * f
  const hi = m.cmMaks * f
  for (let tingkat = Math.floor(lo / l) * l + l; tingkat < hi; tingkat += l) {
    const garis = garisTingkat(m, tingkat / f)
    if (garis.length) hasil.push({ cm: tingkat, garis })
  }
  return hasil
}

/** Gambar bayangan kedalaman (RGBA n x n, baris dari utara): makin dalam, makin gelap. */
export function gambarKedalaman(m: MedanTurun, warna: [number, number, number], alfaMaks: number): Uint8ClampedArray<ArrayBuffer> {
  const { n, dalam, dalamMaks } = m
  const px = new Uint8ClampedArray(n * n * 4)
  if (dalamMaks <= 0) return px
  for (let k = 0; k < n * n; k++) {
    px[k * 4] = warna[0]
    px[k * 4 + 1] = warna[1]
    px[k * 4 + 2] = warna[2]
    px[k * 4 + 3] = Math.round(255 * alfaMaks * Math.pow(dalam[k]! / dalamMaks, 0.85))
  }
  return px
}

/** Bagian tenor yang sudah lewat (0..1) pada ms sejak animasi mulai: jeda, lalu turun linier. */
export function faseSimulasi(ms: number): { f: number; selesai: boolean } {
  const { jedaMs, turunMs } = SIMULASI_TANAH
  return { f: Math.min(1, Math.max(0, (ms - jedaMs) / turunMs)), selesai: ms >= jedaMs + turunMs }
}
