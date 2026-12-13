// Tes Rencana Adaptasi Tenor: jadwal peninggian (A1) dan tanda tren (A2).
import { describe, expect, it } from 'vitest'
import ringkasanMentah from '../../public/data/ringkasan-wilayah.json?raw'
import sumberPaparan from '../components/PaparanAirTanah.tsx?raw'
import sumberKomponen from '../components/RencanaAdaptasi.tsx?raw'
import { kalimatAir, kalimatPenyebab, SARAN_WARGA, TANYA_PENGEMBANG } from './airtanah'
import sumberAirTanah from './airtanah.ts?raw'
import { ADAPTASI_TINGGI_CM, PAROH_TRIWULAN, TREN_AMBANG_CM } from './config'
import { airDi, pasangAir, pasangDeret, statistikTitik, susunGrid, validasiKepala, type KepalaGrid } from './grid'
import type { LapisKonteks } from './konteks'
import { kalimatUji, type BarisRingkasan } from './ringkasan'
import sumberRingkasan from './ringkasan.ts?raw'
import { ringkasanAdaptasi } from './adaptasi'
import { biayaAdaptasi, kalimatAdaptasi, rencanaAdaptasi, teksJumlahPeninggian, teksRupiah } from './risk'
import { useApp } from './store'
import sumberTren from './tren.ts?raw'
import { arahTren, hitungTren, kalimatTren, kemiringan, lajuParoh, rincianTren, trenMedian } from './tren'

/** 28 epoch triwulan seperti data olahan: 2020,125 sampai 2026,875. */
const EPOCH = Array.from({ length: 28 }, (_, i) => 2020.125 + i * 0.25)

/** Deret cm (negatif = turun): laju a cm/tahun di 14 epoch pertama, b cm/tahun sesudahnya. */
function deretDua(a: number, b: number, epoch = EPOCH): [number, number][] {
  let y = 0
  return epoch.map((t, i) => {
    if (i > 0) y -= (i < PAROH_TRIWULAN ? a : b) * (t - epoch[i - 1]!)
    return [t, y]
  })
}

describe('Rencana Adaptasi: jadwal peninggian', () => {
  it('Terboyo Wetan 9,1 ± 0,4 cm/th, tenor 20, peninggian 40 cm: sekitar 5 kali, tiap 4 tahun', () => {
    const r = rencanaAdaptasi(9.1, 0.4, 20, 40)
    expect(r.lajuJadwal).toBeCloseTo(9.5, 6)
    expect(r.turun).toBeCloseTo(190, 6)
    expect(r.kali).toBe(5)
    expect(r.selangTahun).toBeCloseTo(4.21, 2)
    expect(r.pakaiLajuAkhir).toBe(false)
    expect(teksJumlahPeninggian(r)).toBe('5 kali, kira-kira tiap 4 tahun')
    expect(kalimatAdaptasi(r)).toBe(
      'Jika tren bertahan, tanah di titik ini turun sampai sekitar 190 cm. Dengan peninggian ±40 cm sekali jalan, rumah perlu ditinggikan sekitar 5 kali, kira-kira tiap 4 tahun.',
    )
  })

  it('jadwal ikut tenor', () => {
    expect(rencanaAdaptasi(9.1, 0.4, 10, 40)).toMatchObject({ kali: 2 }) // 95 cm
    expect(rencanaAdaptasi(9.1, 0.4, 15, 40)).toMatchObject({ kali: 4 }) // 142,5 cm
    expect(rencanaAdaptasi(9.1, 0.4, 20, 40).turun).toBeCloseTo(190, 6)
  })

  it('jadwal ikut tinggi sekali peninggian', () => {
    const r = rencanaAdaptasi(9.1, 0.4, 20, 50) // 190 / 50 = 3,8
    expect(r.kali).toBe(4)
    expect(teksJumlahPeninggian(r)).toBe('4 kali, kira-kira tiap 5 tahun')
    // isian tidak sah: pakai bawaan
    expect(rencanaAdaptasi(9.1, 0.4, 20, 0).tinggiCm).toBe(ADAPTASI_TINGGI_CM)
    expect(rencanaAdaptasi(9.1, 0.4, 20, Number.NaN).tinggiCm).toBe(ADAPTASI_TINGGI_CM)
  })

  it('penurunan belum mencapai satu kali peninggian: 0 kali', () => {
    const r = rencanaAdaptasi(1, 0.5, 20, 40) // 30 cm
    expect(r.kali).toBe(0)
    expect(teksJumlahPeninggian(r)).toBe('')
    expect(kalimatAdaptasi(r)).toContain('belum mencapai satu kali peninggian ±40 cm')
  })

  it('tepat satu kali tinggi peninggian dihitung 1 kali', () => {
    const r = rencanaAdaptasi(1.5, 0.5, 20, 40) // 40 cm
    expect(r.kali).toBe(1)
    expect(teksJumlahPeninggian(r)).toBe('1 kali, kira-kira pada tahun ke-20')
  })

  it('laju nol atau naik: tidak ada peninggian', () => {
    expect(rencanaAdaptasi(-0.5, 0.3, 20, 40)).toMatchObject({ kali: 0, turun: 0, selangTahun: null })
    expect(rencanaAdaptasi(0, 3, 20, 40)).toMatchObject({ kali: 0, turun: 0, selangTahun: null })
  })

  it('tren mempercepat: jadwal memakai laju paruh akhir bila lebih tinggi', () => {
    const r = rencanaAdaptasi(9.1, 0.4, 20, 40, { arah: 'mempercepat', lajuAkhir: 11 })
    expect(r.lajuJadwal).toBeCloseTo(11.4, 6)
    expect(r.pakaiLajuAkhir).toBe(true)
    expect(r.kali).toBe(6) // 228 / 40 = 5,7
    // laju akhir lebih rendah dari laju seluruh periode: tetap batas atas
    expect(rencanaAdaptasi(9.1, 0.4, 20, 40, { arah: 'mempercepat', lajuAkhir: 8 })).toMatchObject({ pakaiLajuAkhir: false, kali: 5 })
  })

  it('tren melambat atau tetap tidak mengubah jadwal', () => {
    expect(rencanaAdaptasi(9.1, 0.4, 20, 40, { arah: 'melambat', lajuAkhir: 5 }).lajuJadwal).toBeCloseTo(9.5, 6)
    expect(rencanaAdaptasi(9.1, 0.4, 20, 40, { arah: 'tetap', lajuAkhir: 20 }).lajuJadwal).toBeCloseTo(9.5, 6)
  })

  it('kawasan: kalimat menyebut kawasan, bukan titik', () => {
    expect(kalimatAdaptasi(rencanaAdaptasi(9.1, 0.4, 20, 40), false)).toContain('tanah di kawasan ini')
  })
})

describe('Rencana Adaptasi: perkiraan biaya', () => {
  it('harga kosong: tidak ada angka rupiah', () => {
    expect(biayaAdaptasi(5, 36, null, 20)).toBeNull()
    expect(biayaAdaptasi(5, 36, undefined, 20)).toBeNull()
    expect(biayaAdaptasi(5, 36, 0, 20)).toBeNull()
    expect(biayaAdaptasi(0, 36, 500_000, 20)).toBeNull() // tanpa peninggian tidak ada biaya
  })

  it('5 kali × 36 m² × harga per m²; per bulan = total / (tenor × 12)', () => {
    expect(biayaAdaptasi(5, 36, 500_000, 20)).toEqual({ kali: 5, luasM2: 36, hargaM2: 500_000, sekali: 18_000_000, total: 90_000_000, perBulan: 375_000 })
    expect(biayaAdaptasi(5, 36, 500_000, 15)!.perBulan).toBe(500_000)
  })

  it('dibulatkan ke ribuan rupiah', () => {
    const b = biayaAdaptasi(5, 36, 123_456, 20)!
    expect(b.sekali).toBe(4_444_000) // 4.444.416
    expect(b.total).toBe(22_222_000) // 22.222.080
    expect(b.perBulan).toBe(93_000) // 92.592
    expect(teksRupiah(18_000_000)).toBe('Rp18.000.000')
    expect(teksRupiah(92_592)).toBe('Rp93.000')
  })

  it('tidak ada harga bawaan; luas bawaan 36 m²', () => {
    expect(useApp.getState().hargaM2).toBeNull()
    expect(useApp.getState().luasLantai).toBe(36)
  })

  it('ringkasan: biaya hanya untuk versi lengkap dan bila harga diisi', () => {
    const dasar = { laju: 9.1, sigma: 0.4, tenor: 20, tinggiCm: 40, luasM2: 36, tren: null, air: null, fiturGeologi: null, titik: true }
    expect(ringkasanAdaptasi({ ...dasar, kategori: 'tinggi', hargaM2: null }).biaya).toBeNull()
    expect(ringkasanAdaptasi({ ...dasar, kategori: 'tinggi', hargaM2: 500_000 }).biaya).toMatchObject({ kali: 5, total: 90_000_000, perBulan: 375_000 })
    expect(ringkasanAdaptasi({ ...dasar, kategori: 'rendah', laju: 1, hargaM2: 500_000 }).biaya).toBeNull()
    expect(ringkasanAdaptasi({ ...dasar, kategori: 'tidak-memadai', laju: null, hargaM2: 500_000 }).biaya).toBeNull()
  })
})

describe('Rencana Adaptasi: tanda tren', () => {
  it('kemiringan garis lurus', () => {
    expect(kemiringan([0, 1, 2], [0, 2, 4])).toBeCloseTo(2, 9)
    expect(kemiringan([1, 1, 1], [0, 2, 4])).toBeNull()
    expect(kemiringan([1], [0])).toBeNull()
  })

  it('ambang ±1 cm/tahun', () => {
    expect(arahTren(9, 9.2)).toBe('tetap')
    expect(arahTren(9, 10)).toBe('tetap')
    expect(arahTren(9, 7.9)).toBe('melambat')
    expect(arahTren(9, 10.1)).toBe('mempercepat')
  })

  it('deret linier sempurna: tetap, laju sama di kedua paruh', () => {
    const t = hitungTren(deretDua(5, 5))!
    expect(t.arah).toBe('tetap')
    expect(t.lajuAwal).toBeCloseTo(5, 9)
    expect(t.lajuAkhir).toBeCloseTo(5, 9)
    expect(t.periodeAwal).toEqual([2020.125, 2023.375])
    expect(t.periodeAkhir).toEqual([2023.625, 2026.875])
    expect(rincianTren(t)).toBe('Laju 2020–2023: 5,0 cm/th · Laju 2023–2026: 5,0 cm/th.')
  })

  it('kemiringan turun 2 cm/th di paruh kedua: melambat; naik: mempercepat', () => {
    expect(hitungTren(deretDua(8, 6))).toMatchObject({ arah: 'melambat' })
    expect(hitungTren(deretDua(6, 8))).toMatchObject({ arah: 'mempercepat' })
  })

  it('paruh selalu 14 triwulan, bukan separuh deret yang lebih panjang', () => {
    // 40 epoch: 14 pertama dan 14 terakhir berlaju 5, bagian tengah 15
    const ep = Array.from({ length: 40 }, (_, i) => 2016 + i * 0.25)
    let y = 0
    const deret = ep.map((t, i): [number, number] => {
      if (i > 0) y -= (i < 14 || i > 26 ? 5 : 15) * 0.25
      return [t, y]
    })
    const t = hitungTren(deret)!
    expect(t.lajuAwal).toBeCloseTo(5, 9)
    expect(t.lajuAkhir).toBeCloseTo(5, 9)
    expect(t.arah).toBe('tetap')
  })

  it('deret terlalu pendek: tidak ada tanda tren', () => {
    expect(hitungTren(deretDua(5, 5).slice(0, 6))).toBeNull()
    expect(lajuParoh([2020, 2021], [0, -5])).toBeNull()
  })

  it('median blok atas piksel', () => {
    const t = trenMedian(
      [
        { lajuAwal: 5, lajuAkhir: 5 },
        { lajuAwal: 6, lajuAkhir: 9 },
        { lajuAwal: 7, lajuAkhir: 10 },
      ],
      EPOCH,
    )!
    expect(t).toMatchObject({ lajuAwal: 6, lajuAkhir: 9, arah: 'mempercepat' })
    expect(trenMedian([], EPOCH)).toBeNull()
  })

  it('kalimat tren sesuai arah, dalam bahasa awam', () => {
    const t = hitungTren(deretDua(8, 6))!
    expect(kalimatTren(t)).toBe('Belakangan tanah di titik ini turun lebih pelan dibanding awal periode. Perkiraan di laporan ini mungkin lebih besar dari kenyataan.')
    const c = hitungTren(deretDua(6, 8))!
    expect(kalimatTren(c, { jadwalLajuAkhir: true })).toContain('sudah memakai kecepatan terbaru')
    expect(kalimatTren(c)).toContain('mungkin lebih kecil dari kenyataan')
    expect(kalimatTren(hitungTren(deretDua(5, 5))!)).toContain('hampir sama sejak 2020')
    // istilah teknis tidak dipakai di kalimat untuk pengguna
    for (const k of [kalimatTren(t), kalimatTren(c), kalimatTren(c, { jadwalLajuAkhir: true })]) expect(k).not.toMatch(/linier|proyeksi/i)
  })
})

describe('Rencana Adaptasi: tren blok di grid', () => {
  /** Grid 3 x 3, semua terukur, 28 epoch. lajuAkhir per piksel diatur; laju paruh awal 8 cm/th. */
  function gridTren(lajuAkhir: number[]) {
    const X = -32768
    const kepala: KepalaGrid = {
      versi: 1, jenis: 'uji', dibuat: '2026-01-01', bbox: [0, 0, 3, 3], nx: 3, ny: 3, ukuranSelM: 80,
      nodata: X, luar: -32767, skalaLaju: 0.01, skalaDeret: 0.1, epoch: EPOCH, nValid: 0,
      berkas: { laju: 'a.bin', sigma: 'b.bin', deret: 'c.bin' },
    }
    const laju = new Int16Array(9).fill(800)
    const g = susunGrid(kepala, laju, new Int16Array(9).fill(40))!
    const deret = new Int16Array(9 * EPOCH.length)
    lajuAkhir.forEach((b, p) => deretDua(8, b).forEach(([, cm], e) => (deret[p * EPOCH.length + e] = Math.round(cm * 10))))
    return { g, deret }
  }

  it('belum ada deret: tanda tren null', () => {
    const { g } = gridTren(Array(9).fill(8))
    expect(statistikTitik(g, [1.5, 1.5]).tren).toBeNull()
  })

  it('median atas 9 piksel', () => {
    const tetap = gridTren([8, 8, 8, 8, 8, 12, 12, 12, 12])
    pasangDeret(tetap.g, tetap.deret)
    expect(statistikTitik(tetap.g, [1.5, 1.5]).tren).toMatchObject({ arah: 'tetap' })

    const cepat = gridTren(Array(9).fill(12))
    pasangDeret(cepat.g, cepat.deret)
    const t = statistikTitik(cepat.g, [1.5, 1.5]).tren!
    expect(t.arah).toBe('mempercepat')
    expect(t.lajuAwal).toBeCloseTo(8, 6)
    expect(t.lajuAkhir).toBeCloseTo(12, 6)
  })
})

describe('Paparan & air tanah: ringkasan-wilayah.json', () => {
  const ringkasan = JSON.parse(ringkasanMentah) as { parohTriwulan: number; ambangTrenCm: number; wilayah: BarisRingkasan[] }
  const w = (id: string) => ringkasan.wilayah.find((x) => x.id === id)!.paparan!

  it('skrip ringkasan memakai paruh dan ambang tren yang sama dengan aplikasi', () => {
    expect(ringkasan.parohTriwulan).toBe(PAROH_TRIWULAN)
    expect(ringkasan.ambangTrenCm).toBe(TREN_AMBANG_CM)
  })

  it('zona perumahan turun minimal 4 cm/tahun sesuai angka pembanding', () => {
    // luas dihitung dari jumlah tepat piksel (nTinggi), bukan dari porsi yang dibulatkan dua desimal
    expect(w('semarang').zonaHunian).toMatchObject({ nama: 'Perumahan', luasMin4Km2: 28.7, persenTinggi: 19 })
    expect(w('pekalongan').zonaHunian).toMatchObject({ nama: 'Perumahan', luasMin4Km2: 20.9, persenTinggi: 93 })
    expect(w('demak').zonaHunian).toMatchObject({ nama: 'Kawasan Permukiman', luasMin4Km2: 78.6, persenTinggi: 59 })
    expect(w('jakarta').zonaHunian).toMatchObject({ nama: 'Perumahan', luasMin4Km2: 0.3, persenTinggi: 0 })
  })

  it('uji mundur sesuai analisis-juri.js', () => {
    expect(w('semarang').ujiMundur).toMatchObject({ persenTetap: 92, galatAbsMedianCm: 1.5, galatRelatifMedian: 0.06 })
    expect(w('pekalongan').ujiMundur).toMatchObject({ persenMelambat: 68 })
    expect(w('jakarta').ujiMundur!.pikselDiuji).toBe(187)
    expect(w('demak').ujiMundur).toMatchObject({ persenMempercepat: 14, galatAbsMedianCm: 3.8 })
  })

  it('kalimat uji dalam bahasa awam', () => {
    expect(kalimatUji(w('semarang').ujiMundur!)).toBe('Tebakan dari tren 2020–2023 untuk akhir 2026 meleset sekitar 1,5 cm dari 28,5 cm yang benar-benar turun (6%).')
    expect(kalimatUji(w('pekalongan').ujiMundur!)).toContain('cenderung kebesaran karena lajunya melambat')
    expect(kalimatUji(w('demak').ujiMundur!)).toContain('cenderung kekecilan')
    expect(kalimatUji(w('jakarta').ujiMundur!)).toContain('Sampel kecil: 187 piksel')
  })
})

describe('Ikut menahan penurunan (A3)', () => {
  /** Grid 3 x 2: baris atas terukur, baris bawah di luar wilayah. */
  function gridAir() {
    const kepala: KepalaGrid = {
      versi: 1, jenis: 'uji', dibuat: '2026-01-01', bbox: [0, 0, 3, 2], nx: 3, ny: 2, ukuranSelM: 80,
      nodata: -32768, luar: -32767, skalaLaju: 0.01, skalaDeret: 0.1, epoch: EPOCH, nValid: 0,
      berkas: { laju: 'a.bin', sigma: 'b.bin', deret: 'c.bin', air: 'd.bin' }, air: { judul: 'Jaringan uji', lebarM: 120 },
    }
    return susunGrid(kepala, Int16Array.from([500, 500, 500, -32767, -32767, -32767]), new Int16Array(6))!
  }

  it('membaca jaringan air di sel titik; tanpa lapis atau di luar wilayah = null', () => {
    const g = gridAir()
    expect(airDi(g, [0.5, 1.5])).toBeNull() // lapis belum dipasang
    expect(pasangAir(g, new Uint8Array(5))).toBe(false) // ukuran salah
    expect(pasangAir(g, Uint8Array.from([1, 0, 1, 1, 1, 1]))).toBe(true)
    expect(airDi(g, [0.5, 1.5])).toBe(true)
    expect(airDi(g, [1.5, 1.5])).toBe(false)
    expect(airDi(g, [0.5, 0.5])).toBeNull() // di luar wilayah
    expect(airDi(g, [9, 9])).toBeNull()
  })

  it('kepala grid: berkas air hanya diterima bersama keterangannya', () => {
    const sah = { bbox: [0, 0, 1, 1], nx: 1, ny: 1, nodata: -32768, luar: -32767, skalaLaju: 0.01, skalaDeret: 0.1, epoch: [2020], berkas: { laju: 'a.bin', sigma: 'b.bin', deret: 'c.bin', air: 'd.bin' } }
    expect(validasiKepala(sah)!.berkas.air).toBeUndefined()
    expect(validasiKepala({ ...sah, air: { judul: 'Jaringan', lebarM: 120 } })).toMatchObject({ berkas: { air: 'd.bin' }, air: { lebarM: 120 } })
    expect(validasiKepala({ ...sah, berkas: { ...sah.berkas, air: '../d.bin' }, air: { judul: 'x', lebarM: 120 } })!.berkas.air).toBeUndefined()
  })

  it('status air selalu "menurut RDTR"; kota tanpa data menulis belum tersedia terbuka', () => {
    expect(kalimatAir({ ada: true, lebarM: 120 })).toMatchObject({ status: 'ada', kalimat: 'Ada jaringan air minum menurut RDTR dalam ±120 m.' })
    expect(kalimatAir({ ada: false, lebarM: 120 }).kalimat).toBe('Belum ada jaringan air minum menurut RDTR dalam ±120 m. Tanyakan ke PDAM setempat atau pengembang.')
    expect(kalimatAir({ ada: false, lebarM: 120 }).catatan).toContain('peta rencana')
    expect(kalimatAir(null)).toMatchObject({ status: 'kosong', kalimat: 'Data jaringan belum tersedia terbuka. Tanyakan ke PDAM setempat.' })
  })

  it('penyebab memakai satuan geologi di titik dan statistik lapisnya', () => {
    const lapis = {
      meta: {
        statistik: [
          { kode: 'Qa', nama: 'Aluvium', luasKm2: 1, nPiksel: 19672, cakupan: 1, median: 3.6 },
          { kode: 'Qpkg', nama: 'Formasi Kaligetas', luasKm2: 1, nPiksel: 13914, cakupan: 1, median: -0.1 },
        ],
      },
    } as unknown as LapisKonteks
    const qa = { kode: 'Qa', nama: 'Aluvium' } as never
    expect(kalimatPenyebab(qa, lapis, 'Kota Semarang')).toBe(
      'Titik ini berada di Aluvium, yaitu endapan muda yang lunak. Penurunan di endapan seperti ini dipercepat oleh pengambilan air tanah. Di Kota Semarang, median laju di Aluvium 3,6 cm/tahun; di satuan batuan lain sekitar 0.',
    )
    expect(kalimatPenyebab({ kode: 'Qpkg', nama: 'Formasi Kaligetas' } as never, lapis)).toContain('satuan batuan yang lebih padat')
    // tanpa lapis geologi: kalimat umum tanpa nama satuan
    expect(kalimatPenyebab(null, null)).not.toMatch(/Aluvium|Formasi/)
  })

  it('tidak menjanjikan bahwa PDAM menurunkan laju satu rumah', () => {
    const semua = [...SARAN_WARGA, ...TANYA_PENGEMBANG, kalimatAir({ ada: true, lebarM: 120 }).kalimat, kalimatAir(null).kalimat].join(' ')
    expect(semua).not.toMatch(/(PDAM|perpipaan)[^.]*(tidak turun|berhenti turun|menghentikan)/i)
    expect(SARAN_WARGA.join(' ')).toContain('SPAM komunal')
  })

  it('ringkasan Pekalongan: blok ambles cepat tanpa air perpipaan', () => {
    const r = JSON.parse(ringkasanMentah) as { wilayah: BarisRingkasan[] }
    expect(r.wilayah.find((w) => w.id === 'pekalongan')!.paparan!.air).toMatchObject({ tanpaMin4Km2: 3.2, persenDalamJaringan: 91 })
    expect(r.wilayah.find((w) => w.id === 'semarang')!.paparan!.air).toBeNull()
  })
})

describe('Rencana Adaptasi: kata yang dihindari', () => {
  it('teks baru tanpa "layak", "tolak", atau "aman"', () => {
    const terlarang = /\b(layak|tidak layak|tolak|aman)\b/i
    expect(sumberKomponen).not.toMatch(terlarang)
    expect(sumberTren).not.toMatch(terlarang)
    expect(sumberPaparan).not.toMatch(terlarang)
    expect(sumberRingkasan).not.toMatch(terlarang)
    expect(sumberAirTanah).not.toMatch(terlarang)
    const kalimat = [
      kalimatAdaptasi(rencanaAdaptasi(9.1, 0.4, 20, 40)),
      kalimatAdaptasi(rencanaAdaptasi(1, 0.5, 20, 40)),
      ...(['melambat', 'tetap', 'mempercepat'] as const).map((arah) => kalimatTren({ arah, lajuAwal: 5, lajuAkhir: 5, periodeAwal: [2020, 2023], periodeAkhir: [2023, 2026] })),
    ]
    for (const k of kalimat) expect(k).not.toMatch(terlarang)
  })
})
