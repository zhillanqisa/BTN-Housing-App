import { describe, expect, it } from 'vitest'
import { DEKOR_3D } from './config'
import {
  acak,
  bingkai,
  keLngLat,
  keLokal,
  langkahMobil,
  poseMobil,
  sebarMobil,
  siapkanLingkungan,
  susunJaringan,
  susunLampu,
  susunPohon,
  type BahanDekor,
  type BidangDasar,
  type GarisDasar,
} from './dekor3d'
import type { Position } from './types'

const PUSAT: Position = [110.41, -6.96]
const B = bingkai(PUSAT)
const ll = (x: number, y: number) => keLngLat(B, x, y)
const garis = (kelas: string, ...titik: [number, number][]): GarisDasar => ({ kelas, titik: titik.map(([x, y]) => ll(x, y)) })
const kotak = (kelas: string, x0: number, y0: number, x1: number, y1: number): BidangDasar => ({
  kelas,
  cincin: [[ll(x0, y0), ll(x1, y0), ll(x1, y1), ll(x0, y1), ll(x0, y0)]],
})
const di = (x: number, y: number, k: [number, number, number, number]) => x >= k[0] && x <= k[2] && y >= k[1] && y <= k[3]

// Jalan utama timur-barat lewat pusat, jalan kecil utara-selatan di x = 100, rel di y = −200, dua bangunan,
// satu lapangan rumput, satu kolam (dalam meter dari pusat).
const BANGUNAN: [number, number, number, number][] = [
  [20, 6, 60, 40],
  [-80, -40, -40, -6],
]
const RUMPUT: [number, number, number, number] = [-300, 100, -200, 200]
const KOLAM: [number, number, number, number] = [200, -150, 300, -60]
const bahanUji = (): BahanDekor => ({
  jalan: [garis('primary', [-500, 0], [-100, 0], [100, 0], [500, 0]), garis('minor', [100, -400], [100, 0], [100, 400]), garis('rail', [-500, -200], [500, -200])],
  bangunan: BANGUNAN.map((k) => kotak('', ...k)),
  hijau: [kotak('grass', ...RUMPUT)],
  air: [kotak('pond', ...KOLAM)],
})

describe('bingkai lokal', () => {
  it('bolak-balik lokal ↔ lng/lat dan berskala meter', () => {
    const [x, y] = keLokal(B, ...(ll(123.4, -56.7) as [number, number]))
    expect(x).toBeCloseTo(123.4, 6)
    expect(y).toBeCloseTo(-56.7, 6)
    const timur = ll(100, 0)
    const mPerDerajat = 111319.49 * Math.cos((PUSAT[1] * Math.PI) / 180)
    expect((timur[0] - PUSAT[0]) * mPerDerajat).toBeCloseTo(100, 1)
    expect(ll(0, 100)[1]).toBeGreaterThan(PUSAT[1])
  })
})

describe('acak', () => {
  it('tetap dan merata di [0, 1)', () => {
    expect(acak(1, 2, 3)).toBe(acak(1, 2, 3))
    expect(acak(1, 2, 3)).not.toBe(acak(1, 2, 4))
    let jumlah = 0
    for (let i = 0; i < 4000; i++) {
      const r = acak(i, 7, 9)
      expect(r).toBeGreaterThanOrEqual(0)
      expect(r).toBeLessThan(1)
      jumlah += r
    }
    expect(jumlah / 4000).toBeGreaterThan(0.47)
    expect(jumlah / 4000).toBeLessThan(0.53)
  })
})

describe('pohon', () => {
  const pohon = susunPohon(siapkanLingkungan(bahanUji(), PUSAT))

  it('tumbuh di tepi jalan (kedua sisi) dan di lapangan rumput', () => {
    expect(pohon.length).toBeGreaterThan(40)
    expect(pohon.some((p) => p.y > 0 && p.y < 10 && Math.abs(p.x) < 450)).toBe(true)
    expect(pohon.some((p) => p.y < 0 && p.y > -10 && Math.abs(p.x) < 450)).toBe(true)
    expect(pohon.filter((p) => di(p.x, p.y, RUMPUT)).length).toBeGreaterThan(5)
  })

  it('tidak di bangunan, kolam, rel, atau badan jalan, dan di dalam radius', () => {
    const setengah = (k: string) => DEKOR_3D.lebarJalanM[k]! / 2
    for (const p of pohon) {
      for (const k of BANGUNAN) expect(di(p.x, p.y, k)).toBe(false)
      expect(di(p.x, p.y, KOLAM)).toBe(false)
      expect(Math.abs(p.y)).toBeGreaterThan(setengah('primary'))
      expect(Math.abs(p.x - 100)).toBeGreaterThan(setengah('minor'))
      expect(Math.abs(p.y + 200)).toBeGreaterThan(setengah('rail'))
      expect(Math.hypot(p.x, p.y)).toBeLessThanOrEqual(DEKOR_3D.radiusM)
      expect(p.tinggi).toBeGreaterThan(4)
      expect(p.lebar).toBeGreaterThan(2)
    }
  })

  it('tidak berpindah saat disusun ulang dari pusat lain', () => {
    const pusat2 = ll(40, 25)
    const lain = susunPohon(siapkanLingkungan(bahanUji(), pusat2)).map((p) => keLokal(B, ...(keLngLat(bingkai(pusat2), p.x, p.y) as [number, number])))
    const dalamKedua = (x: number, y: number) => Math.hypot(x, y) < 450 && Math.hypot(x - 40, y - 25) < 450
    const a = pohon.filter((p) => dalamKedua(p.x, p.y))
    expect(a.length).toBeGreaterThan(20)
    for (const p of a) expect(lain.some(([x, y]) => Math.hypot(x - p.x, y - p.y) < 0.05)).toBe(true)
  })

  it('layar kecil: lebih jarang', () => {
    expect(susunPohon(siapkanLingkungan(bahanUji(), PUSAT), 0.5).length).toBeLessThan(pohon.length)
  })
})

describe('lampu jalan', () => {
  const lampu = susunLampu(siapkanLingkungan(bahanUji(), PUSAT))

  it('di kedua sisi jalan utama dan lengannya menghadap jalan', () => {
    const utama = lampu.filter((l) => Math.abs(l.y) < 10 && Math.abs(l.x) < 450 && Math.abs(l.x - 100) > 10)
    expect(utama.filter((l) => l.y > 0).length).toBeGreaterThan(3)
    expect(utama.filter((l) => l.y < 0).length).toBeGreaterThan(3)
    for (const l of utama) expect(Math.sin(l.arah) * Math.sign(l.y)).toBeLessThan(-0.99)
  })

  it('jalan kecil: satu sisi saja', () => {
    const kecil = lampu.filter((l) => Math.abs(l.x - 100) < 8 && Math.abs(l.y) > 15)
    expect(kecil.length).toBeGreaterThan(2)
    const sisi = new Set(kecil.map((l) => Math.sign(l.x - 100)))
    expect(sisi.size).toBe(1)
  })
})

describe('jaringan jalan', () => {
  it('ujung buntu dekat jalan lain (potongan ubin) disambungkan, seluruh jaringan satu komponen', () => {
    const l = siapkanLingkungan(
      { jalan: [garis('primary', [-300, 0], [300, 0]), garis('minor', [0, 200], [0, 1.2]), garis('minor', [150, -200], [150, 0])], bangunan: [], hijau: [], air: [] },
      PUSAT,
    )
    const j = susunJaringan(l)
    const hidup = j.sisi.map((s, i) => (s.mati ? -1 : j.panjangKomponen[i]!)).filter((p) => p >= 0)
    expect(Math.min(...hidup)).toBeCloseTo(Math.max(...hidup), 6)
    expect(Math.max(...hidup)).toBeCloseTo(600 + 200 + 200, 0)
  })

  it('hanya kelas jalan mobil (rel dan setapak tidak)', () => {
    const l = siapkanLingkungan({ jalan: [garis('rail', [-100, 5], [100, 5]), garis('path', [-100, 50], [100, 50]), garis('tertiary', [-100, -50], [100, -50])], bangunan: [], hijau: [], air: [] }, PUSAT)
    const j = susunJaringan(l)
    expect(j.sisi.every((s) => s.kelas === 'tertiary')).toBe(true)
  })
})

describe('mobil', () => {
  const kotakJalan = siapkanLingkungan({ jalan: [garis('primary', [-200, -200], [200, -200], [200, 200], [-200, 200], [-200, -200])], bangunan: [], hijau: [], air: [] }, PUSAT)
  const j = susunJaringan(kotakJalan)

  it('jumlah mengikuti panjang jalan dan dibatasi maks', () => {
    const m = sebarMobil(j)
    expect(m.length).toBe(Math.round(1600 / DEKOR_3D.mobil.meterPerMobil.primary!))
    expect(m.length).toBeLessThanOrEqual(DEKOR_3D.mobil.maks)
  })

  it('berjalan di lajur kiri (lalu lintas Indonesia)', () => {
    const lajur = DEKOR_3D.mobil.lajurM.primary!
    for (const m of sebarMobil(j)) {
      const s = j.sisi[m.e]!
      if (m.s < 6 || m.s > s.panjang - 6) continue
      const awal = m.maju ? s.a : s.b
      const [dx, dy] = m.maju ? [s.ux, s.uy] : [-s.ux, -s.uy]
      const p = poseMobil(m, j)
      expect(dx * (p.y - j.y[awal]!) - dy * (p.x - j.x[awal]!)).toBeCloseTo(lajur, 6)
      expect(Math.cos(p.arah - Math.atan2(dy, dx))).toBeCloseTo(1, 6)
    }
  })

  it('bergerak mulus, termasuk di belokan, tanpa lompatan', () => {
    const mobil = sebarMobil(j)
    const dt = 0.05
    const vMaks = DEKOR_3D.mobil.lajuMps.primary! * 1.15
    let lompatMaks = 0
    let sebelum = mobil.map((m) => poseMobil(m, j))
    for (let k = 0; k < 1200; k++) {
      for (const m of mobil) langkahMobil(m, j, dt)
      const kini = mobil.map((m) => poseMobil(m, j))
      kini.forEach((p, i) => (lompatMaks = Math.max(lompatMaks, Math.hypot(p.x - sebelum[i]!.x, p.y - sebelum[i]!.y))))
      sebelum = kini
    }
    expect(lompatMaks).toBeLessThan(vMaks * dt * 1.1 + 0.02)
    expect(mobil.every((m) => m.langkah >= 1)).toBe(true)
  })

  it('tetap di dalam radius: berbalik mulus di ujung jalan', () => {
    const panjang = siapkanLingkungan(
      { jalan: [garis('secondary', ...Array.from({ length: 21 }, (_, i) => [-1000 + i * 100, 0] as [number, number]))], bangunan: [], hijau: [], air: [] },
      PUSAT,
    )
    const jj = susunJaringan(panjang)
    const mobil = sebarMobil(jj)
    expect(mobil.length).toBeGreaterThan(0)
    let lompatMaks = 0
    let sebelum = mobil.map((m) => poseMobil(m, jj))
    for (let k = 0; k < 4000; k++) {
      for (const m of mobil) langkahMobil(m, jj, 0.05)
      const kini = mobil.map((m) => poseMobil(m, jj))
      kini.forEach((p, i) => {
        expect(Math.hypot(p.x, p.y)).toBeLessThan(DEKOR_3D.radiusM + 5)
        lompatMaks = Math.max(lompatMaks, Math.hypot(p.x - sebelum[i]!.x, p.y - sebelum[i]!.y))
      })
      sebelum = kini
    }
    expect(lompatMaks).toBeLessThan(DEKOR_3D.mobil.lajuMps.secondary! * 1.15 * 0.05 * 1.1 + 0.02)
  })
})
