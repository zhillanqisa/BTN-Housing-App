// Rencana Adaptasi Tenor, bagian A3 "Ikut menahan penurunan": kenapa tanah di titik turun, yang bisa
// dilakukan bersama warga, pertanyaan untuk pengembang, dan status air perpipaan.
// Aturan teks (arahan fitur bagian 3.3 dan 10):
// - penyebab hanya memakai satuan geologi dari lapis konteks; tanpa lapis geologi, kalimat umum tanpa nama satuan
// - status jaringan selalu "menurut RDTR" (peta rencana, ruas bisa belum dibangun)
// - tidak pernah menyebut bahwa beralih ke PDAM menurunkan laju di satu rumah
import { fmt } from './format'
import { KODE_ALUVIUM, type FiturKonteks, type LapisKonteks } from './konteks'

export const SARAN_WARGA: string[] = [
  'Jangan membuat sumur bor baru. Hemat pemakaian air tanah.',
  'Gunakan sumber air lain bila tersedia: air perpipaan (PDAM), SPAM komunal, atau penampungan air hujan.',
  'Penurunan tidak bisa dihentikan oleh satu rumah, tetapi bisa diperlambat bila satu kawasan melakukannya.',
]

/** Versi pendek SARAN_WARGA untuk tampilan aplikasi; kalimat lengkapnya di PDF. Urutan sama. */
export const SARAN_SINGKAT: string[] = ['Tanpa sumur bor baru', 'Pakai air perpipaan atau air hujan', 'Bergerak bersama satu kawasan']

export const TANYA_PENGEMBANG: string[] = [
  'Dari mana sumber air perumahan ini? Apakah memakai sumur bor dalam?',
  'Apakah perumahan sudah atau akan tersambung air perpipaan?',
]

const sekitar = (v: number) => (Math.abs(v) < 0.5 ? 'sekitar 0' : `sekitar ${fmt(v, 1)} cm/tahun`)

/** Median laju di Aluvium dan rata-rata (berbobot jumlah piksel) median satuan lain, dari statistik lapis geologi. */
function statGeologi(lapis: LapisKonteks | null | undefined): { aluvium: number | null; lain: number | null } {
  const stat = lapis?.meta.statistik ?? []
  const qa = stat.find((s) => s.kode === KODE_ALUVIUM && s.median != null)
  const lain = stat.filter((s) => s.kode !== KODE_ALUVIUM && s.median != null && s.nPiksel > 0)
  const n = lain.reduce((a, s) => a + s.nPiksel, 0)
  return {
    aluvium: qa?.median ?? null,
    lain: n ? lain.reduce((a, s) => a + s.median! * s.nPiksel, 0) / n : null,
  }
}

/** Kenapa tanah di titik ini turun. fitur = satuan geologi di titik (null bila lapis geologi tidak ada). */
export function kalimatPenyebab(fitur: FiturKonteks | null, lapis: LapisKonteks | null | undefined, namaWilayah?: string): string {
  if (!fitur) {
    return 'Penurunan tanah di pesisir utara Jawa terutama terjadi di endapan aluvial yang lunak, dan dipercepat oleh pengambilan air tanah.'
  }
  if (fitur.kode === KODE_ALUVIUM) {
    const s = statGeologi(lapis)
    const dasar = `Titik ini berada di ${fitur.nama}, yaitu endapan muda yang lunak. Penurunan di endapan seperti ini dipercepat oleh pengambilan air tanah.`
    if (s.aluvium == null) return dasar
    const di = namaWilayah ? `Di ${namaWilayah}, median` : 'Median'
    const pembanding = s.lain != null ? `; di satuan batuan lain ${sekitar(s.lain)}` : ''
    return `${dasar} ${di} laju di ${fitur.nama} ${fmt(s.aluvium, 1)} cm/tahun${pembanding}.`
  }
  return `Titik ini berada di ${fitur.nama}, satuan batuan yang lebih padat dari endapan aluvial. Penurunan di batuan seperti ini biasanya kecil; bila terukur turun, bisa karena tanah urukan atau pengambilan air tanah di sekitarnya.`
}

export interface StatusAir {
  /** ada = ada jaringan menurut RDTR, belum = tidak ada dalam jangkauan, kosong = wilayah tanpa data terbuka */
  status: 'ada' | 'belum' | 'kosong'
  kalimat: string
  catatan: string | null
}

/** Status air perpipaan di titik. air = null bila wilayah tidak punya data jaringan terbuka. */
export function kalimatAir(air: { ada: boolean; lebarM: number } | null): StatusAir {
  if (!air) return { status: 'kosong', kalimat: 'Data jaringan belum tersedia terbuka. Tanyakan ke PDAM setempat.', catatan: null }
  const catatan = 'RDTR adalah peta rencana, jadi jaringan di peta bisa belum dibangun.'
  return air.ada
    ? { status: 'ada', kalimat: `Ada jaringan air minum menurut RDTR dalam ±${fmt(air.lebarM)} m.`, catatan }
    : { status: 'belum', kalimat: `Belum ada jaringan air minum menurut RDTR dalam ±${fmt(air.lebarM)} m. Tanyakan ke PDAM setempat atau pengembang.`, catatan }
}
