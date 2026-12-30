// Grid piksel laju penurunan (sekitar 80 m): peta per piksel dan laporan berbasis titik.
// Format file ditulis oleh scripts/build-demo-data.mjs (demo) dan pipeline/06_ekspor.py (olahan):
// kepala JSON + biner Int16 little-endian, baris 0 = paling utara, indeks = baris * nx + kolom.
import { BLOK_PIKSEL, MIN_PIKSEL_BLOK } from './config'
import { lajuParoh, trenMedian, type LajuParoh, type Tren } from './tren'
import { folderUbin, isiUbin, kunciUbin, urutanDalamUbin, validasiIndeksUbin } from './ubinDeret'
import type { BBox, Position } from './types'

export interface KepalaGrid {
  versi: number
  jenis: string
  /** 'YYYY-MM-DD' */
  dibuat: string
  /** [barat, selatan, timur, utara] tepi luar grid */
  bbox: BBox
  nx: number
  ny: number
  ukuranSelM: number
  /** di dalam wilayah tetapi tidak terukur */
  nodata: number
  /** di luar wilayah */
  luar: number
  /** nilai laju/sigma x skalaLaju = cm/tahun (positif = turun) */
  skalaLaju: number
  /** nilai deret x skalaDeret = cm (negatif = turun) */
  skalaDeret: number
  /** tahun desimal tiap epoch deret */
  epoch: number[]
  nValid: number
  /** air: Uint8 per sel, 1 = ada jaringan air minum dalam sekitar lebarM (opsional, ditulis pipeline/07d_air_minum.py);
   *  airGaris: GeoJSON garis jaringan untuk lapis peta dan peta mini (opsional, dimuat saat diminta) */
  berkas: { laju: string; sigma: string; deret: string; air?: string; airGaris?: string }
  /** keterangan lapis jaringan air minum bila berkas.air ada */
  air?: { judul: string; lebarM: number }
}

export interface Grid {
  kepala: KepalaGrid
  laju: Int16Array
  sigma: Int16Array
  /** urutan piksel valid di file deret; -1 bila piksel tidak valid */
  posisi: Int32Array
  /** deret penuh; null sampai file deret selesai dimuat, atau selama deret dimuat per ubin */
  deret: Int16Array | null
  /** deret per ubin (src/lib/ubinDeret.ts): hanya ubin di bawah titik yang dibaca yang diunduh */
  ubin?: UbinGrid | null
  /** jaringan air minum per sel (1 = ada dalam sekitar kepala.air.lebarM); null bila wilayah tanpa data */
  air: Uint8Array | null
}

export interface UbinGrid {
  ukuran: number
  /** alamat folder ubin, diakhiri '/' */
  dasar: string
  /** urutan tiap piksel valid di dalam ubinnya; -1 untuk piksel tidak valid */
  lokal: Int32Array
  isi: Map<string, Int16Array>
  /** ubin yang gagal dimuat; dicoba lagi saat titik berikutnya dibaca */
  gagal: Set<string>
  janji: Map<string, Promise<boolean>>
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const angka = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
// nama berkas dari kepala dipakai untuk menyusun URL: hanya nama polos, tanpa jalur
const namaSah = (v: unknown): v is string => typeof v === 'string' && /^[\w.-]+$/.test(v) && !v.includes('..')
const MAKS_PIKSEL = 4_000_000

export function validasiKepala(raw: unknown): KepalaGrid | null {
  if (!isObj(raw)) return null
  const { bbox, nx, ny, nodata, luar, skalaLaju, skalaDeret, epoch, berkas } = raw
  if (!Array.isArray(bbox) || bbox.length !== 4 || !bbox.every(angka)) return null
  const [barat, selatan, timur, utara] = bbox as [number, number, number, number]
  if (!(timur > barat && utara > selatan)) return null
  if (!angka(nx) || !angka(ny) || !Number.isInteger(nx) || !Number.isInteger(ny) || nx < 1 || ny < 1 || nx * ny > MAKS_PIKSEL) return null
  if (!angka(nodata) || !angka(luar) || !angka(skalaLaju) || !angka(skalaDeret)) return null
  if (!Array.isArray(epoch) || !epoch.every(angka)) return null
  if (!isObj(berkas) || !namaSah(berkas.laju) || !namaSah(berkas.sigma) || !namaSah(berkas.deret)) return null
  // lapis air opsional: nama berkas harus polos dan keterangannya lengkap, bila tidak diabaikan
  const air = namaSah(berkas.air) && isObj(raw.air) && typeof raw.air.judul === 'string' && angka(raw.air.lebarM) ? { judul: raw.air.judul, lebarM: raw.air.lebarM } : null
  return {
    versi: angka(raw.versi) ? raw.versi : 1,
    jenis: typeof raw.jenis === 'string' ? raw.jenis : '',
    dibuat: typeof raw.dibuat === 'string' ? raw.dibuat : '',
    bbox: [barat, selatan, timur, utara],
    nx,
    ny,
    ukuranSelM: angka(raw.ukuranSelM) && raw.ukuranSelM > 0 ? raw.ukuranSelM : 80,
    nodata,
    luar,
    skalaLaju,
    skalaDeret,
    epoch: epoch as number[],
    nValid: 0,
    berkas: {
      laju: berkas.laju,
      sigma: berkas.sigma,
      deret: berkas.deret,
      ...(air ? { air: berkas.air as string } : {}),
      ...(air && namaSah(berkas.airGaris) ? { airGaris: berkas.airGaris } : {}),
    },
    ...(air ? { air } : {}),
  }
}

/** ArrayBuffer -> Int16Array little-endian, apa pun urutan byte mesinnya. */
export function bacaInt16(buf: ArrayBuffer): Int16Array {
  const n = buf.byteLength >> 1
  const mesinLE = new Uint8Array(new Uint16Array([1]).buffer)[0] === 1
  if (mesinLE) return new Int16Array(buf, 0, n)
  const dv = new DataView(buf)
  const out = new Int16Array(n)
  for (let i = 0; i < n; i++) out[i] = dv.getInt16(i * 2, true)
  return out
}

/** Pasang deret ke grid. false bila ukurannya tidak cocok. */
export function pasangDeret(g: Grid, deret: Int16Array): boolean {
  if (deret.length !== g.kepala.nValid * g.kepala.epoch.length) return false
  g.deret = deret
  return true
}

export function susunGrid(kepala: KepalaGrid, laju: Int16Array, sigma: Int16Array, deret: Int16Array | null = null): Grid | null {
  const n = kepala.nx * kepala.ny
  if (laju.length !== n || sigma.length !== n) return null
  const posisi = new Int32Array(n).fill(-1)
  let nValid = 0
  for (let i = 0; i < n; i++) {
    const v = laju[i]!
    if (v !== kepala.nodata && v !== kepala.luar) posisi[i] = nValid++
  }
  const g: Grid = { kepala: { ...kepala, nValid }, laju, sigma, posisi, deret: null, air: null }
  if (deret && !pasangDeret(g, deret)) return null
  return g
}

/** Pasang lapis jaringan air ke grid. false bila ukurannya tidak cocok. */
export function pasangAir(g: Grid, air: Uint8Array): boolean {
  if (air.length !== g.kepala.nx * g.kepala.ny || !g.kepala.air) return false
  g.air = air
  return true
}

/** Ada jaringan air minum di sel titik (dalam sekitar kepala.air.lebarM)? null bila wilayah tanpa lapis air
 *  atau titik di luar wilayah. */
export function airDi(g: Grid, lngLat: Position): boolean | null {
  if (!g.air) return null
  const p = pikselDi(g, lngLat)
  if (!p) return null
  const i = p.row * g.kepala.nx + p.col
  if (g.laju[i] === g.kepala.luar) return null
  return g.air[i] === 1
}

/** Kolom dan baris piksel yang memuat titik. null bila titik di luar grid. */
export function pikselDi(g: Grid, lngLat: Position): { col: number; row: number } | null {
  const { bbox, nx, ny } = g.kepala
  const col = Math.floor(((lngLat[0] - bbox[0]) / (bbox[2] - bbox[0])) * nx)
  const row = Math.floor(((bbox[3] - lngLat[1]) / (bbox[3] - bbox[1])) * ny)
  if (!(col >= 0 && row >= 0 && col < nx && row < ny)) return null
  return { col, row }
}

export type NilaiPiksel =
  | { status: 'luar' }
  | { status: 'kosong'; indeks: number }
  | { status: 'ada'; indeks: number; laju: number }

/** Nilai satu piksel di bawah titik (untuk tooltip peta). */
export function nilaiDi(g: Grid, lngLat: Position): NilaiPiksel {
  const p = pikselDi(g, lngLat)
  if (!p) return { status: 'luar' }
  const indeks = p.row * g.kepala.nx + p.col
  const v = g.laju[indeks]!
  if (v === g.kepala.luar) return { status: 'luar' }
  if (v === g.kepala.nodata) return { status: 'kosong', indeks }
  return { status: 'ada', indeks, laju: v * g.kepala.skalaLaju }
}

const naik = (a: number, b: number) => a - b
function median(urut: number[]): number {
  const n = urut.length
  if (!n) return Number.NaN
  const t = n >> 1
  return n % 2 ? urut[t]! : (urut[t - 1]! + urut[t]!) / 2
}
const r1 = (v: number) => Math.round(v * 10) / 10

export interface StatTitik {
  /** jumlah piksel blok yang berada di dalam wilayah (0 = titik di luar grid) */
  nBlok: number
  /** jumlah piksel blok yang terukur */
  nPiksel: number
  memadai: boolean
  /** median laju piksel terukur, cm/tahun */
  laju: number | null
  /** akar dari (sebaran dalam blok kuadrat + galat ukur kuadrat), cm/tahun */
  sigma: number | null
  /** laju terkecil dan terbesar di blok */
  sebaran: [number, number] | null
  /** median per epoch; kosong sampai file deret dimuat */
  deret: [number, number][]
  /** arah tren blok (median laju paruh awal dan akhir atas piksel); null sampai file deret dimuat */
  tren: Tren | null
}

/** Piksel blok BLOK_PIKSEL x BLOK_PIKSEL di sekitar titik: jumlah yang di dalam wilayah dan indeks yang terukur.
 *  null bila titik di luar grid. */
function pikselBlok(g: Grid, lngLat: Position): { nBlok: number; terukur: number[] } | null {
  const p = pikselDi(g, lngLat)
  if (!p) return null
  const { nx, ny, nodata, luar } = g.kepala
  const jari = (BLOK_PIKSEL - 1) / 2
  const terukur: number[] = []
  let nBlok = 0
  for (let r = p.row - jari; r <= p.row + jari; r++) {
    for (let c = p.col - jari; c <= p.col + jari; c++) {
      if (r < 0 || c < 0 || r >= ny || c >= nx) continue
      const i = r * nx + c
      const v = g.laju[i]!
      if (v === luar) continue
      nBlok++
      if (v !== nodata) terukur.push(i)
    }
  }
  return { nBlok, terukur }
}

const kunciPiksel = (g: Grid, u: UbinGrid, i: number) => kunciUbin(i % g.kepala.nx, Math.floor(i / g.kepala.nx), u.ukuran)

/** Letak deret satu piksel valid: larik dan posisi awal nE nilainya. null bila belum dimuat. */
function letakDeret(g: Grid, i: number): [Int16Array, number] | null {
  const nE = g.kepala.epoch.length
  if (g.deret) return [g.deret, g.posisi[i]! * nE]
  const u = g.ubin
  const isi = u?.isi.get(kunciPiksel(g, u, i))
  return u && isi ? [isi, u.lokal[i]! * nE] : null
}

/** Statistik blok BLOK_PIKSEL x BLOK_PIKSEL piksel di sekitar titik. */
export function statistikTitik(g: Grid, lngLat: Position): StatTitik {
  const kosong: StatTitik = { nBlok: 0, nPiksel: 0, memadai: false, laju: null, sigma: null, sebaran: null, deret: [], tren: null }
  const blok = pikselBlok(g, lngLat)
  if (!blok) return kosong
  const { nBlok, terukur } = blok
  const { skalaLaju, skalaDeret, epoch } = g.kepala
  if (terukur.length < MIN_PIKSEL_BLOK) return { ...kosong, nBlok, nPiksel: terukur.length }

  const nilai = terukur.map((i) => g.laju[i]! * skalaLaju).sort(naik)
  const tengah = median(nilai)
  const mad = median(nilai.map((x) => Math.abs(x - tengah)).sort(naik))
  const ukur = median(terukur.map((i) => g.sigma[i]! * skalaLaju).sort(naik))

  let deret: [number, number][] = []
  let tren: Tren | null = null
  // deret dipakai hanya bila seluruh piksel terukur blok sudah dimuat (file penuh atau semua ubinnya)
  const letak = terukur.map((i) => letakDeret(g, i))
  if (letak.every((l) => l !== null)) {
    const nE = epoch.length
    const sumber = letak as [Int16Array, number][]
    deret = epoch.map((t, e) => [t, r1(median(sumber.map(([d, o]) => d[o + e]!).sort(naik)) * skalaDeret)])
    if (deret[0]) deret[0][1] = 0
    // laju paruh awal dan akhir per piksel, lalu median atas blok
    const y = new Float64Array(nE)
    const paroh: LajuParoh[] = []
    for (const [d, o] of sumber) {
      for (let e = 0; e < nE; e++) y[e] = d[o + e]! * skalaDeret
      const l = lajuParoh(epoch, y)
      if (l) paroh.push(l)
    }
    tren = trenMedian(paroh, epoch)
  }
  return {
    nBlok,
    nPiksel: terukur.length,
    memadai: true,
    laju: r1(tengah),
    sigma: r1(Math.sqrt((1.4826 * mad) ** 2 + ukur ** 2)),
    sebaran: [r1(nilai[0]!), r1(nilai[nilai.length - 1]!)],
    deret,
    tren,
  }
}

/** Batas blok piksel di sekitar titik (untuk garis sorot di peta). */
export function batasBlok(g: Grid, lngLat: Position): BBox | null {
  const p = pikselDi(g, lngLat)
  if (!p) return null
  const { bbox, nx, ny } = g.kepala
  const dx = (bbox[2] - bbox[0]) / nx
  const dy = (bbox[3] - bbox[1]) / ny
  const jari = (BLOK_PIKSEL - 1) / 2
  return [bbox[0] + (p.col - jari) * dx, bbox[3] - (p.row + jari + 1) * dy, bbox[0] + (p.col + jari + 1) * dx, bbox[3] - (p.row - jari) * dy]
}

/** Lebar blok laporan dalam meter, dibulatkan ke 10 m (3 x 80 m = 240 m). */
export const lebarBlokM = (g: Grid | null): number => Math.round(((g?.kepala.ukuranSelM ?? 80) * BLOK_PIKSEL) / 10) * 10

export type RGBA = [number, number, number, number]

/** Warna RGBA tiap piksel untuk lapis peta. kelas(laju) mengembalikan indeks palet. Di luar wilayah = transparan. */
export function lukisGrid(g: Grid, kelas: (laju: number) => number, palet: RGBA[], kosong: RGBA): Uint8ClampedArray<ArrayBuffer> {
  const { nodata, luar, skalaLaju } = g.kepala
  const out = new Uint8ClampedArray(g.laju.length * 4)
  for (let i = 0; i < g.laju.length; i++) {
    const v = g.laju[i]!
    if (v === luar) continue
    const w = v === nodata ? kosong : (palet[kelas(v * skalaLaju)] ?? kosong)
    const o = i * 4
    out[o] = w[0]
    out[o + 1] = w[1]
    out[o + 2] = w[2]
    out[o + 3] = w[3]
  }
  return out
}

const dasarUrl = (u: string) => u.slice(0, u.lastIndexOf('/') + 1)

/** Muat kepala, laju, dan sigma. null bila dataset tidak punya grid atau file tidak cocok. */
export async function ambilGrid(urlKepala: string): Promise<Grid | null> {
  try {
    const res = await fetch(urlKepala)
    if (!res.ok) return null
    const kepala = validasiKepala(await res.json())
    if (!kepala) return null
    const dasar = dasarUrl(urlKepala)
    const [a, b] = await Promise.all([fetch(dasar + kepala.berkas.laju), fetch(dasar + kepala.berkas.sigma)])
    if (!a.ok || !b.ok) return null
    const g = susunGrid(kepala, bacaInt16(await a.arrayBuffer()), bacaInt16(await b.arrayBuffer()))
    // lapis air kecil (sekitar 12 KB) dan opsional: gagal dimuat tidak menghentikan grid
    if (g && kepala.berkas.air) {
      try {
        const r = await fetch(dasar + kepala.berkas.air)
        if (r.ok) pasangAir(g, new Uint8Array(await r.arrayBuffer()))
      } catch {
        /* tanpa lapis air: laporan menulis data jaringan belum tersedia */
      }
    }
    return g
  } catch (e) {
    console.warn('Grid piksel tidak termuat; aplikasi memakai rata-rata kelurahan.', e)
    return null
  }
}

/** Ubin yang masih perlu diunduh untuk blok titik (kosong bila grid tidak memakai ubin atau semua sudah ada). */
function ubinKurang(g: Grid, lngLat: Position, termasukGagal: boolean): string[] {
  const u = g.ubin
  const blok = u && !g.deret ? pikselBlok(g, lngLat) : null
  if (!u || !blok || blok.terukur.length < MIN_PIKSEL_BLOK) return []
  const kunci = new Set(blok.terukur.map((i) => kunciPiksel(g, u, i)))
  return [...kunci].filter((k) => !u.isi.has(k) && (termasukGagal || !u.gagal.has(k)))
}

/** Deret waktu blok titik masih dimuat? (kerangka grafik, bukan "tidak tersedia") */
export function deretMemuatDi(g: Grid, lngLat: Position): boolean {
  if (g.deret) return false
  if (!g.ubin) return true
  return ubinKurang(g, lngLat, false).length > 0
}

/** Ubin deret blok titik gagal diunduh (mis. sedang luring) dan tidak ada yang sedang dimuat. Grafik diganti
 *  ajakan memeriksa koneksi, bukan "tidak tersedia", karena datanya ada di server. */
export function deretGagalDi(g: Grid, lngLat: Position): boolean {
  if (g.deret || !g.ubin) return false
  return ubinKurang(g, lngLat, true).length > 0 && ubinKurang(g, lngLat, false).length === 0
}

/** Muat indeks ubin deret. false bila wilayah tidak punya ubin atau indeksnya tidak cocok dengan grid. */
export async function ambilIndeksUbin(g: Grid, urlKepala: string): Promise<boolean> {
  try {
    const dasar = dasarUrl(urlKepala) + folderUbin(g.kepala.berkas.deret) + '/'
    const res = await fetch(dasar + 'indeks.json')
    if (!res.ok) return false
    const { nx, ny, nValid, epoch } = g.kepala
    const indeks = validasiIndeksUbin(await res.json(), { nx, ny, nE: epoch.length, nValid })
    if (!indeks) return false
    const lokal = urutanDalamUbin(nx, ny, indeks.ukuran, (i) => g.posisi[i]! >= 0)
    g.ubin = { ukuran: indeks.ukuran, dasar, lokal, isi: new Map(), gagal: new Set(), janji: new Map() }
    return true
  } catch {
    return false
  }
}

/** Unduh ubin deret yang belum ada untuk blok titik. true bila ada yang berubah (termuat atau gagal). */
export async function ambilUbinDi(g: Grid, lngLat: Position): Promise<boolean> {
  const u = g.ubin
  if (!u) return false
  const { nx, ny, epoch } = g.kepala
  const hasil = await Promise.all(
    ubinKurang(g, lngLat, true).map((k) => {
      let j = u.janji.get(k)
      if (!j) {
        const [tx, ty] = k.split('-').map(Number) as [number, number]
        // dicoba lagi: selama mengunduh dihitung "memuat", bukan "gagal"
        u.gagal.delete(k)
        j = fetch(`${u.dasar}${k}.bin`)
          .then(async (res) => {
            if (!res.ok) throw new Error(String(res.status))
            const isi = bacaInt16(await res.arrayBuffer())
            if (isi.length !== isiUbin(u.lokal, nx, ny, u.ukuran, tx * u.ukuran, ty * u.ukuran) * epoch.length) throw new Error('ukuran ubin')
            u.isi.set(k, isi)
            u.gagal.delete(k)
            return true
          })
          .catch((e: unknown) => {
            console.warn(`Ubin deret ${k} tidak termuat; grafik riwayat titik ini tidak tersedia.`, e)
            u.gagal.add(k)
            return true
          })
          .finally(() => u.janji.delete(k))
        u.janji.set(k, j)
      }
      return j
    }),
  )
  return hasil.some(Boolean)
}

/** Muat deret waktu (file terbesar) setelah peta tampil. */
export async function ambilDeret(g: Grid, urlKepala: string): Promise<boolean> {
  try {
    const res = await fetch(dasarUrl(urlKepala) + g.kepala.berkas.deret)
    if (!res.ok) return false
    return pasangDeret(g, bacaInt16(await res.arrayBuffer()))
  } catch (e) {
    console.warn('Deret waktu grid tidak termuat; grafik riwayat titik tidak tersedia.', e)
    return false
  }
}
