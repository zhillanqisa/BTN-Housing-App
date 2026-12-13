// Isi halaman Tentang kami. Diambil dari pitch deck SubTen (BTN Housingpreneur 2026, kategori
// Housing Innovation). Ubah di sini bila tim, tarif, atau kontak berganti.
// Foto tim dipotong dari foto di pitch deck v3 (kepala dan bahu, 192 px, latar transparan).
import fotoAmri from '../assets/tim/amri.webp'
import fotoAnang from '../assets/tim/anang.webp'
import fotoDaffa from '../assets/tim/daffa.webp'
import fotoZhillan from '../assets/tim/zhillan.webp'

export interface Anggota {
  nama: string
  peran: string
  /** URL foto persegi; tanpa foto, kartu menampilkan inisial */
  foto?: string
}

export const TIM: Anggota[] = [
  { nama: 'Zhillan Qisa Zhahiran', peran: 'Ketua tim', foto: fotoZhillan },
  { nama: 'M. Amri Amiruddin', peran: 'Anggota', foto: fotoAmri },
  { nama: 'Muhammad Daffa Fahreza', peran: 'Anggota', foto: fotoDaffa },
]

export const PEMBIMBING: Anggota = { nama: 'Assoc. Prof. Dr. Anang Wahyu Sejati, S.T., M.T.', peran: 'Dosen pembimbing', foto: fotoAnang }

/** Kontak kerja sama. null = belum diisi; halaman menampilkan penanda, bukan alamat palsu. */
export const KONTAK: { email: string | null; whatsapp: string | null; instagram: string | null } = {
  email: 'subten.site@gmail.com',
  /** nomor internasional tanpa tanda plus, mis. 6281234567890 */
  whatsapp: null,
  /** nama akun tanpa @ (akun SubTen.id di pitch deck) */
  instagram: 'subten.id',
}

/** Masukan dan saran pengguna: tombol di halaman Tentang membuka aplikasi email ke KONTAK.email. */
export const MASUKAN = {
  subjek: 'Masukan dan saran untuk SubTen',
  isi: 'Halo tim SubTen,\n\nMasukan saya:\n\n\nHalaman atau lokasi yang dimaksud (bila ada):\n',
}

/** Tautan mailto untuk masukan. null bila email belum diisi. */
export function tautanMasukan(email: string | null = KONTAK.email): string | null {
  if (!email) return null
  return `mailto:${email}?subject=${encodeURIComponent(MASUKAN.subjek)}&body=${encodeURIComponent(MASUKAN.isi)}`
}

export const REPO = 'https://github.com/zhillanqisa/BTN-Housing-App'

export interface Mitra {
  siapa: string
  produk: string
  isi: string
  tarif: string
}

/** Model kerja sama dari pitch deck. Tarif adalah rencana tim yang diuji saat pilot. */
export const MITRA: Mitra[] = [
  { siapa: 'Calon pembeli', produk: 'Laporan Ambles dasar', isi: 'Laju di titik rumah, proyeksi selama tenor, dan daftar periksa sebelum akad.', tarif: 'Gratis' },
  { siapa: 'Pengembang', produk: 'Laporan Tapak', isi: 'Analisis blok proyek, konteks lahan, dan saran desain seperti peninggian lantai dan jenis pondasi.', tarif: 'Rp2,5 jt per lokasi' },
  { siapa: 'Appraiser, KJPP, agen', produk: 'Langganan dashboard', isi: 'Laporan tanpa batas, pra-skrining banyak lokasi, dan ekspor data.', tarif: 'Rp1,5 jt per bulan' },
  { siapa: 'Bank', produk: 'Lisensi data dan API', isi: 'Data risiko fisik agunan per titik untuk penilaian agunan dan Climate Risk Stress Test.', tarif: 'Rp100 jt per wilayah per tahun' },
]

export const SINERGI_BTN: string[] = [
  'Data risiko fisik agunan per titik untuk Climate Risk Stress Test.',
  'Laporan Ambles sebagai lampiran pengajuan KPR dan appraisal di kota pesisir.',
  'Lencana "Cek Ambles" pada listing proyek pengembang mitra di BTN Properti.',
  'Rujukan kredit renovasi atau peninggian rumah bagi debitur di zona tinggi.',
]

export const ATRIBUSI: string[] = [
  'Citra radar Sentinel-1, Copernicus/ESA, diproses lewat ASF HyP3 dan MintPy',
  'GNSS CORS Pantura (Susilo dkk. 2023)',
  'Tata ruang dari geoportal pemerintah daerah dan RTRW Provinsi Jawa Tengah',
  'Peta geologi Pusat Survei Geologi, Badan Geologi',
  'Indeks bahaya banjir dan abrasi InaRISK BNPB',
  'Peta dasar OpenFreeMap, OpenMapTiles, data OpenStreetMap; relief Mapzen Terrain Tiles',
]
