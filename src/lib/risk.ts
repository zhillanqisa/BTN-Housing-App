// Kategori, Proyeksi Tenor, dan teks laporan.
// Rumus Proyeksi Tenor mengikuti sheet "Kalkulator" di spreadsheet tim:
//   tengah = laju × tenor
//   bawah  = max(0, (laju − ketidakpastian) × tenor)
//   atas   = (laju + ketidakpastian) × tenor
import { ADAPTASI_TINGGI_CM, LAJU_BINS } from './config'
import { fmt, rentang } from './format'
import type { Tren } from './tren'
import type { Kategori, Proyeksi, Tenor, Thresholds } from './types'

export function klasifikasi(laju: number | null, memadai: boolean, t: Thresholds): Kategori {
  if (!memadai || laju == null || !Number.isFinite(laju)) return 'tidak-memadai'
  if (laju >= t.tinggi) return 'tinggi'
  if (laju >= t.sedang) return 'sedang'
  return 'rendah'
}

/** Indeks kelas peta 0..4 untuk mode "laju". */
export function binLaju(laju: number): number {
  let i = 0
  for (const b of LAJU_BINS) if (laju >= b) i++
  return i
}

export function hitungProyeksi(laju: number, sigma: number, tenor: Tenor): Proyeksi {
  const s = Math.max(0, sigma)
  return {
    tenor,
    tengah: Math.max(0, laju * tenor),
    bawah: Math.max(0, (laju - s) * tenor),
    atas: Math.max(0, (laju + s) * tenor),
  }
}

export function rentangLaju(laju: number, sigma: number): { bawah: number; atas: number } {
  const s = Math.max(0, sigma)
  return { bawah: Math.max(0, laju - s), atas: Math.max(0, laju + s) }
}

/** Teks rentang laju, mis. "4–6" atau "0,3–1,1". */
export function teksRentangLaju(laju: number, sigma: number): string {
  const { bawah, atas } = rentangLaju(laju, sigma)
  return rentang(bawah, atas, atas >= 3 ? 0 : 1)
}

const KAT_KALIMAT: Record<Kategori, string> = {
  rendah: 'kategori rendah',
  sedang: 'kategori sedang',
  tinggi: 'kategori tinggi',
  'tidak-memadai': 'data tidak memadai',
}

/** Kalimat status untuk orang awam. titik=true: angka berasal dari blok piksel di sekitar titik. */
export function kalimatStatus(laju: number | null, sigma: number | null, kategori: Kategori, titik = false): string {
  if (kategori === 'tidak-memadai' || laju == null) {
    return `Data satelit ${titik ? 'di sekitar titik ini' : 'di kawasan ini'} belum memadai, jadi laju penurunan tidak ditampilkan.`
  }
  const subjek = titik ? 'Tanah di sekitar titik ini' : 'Kawasan ini'
  const s = sigma ?? 0
  if (laju + s < 0.5) {
    return `${subjek} relatif stabil: perubahan di bawah 0,5 cm/tahun (${KAT_KALIMAT[kategori]}).`
  }
  return `${subjek} turun sekitar ${teksRentangLaju(laju, s)} cm/tahun (${KAT_KALIMAT[kategori]}).`
}

/** Kalimat Proyeksi Tenor. Selalu diawali "Jika tren bertahan" dan berupa rentang. */
export function kalimatProyeksi(p: Proyeksi): string {
  const a = Math.round(p.bawah)
  const b = Math.round(p.atas)
  if (b < 1) return `Jika tren bertahan, dalam ${p.tenor} tahun penurunan tanah di sini diperkirakan kurang dari 1 cm.`
  return `Jika tren bertahan, dalam ${p.tenor} tahun tanah di sini turun sekitar ${rentang(a, b)} cm.`
}

/** Teks pendek rentang proyeksi, mis. "60–90 cm". */
export function teksProyeksi(p: Proyeksi): string {
  const b = Math.round(p.atas)
  if (b < 1) return '< 1 cm'
  return `${rentang(Math.round(p.bawah), b)} cm`
}

export interface RencanaAdaptasi {
  /** laju untuk jadwal, cm/tahun: batas atas, atau laju paruh akhir + ketidakpastian bila tren mempercepat */
  lajuJadwal: number
  /** penurunan selama tenor dengan laju jadwal, cm */
  turun: number
  /** jumlah peninggian selama tenor */
  kali: number
  /** selang antarpeninggian, tahun; null bila tidak ada penurunan */
  selangTahun: number | null
  /** true bila jadwal memakai laju paruh akhir yang lebih tinggi */
  pakaiLajuAkhir: boolean
  /** tinggi sekali peninggian yang dipakai, cm */
  tinggiCm: number
}

/** Jadwal peninggian selama tenor (Rencana Adaptasi Tenor, bagian A1).
 *  - Laju jadwal = laju + ketidakpastian (batas atas, supaya persiapan tidak terlambat). Bila tren
 *    mempercepat, dipakai yang lebih besar antara itu dan laju paruh akhir + ketidakpastian.
 *  - Penurunan = laju jadwal x tenor: sama dengan batas atas Proyeksi Tenor bila tren tidak mempercepat.
 *  - Jumlah peninggian = penurunan / tinggi sekali peninggian, dibulatkan ke bilangan bulat terdekat,
 *    dan 0 bila penurunan belum mencapai satu kali tinggi peninggian.
 *  - Selang = tinggi sekali peninggian / laju jadwal. */
export function rencanaAdaptasi(laju: number, sigma: number, tenor: number, tinggiCm: number, tren?: Pick<Tren, 'arah' | 'lajuAkhir'> | null): RencanaAdaptasi {
  const h = Number.isFinite(tinggiCm) && tinggiCm > 0 ? tinggiCm : ADAPTASI_TINGGI_CM
  if (!(laju > 0) || !(tenor > 0)) return { lajuJadwal: 0, turun: 0, kali: 0, selangTahun: null, pakaiLajuAkhir: false, tinggiCm: h }
  const s = Math.max(0, sigma)
  const atas = laju + s
  const akhir = tren?.arah === 'mempercepat' ? tren.lajuAkhir + s : Number.NEGATIVE_INFINITY
  const lajuJadwal = Math.max(atas, akhir)
  const turun = lajuJadwal * tenor
  // toleransi kecil supaya mis. 40,0000001 cm tidak dihitung berbeda dari 40 cm
  const kali = turun < h - 1e-9 ? 0 : Math.round(turun / h + 1e-9)
  return { lajuJadwal, turun, kali, selangTahun: h / lajuJadwal, pakaiLajuAkhir: akhir > atas, tinggiCm: h }
}

export interface BiayaAdaptasi {
  kali: number
  luasM2: number
  hargaM2: number
  /** biaya satu kali peninggian = luas x harga per m² */
  sekali: number
  /** biaya selama tenor = jumlah peninggian x biaya sekali */
  total: number
  /** total dibagi jumlah bulan tenor, untuk dibandingkan dengan cicilan */
  perBulan: number
}

const keRibuan = (v: number) => Math.round(v / 1000) * 1000

/** Perkiraan biaya peninggian (A1). null bila harga per m² belum diisi, tidak ada peninggian, atau isian tidak sah.
 *  Tidak ada harga bawaan: angka rupiah hanya muncul dari isian pengguna. Semua angka dibulatkan ke ribuan. */
export function biayaAdaptasi(kali: number, luasM2: number, hargaM2: number | null | undefined, tenor: number): BiayaAdaptasi | null {
  if (hargaM2 == null || !(hargaM2 > 0) || !(luasM2 > 0) || !(kali > 0) || !(tenor > 0)) return null
  const sekali = luasM2 * hargaM2
  const total = kali * sekali
  return { kali, luasM2, hargaM2, sekali: keRibuan(sekali), total: keRibuan(total), perBulan: keRibuan(total / (tenor * 12)) }
}

/** Rupiah dibulatkan ke ribuan, mis. "Rp18.000.000". */
export const teksRupiah = (n: number): string => `Rp${fmt(keRibuan(n))}`

/** Selang peninggian untuk orang awam, mis. "kira-kira tiap 4 tahun". */
export function teksSelang(tahun: number): string {
  if (tahun >= 1.5) return `kira-kira tiap ${Math.round(tahun)} tahun`
  if (tahun >= 0.75) return 'kira-kira tiap tahun'
  return 'lebih dari sekali dalam setahun'
}

/** Inti jadwal, mis. "5 kali, kira-kira tiap 4 tahun". Kosong bila tidak ada peninggian. */
export function teksJumlahPeninggian(r: RencanaAdaptasi): string {
  if (!r.kali || r.selangTahun == null) return ''
  if (r.kali === 1) return `1 kali, kira-kira pada tahun ke-${Math.max(1, Math.round(r.selangTahun))}`
  return `${r.kali} kali, ${teksSelang(r.selangTahun)}`
}

/** Kalimat jadwal peninggian. Selalu diawali "Jika tren bertahan". titik=false: angka rata-rata kelurahan. */
export function kalimatAdaptasi(r: RencanaAdaptasi, titik = true): string {
  const di = titik ? 'di titik ini' : 'di kawasan ini'
  const turun = `Jika tren bertahan, tanah ${di} turun sampai sekitar ${fmt(Math.round(r.turun))} cm.`
  if (!r.kali) return `${turun} Selama tenor ini penurunan belum mencapai satu kali peninggian ±${fmt(r.tinggiCm)} cm.`
  return `${turun} Dengan peninggian ±${fmt(r.tinggiCm)} cm sekali jalan, rumah perlu ditinggikan sekitar ${teksJumlahPeninggian(r)}.`
}

export interface Langkah {
  judul: string
  butir: string[]
}

/** "Langkah berikutnya" per kategori. Arahan umum; detail teknis dirujuk ke ahli. */
export function langkahBerikutnya(kategori: Kategori): Langkah {
  switch (kategori) {
    case 'tinggi':
      return {
        judul: 'Periksa lebih dalam sebelum akad',
        butir: [
          'Minta dokumen penyelidikan tanah (sondir atau boring) dan rencana pondasi dari pengembang.',
          'Tanyakan elevasi lantai rumah terhadap jalan dan muka banjir, lalu bandingkan dengan proyeksi di atas.',
          'Pertimbangkan survei geoteknik independen untuk lokasi rumah.',
          'Ikuti Rencana Adaptasi di laporan ini (jadwal peninggian bertahap dan langkah bersama warga), lalu tanyakan opsi kredit renovasi ke bank.',
          'Bandingkan dengan satu atau dua lokasi lain memakai fitur Bandingkan.',
        ],
      }
    case 'sedang':
      return {
        judul: 'Tanyakan hal ini ke pengembang',
        butir: [
          'Elevasi lantai terhadap jalan, jenis pondasi, dan hasil penyelidikan tanah.',
          'Amati tanda di lapangan: retak dinding atau lantai, jalan bergelombang, selisih tinggi rumah lama dengan jalan.',
          'Bandingkan dengan satu atau dua lokasi lain memakai fitur Bandingkan.',
          'Pertimbangkan konsultasi singkat dengan ahli teknik sipil sebelum akad.',
        ],
      }
    case 'rendah':
      return {
        judul: 'Tetap lakukan pemeriksaan standar',
        butir: [
          'Simpan laporan ini sebagai catatan awal dan cek ulang saat data diperbarui.',
          'Tanyakan riwayat banjir, rob, dan kondisi drainase ke pengembang atau warga sekitar.',
          'Lakukan pemeriksaan standar sebelum akad: legalitas tanah, kondisi bangunan, dan dokumen teknis.',
        ],
      }
    default:
      return {
        judul: 'Cari informasi dari sumber lain',
        butir: [
          'Jangan artikan "data tidak memadai" sebagai aman atau berisiko. Artinya satelit belum bisa mengukur di sini, misalnya karena vegetasi rapat.',
          'Tanyakan kondisi tanah dan riwayat kawasan ke pengembang, warga sekitar, atau dinas terkait.',
          'Untuk keputusan penting, pertimbangkan survei geoteknik.',
        ],
      }
  }
}

/** Jumlah kawasan per kategori. */
export function hitungKategori(
  list: { laju: number | null; memadai: boolean }[],
  t: Thresholds,
): Record<Kategori, number> {
  const out: Record<Kategori, number> = { rendah: 0, sedang: 0, tinggi: 0, 'tidak-memadai': 0 }
  for (const k of list) out[klasifikasi(k.laju, k.memadai, t)]++
  return out
}

/** Teks laju untuk tampilan ringkas, mis. "5,2 ± 1,0". */
export function teksLaju(laju: number | null, sigma: number | null): string {
  if (laju == null) return '-'
  return sigma == null ? fmt(laju, 1) : `${fmt(laju, 1)} ± ${fmt(sigma, 1)}`
}
