// Tes simulasi turun tanah 3D: permukaan halus dari piksel grid, ubin DEM terrarium, dan fase animasi.
import { describe, expect, it } from 'vitest'
import { SIMULASI_TANAH } from './config'
import { susunGrid, type Grid, type KepalaGrid } from './grid'
import { bobotTepi, elevasiDi, faseSimulasi, isiUbinTerrarium, jarakM, kedalamanM, kodeTerrarium, lajuHalus, lingkaranSim, susunMedan } from './tema3d'
import type { Position } from './types'

const X = -32768
const L = -32767
const SEL = 0.0008 // sekitar 88 m
const N = 21

/** Grid 21 x 21 di sekitar (110, -7). Nilai dalam 0,01 cm/tahun: 5 cm/th di barat, 9 cm/th di timur,
 *  pita kosong di baris 18 ke bawah. */
function gridUji(): Grid {
  const kepala: KepalaGrid = {
    versi: 1, jenis: 'uji', dibuat: '2026-01-01', bbox: [110, -7 - N * SEL, 110 + N * SEL, -7], nx: N, ny: N, ukuranSelM: 88,
    nodata: X, luar: L, skalaLaju: 0.01, skalaDeret: 0.1, epoch: [2020, 2021], nValid: 0,
    berkas: { laju: 'a.bin', sigma: 'b.bin', deret: 'c.bin' },
  }
  const laju = new Int16Array(N * N)
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) laju[r * N + c] = r >= 18 ? X : c < 10 ? 500 : 900
  const g = susunGrid(kepala, laju, laju.map((v) => (v === X ? v : 30)))
  if (!g) throw new Error('grid uji harus sah')
  return g
}
const tengah = (col: number, row: number): Position => [110 + (col + 0.5) * SEL, -7 - (row + 0.5) * SEL]

/** Ubin web mercator yang memuat titik p pada zoom z. */
function ubinDi(p: Position, z: number): [number, number] {
  const n = 2 ** z
  const x = Math.floor(((p[0] + 180) / 360) * n)
  const lat = (p[1] * Math.PI) / 180
  const y = Math.floor(((1 - Math.log(Math.tan(lat) + 1 / Math.cos(lat)) / Math.PI) / 2) * n)
  return [x, y]
}
const elevasiPiksel = (px: Uint8ClampedArray, k: number) => px[k * 4]! * 256 + px[k * 4 + 1]! + px[k * 4 + 2]! / 256 - 32768

describe('kedalaman dan tepi', () => {
  it('kedalaman dilebih-lebihkan dan dibatasi', () => {
    expect(kedalamanM(0)).toBe(0)
    expect(kedalamanM(100)).toBeCloseTo(SIMULASI_TANAH.skalaTegak)
    expect(kedalamanM(150)).toBeGreaterThan(kedalamanM(60))
    expect(kedalamanM(100_000)).toBe(SIMULASI_TANAH.maksDalamM)
    expect(kedalamanM(-20)).toBe(0)
    expect(kedalamanM(null)).toBe(0)
  })

  it('bobot tepi 1 di dalam, meluruh mulus ke 0 di tepi', () => {
    const R = 400
    expect(bobotTepi(0, R)).toBe(1)
    expect(bobotTepi(SIMULASI_TANAH.tepiMulai * R, R)).toBe(1)
    expect(bobotTepi(R, R)).toBe(0)
    const tengahTepi = bobotTepi(((1 + SIMULASI_TANAH.tepiMulai) / 2) * R, R)
    expect(tengahTepi).toBeGreaterThan(0.4)
    expect(tengahTepi).toBeLessThan(0.6)
  })
})

describe('lajuHalus', () => {
  const g = gridUji()
  it('sama dengan piksel di tengah wilayah seragam, bergradasi di perbatasan', () => {
    expect(lajuHalus(g, tengah(3, 5))).toBeCloseTo(5, 5)
    expect(lajuHalus(g, tengah(17, 5))).toBeCloseTo(9, 5)
    const batas = lajuHalus(g, [110 + 10 * SEL, -7 - 5.5 * SEL])
    expect(batas).toBeGreaterThan(6)
    expect(batas).toBeLessThan(8)
  })
  it('meluruh ke 0 di wilayah tanpa data', () => {
    expect(lajuHalus(g, tengah(5, 20))).toBe(0)
    expect(lajuHalus(g, [111, -6])).toBe(0)
  })
})

describe('medan dan ubin DEM', () => {
  const g = gridUji()
  const pusat = tengah(10, 8)
  const m = susunMedan(g, pusat, 15)

  it('permukaan turun di tengah, nol di tepi dan di luar medan', () => {
    const diPusat = elevasiDi(m, pusat[0], pusat[1])
    expect(diPusat).toBeLessThan(-kedalamanM(5 * 15) * 0.9)
    expect(diPusat).toBeGreaterThan(-kedalamanM(9 * 15) * 1.01)
    // bagian timur (9 cm/th) lebih dalam dari barat (5 cm/th)
    const dx = (SIMULASI_TANAH.radiusM * 0.3) / (111_320 * Math.cos((7 * Math.PI) / 180))
    expect(elevasiDi(m, pusat[0] + dx, pusat[1])).toBeLessThan(elevasiDi(m, pusat[0] - dx, pusat[1]))
    expect(elevasiDi(m, m.bbox[0], m.bbox[3])).toBe(0)
    expect(elevasiDi(m, pusat[0] + 1, pusat[1])).toBe(0)
  })

  it('mulus: tidak ada lompatan antarpiksel', () => {
    let maksBeda = 0
    let sebelum = elevasiDi(m, m.bbox[0], pusat[1])
    for (let k = 1; k <= 400; k++) {
      const e = elevasiDi(m, m.bbox[0] + ((m.bbox[2] - m.bbox[0]) * k) / 400, pusat[1])
      maksBeda = Math.max(maksBeda, Math.abs(e - sebelum))
      sebelum = e
    }
    // langkah sekitar 2,4 m: beda elevasi kecil di tiap langkah (permukaan berkotak akan melompat
    // puluhan meter di batas piksel 5 ke 9 cm/th)
    expect(maksBeda).toBeLessThan(kedalamanM(9 * 15) * 0.02)
  })

  it('kode terrarium bolak-balik', () => {
    for (const e of [0, -0.5, -12.34, -60, 3.7]) {
      const [r, gg, b] = kodeTerrarium(e)
      expect(r * 256 + gg + b / 256 - 32768).toBeCloseTo(e, 1)
    }
  })

  it('ubin di titik turun memuat elevasi negatif; ubin jauh datar', () => {
    const z = 15
    const [x, y] = ubinDi(pusat, z)
    const px = isiUbinTerrarium(m, z, x, y)
    let min = 0
    for (let k = 0; k < 256 * 256; k++) min = Math.min(min, elevasiPiksel(px, k))
    expect(min).toBeLessThan(-kedalamanM(5 * 15) * 0.8)
    expect(px[3]).toBe(255)
    const jauh = isiUbinTerrarium(m, z, x + 40, y)
    expect([jauh[0], jauh[1], jauh[2]]).toEqual(kodeTerrarium(0))
    const kosong = isiUbinTerrarium(null, z, x, y)
    expect(elevasiPiksel(kosong, 1000)).toBe(0)
  })

  it('lingkaran batas tertutup dengan jari-jari benar', () => {
    const c = lingkaranSim(pusat, 400)
    expect(c[0]).toEqual(c[c.length - 1])
    expect(jarakM(pusat, c[10]!)).toBeCloseTo(400, -1)
  })
})

describe('animasi', () => {
  it('jeda, lalu tanah turun linier sepanjang tenor', () => {
    const { jedaMs, turunMs } = SIMULASI_TANAH
    expect(faseSimulasi(0)).toEqual({ f: 0, selesai: false })
    expect(faseSimulasi(jedaMs).f).toBe(0)
    expect(faseSimulasi(jedaMs + turunMs / 2).f).toBeCloseTo(0.5)
    expect(faseSimulasi(jedaMs + turunMs)).toEqual({ f: 1, selesai: true })
  })
})
