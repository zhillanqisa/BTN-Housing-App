// Deret per ubin harus memberi angka yang sama persis dengan file deret penuh.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { sorotanWilayah } from './gazetteer'
import { ambilIndeksUbin, ambilUbinDi, bacaInt16, deretGagalDi, deretMemuatDi, statistikTitik, susunGrid, validasiKepala, type Grid } from './grid'
import type { Position } from './types'
import { folderUbin, isiUbin, potongDeret, UKURAN_UBIN, urutanDalamUbin, validasiIndeksUbin } from './ubinDeret'
import type { IdWilayah } from './wilayah'

const modul = 'node:fs'
const fs = (await import(/* @vite-ignore */ modul)) as { readFileSync: (p: string, enc?: string) => Uint8Array | string }
const bacaBin = (nama: string) => {
  const b = fs.readFileSync(`public/data/${nama}`) as Uint8Array
  return bacaInt16(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer)
}

function muat(w: IdWilayah) {
  const kepala = validasiKepala(JSON.parse(fs.readFileSync(`public/data/${w}-grid.json`, 'utf8') as string))!
  const laju = bacaBin(kepala.berkas.laju)
  const sigma = bacaBin(kepala.berkas.sigma)
  const deret = bacaBin(kepala.berkas.deret)
  const penuh = susunGrid(kepala, laju, sigma, deret)!
  const ubin = potongDeret(kepala.nx, kepala.ny, UKURAN_UBIN, kepala.epoch.length, penuh.posisi, deret)
  const indeks = { versi: 1, ukuran: UKURAN_UBIN, nx: kepala.nx, ny: kepala.ny, nE: kepala.epoch.length, nValid: penuh.kepala.nValid, jumlah: ubin.size }
  return { kepala, penuh, baru: () => susunGrid(kepala, laju, sigma)!, ubin, indeks }
}

/** fetch tiruan: indeks dan ubin dari hasil potong di memori; gagal = ubin dijawab 404 */
function layani(w: IdWilayah, indeks: object, ubin: Map<string, Int16Array>, gagal = false) {
  const folder = `data/${folderUbin(`${w}-grid-deret.bin`)}/`
  const minta: string[] = []
  vi.stubGlobal('fetch', async (url: string) => {
    minta.push(url)
    if (url === folder + 'indeks.json') return new Response(JSON.stringify(indeks))
    const isi = ubin.get(url.slice(folder.length).replace(/\.bin$/, ''))
    if (!url.startsWith(folder) || !isi || gagal) return new Response(null, { status: 404 })
    return new Response(isi.slice().buffer)
  })
  return minta
}

const pusat = (g: Grid, col: number, row: number): Position => {
  const { bbox, nx, ny } = g.kepala
  return [bbox[0] + ((col + 0.5) * (bbox[2] - bbox[0])) / nx, bbox[3] - ((row + 0.5) * (bbox[3] - bbox[1])) / ny]
}

/** titik uji: lokasi contoh, titik pembanding, sudut ubin (blok melintasi empat ubin), dan sampel piksel */
function titikUji(w: IdWilayah, g: Grid): Position[] {
  const { nx, ny } = g.kepala
  const out: Position[] = sorotanWilayah(w).map((t) => t.lngLat)
  out.push([110.46997, -6.95302], [110.41042, -6.96415], [109.6902, -6.89076])
  for (let r = UKURAN_UBIN; r < ny; r += UKURAN_UBIN * 3) for (let c = UKURAN_UBIN; c < nx; c += UKURAN_UBIN * 3) out.push(pusat(g, c, r))
  for (let i = 0; i < nx * ny; i += 97) if (g.posisi[i]! >= 0) out.push(pusat(g, i % nx, Math.floor(i / nx)))
  return out
}

afterEach(() => vi.unstubAllGlobals())

describe('potong deret per ubin', () => {
  it('urutan di dalam ubin mengikuti baris demi baris, mulai dari 0 di tiap ubin', () => {
    const valid = [1, 1, 0, 1, 0, 1, 1, 1, 1, 0, 1, 1]
    // grid 4 x 3, ubin 2 x 2
    const lokal = urutanDalamUbin(4, 3, 2, (i) => valid[i] === 1)
    expect([...lokal]).toEqual([0, 1, -1, 0, -1, 2, 1, 2, 0, -1, 0, 1])
    expect(isiUbin(lokal, 4, 3, 2, 0, 0)).toBe(3)
    expect(isiUbin(lokal, 4, 3, 2, 3, 2)).toBe(2)
  })

  it('indeks ubin yang tidak cocok dengan grid ditolak', () => {
    const harap = { nx: 4, ny: 3, nE: 2, nValid: 8 }
    const sah = { versi: 1, ukuran: 2, ...harap, jumlah: 6 }
    expect(validasiIndeksUbin(sah, harap)).not.toBeNull()
    expect(validasiIndeksUbin({ ...sah, nValid: 9 }, harap)).toBeNull()
    expect(validasiIndeksUbin({ ...sah, versi: 2 }, harap)).toBeNull()
    expect(validasiIndeksUbin({ ...sah, ukuran: 0 }, harap)).toBeNull()
    expect(validasiIndeksUbin(null, harap)).toBeNull()
  })
})

describe.each(['semarang', 'pekalongan', 'demak', 'jakarta'] as IdWilayah[])('ubin deret %s', (w) => {
  const { penuh, baru, ubin, indeks } = muat(w)

  it('isi semua ubin sama banyak dengan file penuh', () => {
    let n = 0
    for (const isi of ubin.values()) n += isi.length
    expect(n).toBe(penuh.deret!.length)
    // ubin terbesar 16 x 16 piksel x 28 epoch x 2 byte = 14 KB
    expect(Math.max(...[...ubin.values()].map((a) => a.byteLength))).toBeLessThanOrEqual(UKURAN_UBIN * UKURAN_UBIN * penuh.kepala.epoch.length * 2)
  })

  it('statistik titik dari ubin sama persis dengan dari file penuh', async () => {
    const g = baru()
    const minta = layani(w, indeks, ubin)
    expect(await ambilIndeksUbin(g, `data/${w}-grid.json`)).toBe(true)
    const titik = titikUji(w, g)
    // sebelum ubinnya tiba: laju dan sigma sudah ada, deret masih dimuat
    const contoh = titik.find((p) => statistikTitik(penuh, p).memadai)!
    expect(deretMemuatDi(g, contoh)).toBe(true)
    expect(statistikTitik(g, contoh)).toEqual({ ...statistikTitik(penuh, contoh), deret: [], tren: null })
    for (const p of titik) await ambilUbinDi(g, p)
    for (const p of titik) {
      expect(statistikTitik(g, p)).toEqual(statistikTitik(penuh, p))
      expect(deretMemuatDi(g, p)).toBe(false)
    }
    // tiap ubin diunduh paling banyak sekali
    const ubinDiminta = minta.filter((u) => u.endsWith('.bin'))
    expect(new Set(ubinDiminta).size).toBe(ubinDiminta.length)
    expect(g.ubin!.isi.size).toBe(ubinDiminta.length)
  })

  it('lokasi contoh hanya butuh sebagian kecil deret', async () => {
    const g = baru()
    layani(w, indeks, ubin)
    await ambilIndeksUbin(g, `data/${w}-grid.json`)
    for (const t of sorotanWilayah(w)) await ambilUbinDi(g, t.lngLat)
    let byte = 0
    for (const isi of g.ubin!.isi.values()) byte += isi.byteLength
    expect(byte).toBeLessThan(penuh.deret!.byteLength / 4)
  })
})

describe('ubin deret gagal dimuat', () => {
  it('grafik berhenti menunggu, laju tetap ada, dan dicoba lagi saat titik dibaca ulang', async () => {
    const { penuh, baru, ubin, indeks } = muat('semarang')
    const g = baru()
    const terboyo: Position = [110.46997, -6.95302]
    layani('semarang', indeks, ubin, true)
    await ambilIndeksUbin(g, 'data/semarang-grid.json')
    expect(deretGagalDi(g, terboyo)).toBe(false)
    expect(await ambilUbinDi(g, terboyo)).toBe(true)
    expect(deretMemuatDi(g, terboyo)).toBe(false)
    expect(deretGagalDi(g, terboyo)).toBe(true)
    const s = statistikTitik(g, terboyo)
    expect(s.deret).toEqual([])
    expect(s.laju).toBe(9.1)
    expect(s.sigma).toBe(0.4)
    layani('semarang', indeks, ubin)
    const ulang = ambilUbinDi(g, terboyo)
    // selama dicoba lagi: kerangka grafik, bukan pesan gagal
    expect(deretMemuatDi(g, terboyo)).toBe(true)
    expect(deretGagalDi(g, terboyo)).toBe(false)
    expect(await ulang).toBe(true)
    expect(deretGagalDi(g, terboyo)).toBe(false)
    expect(statistikTitik(g, terboyo)).toEqual(statistikTitik(penuh, terboyo))
  })

  it('tanpa indeks ubin, aplikasi tetap bisa memakai file penuh', async () => {
    const { baru } = muat('pekalongan')
    const g = baru()
    vi.stubGlobal('fetch', async () => new Response(null, { status: 404 }))
    expect(await ambilIndeksUbin(g, 'data/pekalongan-grid.json')).toBe(false)
    expect(g.ubin ?? null).toBeNull()
    expect(deretMemuatDi(g, [109.6902, -6.89076])).toBe(true)
  })
})
