// Ringkasan Rencana Adaptasi Tenor untuk satu lokasi (A1 jadwal, A2 tren, A3 ikut menahan penurunan),
// dalam bentuk teks yang dipakai bersama PDF dan tampilan laporan. Aturan per kategori:
// tinggi dan sedang = lengkap; rendah = ringkas tanpa jadwal; tidak memadai = tanpa jadwal dan tren.
import { kalimatAir, kalimatPenyebab, SARAN_WARGA, TANYA_PENGEMBANG, type StatusAir } from './airtanah'
import { fmt } from './format'
import type { FiturKonteks, LapisKonteks } from './konteks'
import { biayaAdaptasi, kalimatAdaptasi, rencanaAdaptasi, teksRupiah, type BiayaAdaptasi, type RencanaAdaptasi } from './risk'
import { kalimatTren, type Tren } from './tren'
import type { Kategori } from './types'

export interface MasukanAdaptasi {
  kategori: Kategori
  laju: number | null
  sigma: number | null
  tenor: number
  tinggiCm: number
  /** luas lantai (m²) dan harga per m² sekali peninggian; harga null = biaya tidak dihitung */
  luasM2?: number
  hargaM2?: number | null
  /** true bila luas lantai diukur dari gambar di peta, bukan diketik */
  luasDariPeta?: boolean
  tren: Tren | null
  air: { ada: boolean; lebarM: number } | null
  /** satuan geologi di titik dan lapisnya (untuk kalimat penyebab); null bila lapis geologi tidak ada */
  fiturGeologi: FiturKonteks | null
  lapisGeologi?: LapisKonteks | null
  namaWilayah?: string
  /** true: angka dari blok di sekitar titik; false: rata-rata kelurahan */
  titik: boolean
}

export interface RingkasanAdaptasi {
  jenis: 'lengkap' | 'ringkas' | 'tidak-memadai'
  tenor: number
  /** jadwal peninggian; null bila data tidak memadai */
  rencana: RencanaAdaptasi | null
  /** perkiraan biaya; hanya versi lengkap dan hanya bila harga per m² diisi pengguna */
  biaya: BiayaAdaptasi | null
  /** kalimat jadwal (lengkap), kalimat ringkas (rendah), atau alasan tidak dihitung (tidak memadai) */
  kalimat: string
  tren: Tren | null
  kalimatTren: string | null
  /** kenapa tanah turun; hanya versi lengkap */
  penyebab: string | null
  air: StatusAir
  saran: string[]
  /** pertanyaan untuk pengembang; hanya versi lengkap */
  tanya: string[]
  /** langkah hitung jadwal (dan biaya bila diisi) dengan angka lokasi ini; hanya versi lengkap. Dicetak di PDF. */
  rincian: string[]
  /** kapan sebaiknya meninggikan; hanya versi lengkap */
  kapan: string | null
  /** luas lantai diukur dari gambar di peta */
  luasDariPeta: boolean
}

/** Kapan meninggikan: ikuti penurunan terukur, bukan semata jadwal. */
export function kalimatKapan(tinggiCm: number): string {
  return `Saat lantai mulai lebih rendah dari jalan, atau penurunannya sudah mendekati ±${fmt(tinggiCm)} cm, bukan hanya karena tahunnya sudah tiba. Cek ulang laporan ini setiap kali data diperbarui.`
}

/** Hitungan langkah demi langkah dengan angka di lokasi ini, untuk yang ingin memeriksa (PDF). */
export function langkahHitung(r: RencanaAdaptasi, laju: number, sigma: number, tenor: number, tren: Tren | null, biaya: BiayaAdaptasi | null): string[] {
  const lj = fmt(r.lajuJadwal, 1)
  const turun = fmt(Math.round(r.turun))
  const out = [
    `Kecepatan turun yang dipakai: ${lj} cm/tahun. ` +
      (r.pakaiLajuAkhir && tren
        ? `Ini kecepatan terbaru ${Math.floor(tren.periodeAkhir[0])}–${Math.floor(tren.periodeAkhir[1])} (${fmt(tren.lajuAkhir, 1)}) ditambah ketidakpastian ${fmt(sigma, 1)}, karena penurunannya makin cepat.`
        : `Ini angka atas dari ${fmt(laju, 1)} ± ${fmt(sigma, 1)}, supaya persiapan tidak terlambat.`),
    `Turun selama ${tenor} tahun: ${lj} × ${tenor} = ${turun} cm.`,
    `Jumlah peninggian: ${turun} ÷ ${fmt(r.tinggiCm)} = ${fmt(r.turun / r.tinggiCm, 1)}, ${r.kali ? `dibulatkan ${r.kali} kali.` : 'belum sampai satu kali.'}`,
  ]
  if (r.kali > 0 && r.selangTahun != null) out.push(`Jarak antarpeninggian: ${fmt(r.tinggiCm)} ÷ ${lj}, sekitar ${fmt(r.selangTahun, 1)} tahun.`)
  if (biaya) {
    out.push(
      `Biaya: ${biaya.kali} × ${fmt(biaya.luasM2)} m² × ${teksRupiah(biaya.hargaM2)} = ${teksRupiah(biaya.total)}; per bulan ${teksRupiah(biaya.total)} ÷ (${tenor} × 12), sekitar ${teksRupiah(biaya.perBulan)}.`,
    )
  }
  return out
}

/** Kalimat kategori rendah: tanpa jadwal. */
export function kalimatRingkas(r: RencanaAdaptasi, tenor: number, titik: boolean): string {
  const di = titik ? 'di titik ini' : 'di kawasan ini'
  return r.kali
    ? `Penurunan ${di} kecil, tetapi selama ${tenor} tahun bisa mencapai sekitar ${fmt(Math.round(r.turun))} cm jika tren bertahan. Cek ulang saat data diperbarui sebelum merencanakan peninggian.`
    : `Penurunan ${di} kecil. Rencana peninggian belum diperlukan selama tenor ini.`
}

export function ringkasanAdaptasi(m: MasukanAdaptasi): RingkasanAdaptasi {
  const air = kalimatAir(m.air)
  const di = m.titik ? 'di titik ini' : 'di kawasan ini'
  if (m.kategori === 'tidak-memadai' || m.laju == null) {
    return {
      jenis: 'tidak-memadai',
      tenor: m.tenor,
      rencana: null,
      biaya: null,
      kalimat: `Data satelit ${di} belum memadai, jadi rencana adaptasi tidak dihitung.`,
      tren: null,
      kalimatTren: null,
      penyebab: null,
      air,
      saran: SARAN_WARGA,
      tanya: [],
      rincian: [],
      kapan: null,
      luasDariPeta: false,
    }
  }
  const rencana = rencanaAdaptasi(m.laju, m.sigma ?? 0, m.tenor, m.tinggiCm, m.tren)
  const lengkap = m.kategori === 'tinggi' || m.kategori === 'sedang'
  const biaya = lengkap ? biayaAdaptasi(rencana.kali, m.luasM2 ?? 0, m.hargaM2, m.tenor) : null
  return {
    jenis: lengkap ? 'lengkap' : 'ringkas',
    tenor: m.tenor,
    rencana,
    biaya,
    rincian: lengkap ? langkahHitung(rencana, m.laju, m.sigma ?? 0, m.tenor, m.tren, biaya) : [],
    kapan: lengkap && rencana.kali > 0 ? kalimatKapan(rencana.tinggiCm) : null,
    luasDariPeta: !!m.luasDariPeta && !!biaya,
    kalimat: lengkap ? kalimatAdaptasi(rencana, m.titik) : kalimatRingkas(rencana, m.tenor, m.titik),
    tren: m.tren,
    kalimatTren: m.tren ? kalimatTren(m.tren, { titik: m.titik, jadwalLajuAkhir: lengkap && rencana.pakaiLajuAkhir }) : null,
    penyebab: lengkap ? kalimatPenyebab(m.fiturGeologi, m.lapisGeologi, m.namaWilayah) : null,
    air,
    saran: SARAN_WARGA,
    tanya: lengkap ? TANYA_PENGEMBANG : [],
  }
}
