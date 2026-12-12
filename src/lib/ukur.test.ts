import { describe, expect, it } from 'vitest'
import { berpotongan, cincinBangunan, diDalam, luasM2, sisiM } from './ukur'
import type { Position } from './types'

// persegi 10 x 10 m di Pekalongan (lintang -6.88)
const LAT = -6.88
const dLat = 10 / 111_195
const dLon = 10 / (111_195 * Math.cos((LAT * Math.PI) / 180))
const persegi: Position[] = [
  [109.67, LAT],
  [109.67 + dLon, LAT],
  [109.67 + dLon, LAT + dLat],
  [109.67, LAT + dLat],
]

describe('ukur luas rumah', () => {
  it('luas persegi 10 x 10 m sekitar 100 m², dengan atau tanpa titik penutup', () => {
    expect(luasM2(persegi)).toBeCloseTo(100, 0)
    expect(luasM2([...persegi, persegi[0]!])).toBeCloseTo(100, 0)
    // arah putaran tidak berpengaruh
    expect(luasM2([...persegi].reverse())).toBeCloseTo(100, 0)
  })

  it('kurang dari tiga sudut: luas 0', () => {
    expect(luasM2([])).toBe(0)
    expect(luasM2(persegi.slice(0, 2))).toBe(0)
  })

  it('panjang sisi dan keliling', () => {
    const s = sisiM(persegi)
    expect(s).toHaveLength(4)
    for (const v of s) expect(v).toBeCloseTo(10, 1)
    // garis terbuka (dua sudut): satu sisi
    expect(sisiM(persegi.slice(0, 2))).toHaveLength(1)
  })

  it('bentuk dasi kupu-kupu ditandai berpotongan, persegi tidak', () => {
    expect(berpotongan(persegi)).toBe(false)
    const dasi: Position[] = [persegi[0]!, persegi[2]!, persegi[1]!, persegi[3]!]
    expect(berpotongan(dasi)).toBe(true)
  })

  it('bentuk bangunan: Polygon dan bagian terluas MultiPolygon, titik penutup dibuang', () => {
    const tutup = [...persegi, persegi[0]!]
    expect(cincinBangunan({ type: 'Polygon', coordinates: [tutup] })).toHaveLength(4)
    const kecil = persegi.map(([x, y]): Position => [x + 0.001, y + (y - LAT) * -0.5])
    const multi = cincinBangunan({ type: 'MultiPolygon', coordinates: [[[...kecil, kecil[0]!]], [tutup]] })
    expect(luasM2(multi!)).toBeCloseTo(100, 0)
    expect(cincinBangunan({ type: 'Point', coordinates: [1, 2] })).toBeNull()
    expect(cincinBangunan(null)).toBeNull()
  })

  it('MultiPolygon gabungan peta dasar: yang dipilih bagian yang diketuk, bukan yang terluas', () => {
    const tutup = [...persegi, persegi[0]!]
    // rumah kecil 10 x 5 m sekitar 0,001 derajat (±110 m) di timur rumah besar
    const kecil = persegi.map(([x, y]): Position => [x + 0.001, LAT + (y - LAT) / 2])
    const multi = { type: 'MultiPolygon', coordinates: [[tutup], [[...kecil, kecil[0]!]]] }
    const ketuk: Position = [109.67 + 0.001 + dLon / 2, LAT + dLat / 4]
    expect(diDalam(ketuk, kecil)).toBe(true)
    expect(luasM2(cincinBangunan(multi, ketuk)!)).toBeCloseTo(50, 0)
    // ketuk di luar semua bagian: tidak ada bentuk
    expect(cincinBangunan(multi, [109.5, LAT])).toBeNull()
  })
})
