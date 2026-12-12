import { describe, expect, it } from 'vitest'
import { bacaInt16, pasangAir, susunGrid, validasiKepala } from './grid'
import { bacaGarisAir, geojsonAir, ruasDekat, sebaranAir } from './jaringan'
import type { Position } from './types'

const PUSAT: Position = [109.67, -6.88]
const mPerDerajatLon = 111_195 * Math.cos((PUSAT[1] * Math.PI) / 180)
/** titik `timur` m dan `utara` m dari pusat */
const geser = (timur: number, utara: number): Position => [PUSAT[0] + timur / mPerDerajatLon, PUSAT[1] + utara / 111_195]

describe('garis jaringan air', () => {
  it('membaca LineString dan MultiLineString; pipa utama diurutkan terakhir', () => {
    const r = bacaGarisAir({
      type: 'FeatureCollection',
      features: [
        { type: 'Feature', properties: { jenis: 'transmisi' }, geometry: { type: 'LineString', coordinates: [[0, 0], [1, 1]] } },
        { type: 'Feature', properties: { jenis: 'distribusi' }, geometry: { type: 'MultiLineString', coordinates: [[[0, 0], [1, 0]], [[2, 2]]] } },
        { type: 'Feature', properties: {}, geometry: null },
      ],
    })!
    expect(r.map((x) => x.jenis)).toEqual(['distribusi', 'transmisi'])
    // garis satu titik dibuang
    expect(r[0]!.garis).toHaveLength(1)
    expect(geojsonAir(r).features).toHaveLength(2)
    expect(bacaGarisAir({ type: 'Feature' })).toBeNull()
    expect(bacaGarisAir({ type: 'FeatureCollection', features: [] })).toBeNull()
  })

  it('ruas di sekitar titik dipotong ke kotak radius, ruas jauh dilewati', () => {
    const ruas = [
      // melintang dari barat ke timur sejauh 1 km, lewat 50 m di utara titik
      { jenis: 'distribusi' as const, garis: [[geser(-1000, 50), geser(1000, 50)]] },
      // jauh di timur
      { jenis: 'transmisi' as const, garis: [[geser(2000, 0), geser(2000, 300), geser(2100, 300)]] },
    ]
    const d = ruasDekat(ruas, PUSAT, 250)
    expect(d).toHaveLength(1)
    const [a, b] = d[0]!.titik
    expect(a![0]).toBeCloseTo(-250, 0)
    expect(b![0]).toBeCloseTo(250, 0)
    expect(a![1]).toBeCloseTo(50, 0)
    expect(ruasDekat(null, PUSAT, 250)).toEqual([])
  })

  it('garis bertitik banyak yang keluar-masuk kotak dipecah jadi potongan', () => {
    const g = [geser(-100, -400), geser(-100, 0), geser(-100, 400), geser(100, 400), geser(100, 0)]
    const d = ruasDekat([{ jenis: 'distribusi', garis: [g] }], PUSAT, 250)
    expect(d).toHaveLength(2)
    for (const r of d) for (const [x, y] of r.titik) expect(Math.max(Math.abs(x), Math.abs(y))).toBeLessThanOrEqual(250.001)
  })
})

describe('file jaringan air Pekalongan', async () => {
  const modul = 'node:fs'
  const fs = (await import(/* @vite-ignore */ modul)) as { readFileSync: (p: string, enc?: string) => Uint8Array & string }
  const bin = (nama: string) => {
    const b = fs.readFileSync(`public/data/${nama}`)
    return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer
  }
  const kepala = validasiKepala(JSON.parse(fs.readFileSync('public/data/pekalongan-grid.json', 'utf8')))!
  const grid = susunGrid(kepala, bacaInt16(bin(kepala.berkas.laju)), bacaInt16(bin(kepala.berkas.sigma)), null)!

  it('kepala menunjuk berkas garis yang ada dan terbaca', () => {
    expect(kepala.berkas.airGaris).toBe('pekalongan-air-minum.geojson')
    const r = bacaGarisAir(JSON.parse(fs.readFileSync(`public/data/${kepala.berkas.airGaris}`, 'utf8')))!
    expect(r.map((x) => x.jenis)).toEqual(['distribusi', 'transmisi'])
  })

  it('sebaran sama dengan ringkasan pipeline: 498 sel tanpa jaringan, 91% dalam jangkauan', () => {
    expect(pasangAir(grid, new Uint8Array(bin(kepala.berkas.air!)))).toBe(true)
    const s = sebaranAir(grid, 4)!
    expect(s.nCepat).toBe(5531)
    expect(s.nTanpa).toBe(498)
    expect(s.persenDalam).toBe(91)
    expect(s.km2Tanpa).toBeCloseTo(3.2, 1)
  })

  it('kepala tanpa lapis air tidak menerima airGaris', () => {
    const mentah = JSON.parse(fs.readFileSync('public/data/pekalongan-grid.json', 'utf8')) as Record<string, unknown>
    const tanpaAir = { ...mentah, air: undefined }
    expect(validasiKepala(tanpaAir)!.berkas.airGaris).toBeUndefined()
    const jahat = { ...mentah, berkas: { ...(mentah.berkas as object), airGaris: '../x.geojson' } }
    expect(validasiKepala(jahat)!.berkas.airGaris).toBeUndefined()
  })
})
