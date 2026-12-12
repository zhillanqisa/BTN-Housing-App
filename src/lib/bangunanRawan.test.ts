// Tes mode "Bangunan rawan": tinggi bangunan dari perkiraan turun di tempatnya berdiri.
import { describe, expect, it } from 'vitest'
import { batasUbin, geojsonRawan, susunBangunanRawan, tinggiRawanM, ubinDekat, ukurCincin } from './bangunanRawan'
import { BANGUNAN_RAWAN } from './config'
import { susunGrid, type Grid, type KepalaGrid } from './grid'
import type { Position } from './types'

const X = -32768
const L = -32767
const SEL = 0.0008 // sekitar 88 m
const N = 21

/** Grid 21 x 21 di sekitar (110, -7): 5 cm/th di barat (kolom < 10), 9 cm/th di timur, kosong di baris 18 ke bawah. */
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

/** Bangunan persegi (sisi dalam meter) berpusat di c, cincin tertutup. */
function kotak(c: Position, sisiM: number): Position[][] {
  const dx = sisiM / 2 / (111_320 * Math.cos((c[1] * Math.PI) / 180))
  const dy = sisiM / 2 / 111_320
  return [[
    [c[0] - dx, c[1] - dy],
    [c[0] + dx, c[1] - dy],
    [c[0] + dx, c[1] + dy],
    [c[0] - dx, c[1] + dy],
    [c[0] - dx, c[1] - dy],
  ]]
}

describe('ukur cincin', () => {
  it('luas dan titik berat persegi panjang', () => {
    const c: Position = [110.01, -7.005]
    const dx = 10 / (111_320 * Math.cos((c[1] * Math.PI) / 180))
    const dy = 5 / 111_320
    const r: Position[] = [[c[0] - dx, c[1] - dy], [c[0] + dx, c[1] - dy], [c[0] + dx, c[1] + dy], [c[0] - dx, c[1] + dy], [c[0] - dx, c[1] - dy]]
    const u = ukurCincin(r)
    expect(u.luasM2).toBeCloseTo(200, 0)
    expect(u.pusat[0]).toBeCloseTo(c[0], 7)
    expect(u.pusat[1]).toBeCloseTo(c[1], 7)
  })
  it('arah putaran tidak mengubah hasil', () => {
    const r = kotak([110.01, -7.005], 12)[0]!
    const a = ukurCincin(r)
    const b = ukurCincin([...r].reverse())
    expect(b.luasM2).toBeCloseTo(a.luasM2, 6)
    expect(b.pusat[0]).toBeCloseTo(a.pusat[0], 9)
  })
})

describe('tinggi bangunan rawan', () => {
  it('naik searah perkiraan turun, mulai dari tinggi dasar', () => {
    expect(tinggiRawanM(0)).toBe(BANGUNAN_RAWAN.dasarM)
    expect(tinggiRawanM(-20)).toBe(BANGUNAN_RAWAN.dasarM)
    expect(tinggiRawanM(100)).toBeCloseTo(BANGUNAN_RAWAN.dasarM + 100 * BANGUNAN_RAWAN.mPerCm, 9)
    expect(tinggiRawanM(140)).toBeGreaterThan(tinggiRawanM(80))
  })

  it('bangunan di tempat yang lebih cepat turun digambar lebih tinggi', () => {
    const g = gridUji()
    const pusat = tengah(10, 8)
    const hasil = susunBangunanRawan(g, [kotak(tengah(3, 5), 12), kotak(tengah(16, 5), 12)], pusat, 15, 1100)
    expect(hasil).toHaveLength(2)
    const [barat, timur] = hasil[0]!.pusat[0] < hasil[1]!.pusat[0] ? [hasil[0]!, hasil[1]!] : [hasil[1]!, hasil[0]!]
    expect(barat.memadai && timur.memadai).toBe(true)
    expect(barat.laju).toBeCloseTo(5, 6)
    expect(timur.laju).toBeCloseTo(9, 6)
    expect(barat.turunCm).toBeCloseTo(75, 4)
    expect(timur.turunCm).toBeCloseTo(135, 4)
    expect(barat.tinggiM).toBeCloseTo(tinggiRawanM(75), 4)
    expect(timur.tinggiM).toBeGreaterThan(barat.tinggiM)
  })

  it('tenor lebih panjang membuat bangunan lebih tinggi', () => {
    const g = gridUji()
    const b = [kotak(tengah(5, 5), 12)]
    const pendek = susunBangunanRawan(g, b, tengah(10, 8), 10, 1100)[0]!
    const panjang = susunBangunanRawan(g, b, tengah(10, 8), 20, 1100)[0]!
    expect(panjang.tinggiM).toBeGreaterThan(pendek.tinggiM)
  })

  it('data tidak memadai: rendah, laju 0, ditandai', () => {
    const g = gridUji()
    const [b] = susunBangunanRawan(g, [kotak(tengah(10, 20), 12)], tengah(10, 8), 15, 1100)
    expect(b!.memadai).toBe(false)
    expect(b!.laju).toBe(0)
    expect(b!.turunCm).toBe(0)
    expect(b!.tinggiM).toBe(BANGUNAN_RAWAN.tinggiTanpaDataM)
  })

  it('membuang bangunan di luar radius, kembar, terlalu kecil, dan cincin rusak', () => {
    const g = gridUji()
    const a = kotak(tengah(4, 4), 12)
    const hasil = susunBangunanRawan(
      g,
      [a, a.map((r) => r.map((p) => [...p] as Position)), kotak([109.97, -7.0], 12), kotak(tengah(6, 6), 1.5), [[[110, -7]]]],
      tengah(10, 8),
      15,
      1100,
    )
    expect(hasil).toHaveLength(1)
  })

  it('tetap mulus di batas dua piksel: tidak melompat penuh dari 5 ke 9 cm/th', () => {
    const g = gridUji()
    // dua bangunan berjarak 10 m di kiri dan kanan batas kolom 9 | 10
    const x = 110 + 10 * SEL
    const y = -7 - 5.5 * SEL
    const d = 5 / (111_320 * Math.cos((y * Math.PI) / 180))
    const [p, q] = susunBangunanRawan(g, [kotak([x - d, y], 6), kotak([x + d, y], 6)], tengah(10, 8), 15, 1100)
    expect(Math.abs(p!.laju - q!.laju)).toBeLessThan(1.5)
  })
})

describe('ubin di sekitar titik', () => {
  it('batas ubin z14 yang memuat Tanah Mas', () => {
    const [b, s, t, u] = batasUbin(14, 13216, 8509)
    const p: Position = [110.41042, -6.96415]
    expect(p[0]).toBeGreaterThanOrEqual(b)
    expect(p[0]).toBeLessThan(t)
    expect(p[1]).toBeGreaterThanOrEqual(s)
    expect(p[1]).toBeLessThan(u)
    expect(t - b).toBeCloseTo(360 / 2 ** 14, 9)
  })
  it('ubin tetangga dalam radius ikut, ubin jauh dilewati', () => {
    const p: Position = [110.41042, -6.96415]
    expect(ubinDekat(14, 13216, 8509, p, 600)).toBe(true)
    // titik di sekitar 240 m dari tepi timur ubinnya: ubin timur ikut
    expect(ubinDekat(14, 13217, 8509, p, 600)).toBe(true)
    expect(ubinDekat(14, 13221, 8509, p, 600)).toBe(false)
    expect(ubinDekat(14, 13216, 8504, p, 600)).toBe(false)
  })
})

describe('GeoJSON bangunan rawan', () => {
  it('properti laju, turun, tinggi, memadai untuk ekspresi warna peta', () => {
    const g = gridUji()
    const fc = geojsonRawan(susunBangunanRawan(g, [kotak(tengah(16, 5), 12), kotak(tengah(10, 20), 12)], tengah(10, 8), 15, 1100))
    expect(fc.type).toBe('FeatureCollection')
    expect(fc.features).toHaveLength(2)
    const ada = fc.features.find((f) => f.properties.memadai)!
    expect(ada.properties.laju).toBeCloseTo(9, 2)
    expect(ada.properties.turun).toBe(135)
    expect(ada.properties.tinggi).toBeCloseTo(tinggiRawanM(135), 1)
    expect(ada.geometry.type).toBe('Polygon')
    expect(ada.geometry.coordinates[0]).toHaveLength(5)
  })
})
