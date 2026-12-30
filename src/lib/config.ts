// Konfigurasi aplikasi. Semua ambang dan asumsi ditulis terbuka di sini
// dan ditampilkan di halaman "Data & Metode".
import type { Kategori, Position, Tenor, Thresholds, Tema } from './types'

export const APP = {
  nama: 'SubTen',
  /** Sub(sidence) x Ten(or): penurunan tanah dibaca sepanjang masa cicilan. */
  kepanjangan: 'Subsidence × Tenor',
  tagline: 'Cek Tanah Sebelum KPR',
  wilayah: 'Kota Semarang',
} as const

export const TENORS: Tenor[] = [10, 15, 20]
export const DEFAULT_TENOR: Tenor = 15

/** ASUMSI AWAL (belum diuji sensitivitas oleh tim): ambang kategori dalam cm/tahun. */
export const DEFAULT_THRESHOLDS: Thresholds = { sedang: 2, tinggi: 4 }
export const THRESHOLD_LIMITS = { min: 0.5, max: 10, step: 0.5 } as const

/** Batas kelas peta mode "laju" (cm/tahun). 5 kelas: <2, 2-4, 4-6, 6-8, >8. */
export const LAJU_BINS = [2, 4, 6, 8] as const
export const LAJU_BIN_LABELS = ['< 2', '2–4', '4–6', '6–8', '> 8'] as const

/** Warna harus sama dengan token --ramp-* / --kat-* di styles/app.css. */
export const RAMP: Record<Tema, string[]> = {
  light: ['#f7e9cf', '#f1c27e', '#e48b45', '#c2552a', '#86301c'],
  dark: ['#3a2b22', '#6b3f24', '#a65a2a', '#e07a3a', '#ffb46e'],
}
export const WARNA_KATEGORI: Record<Tema, Record<Kategori, string>> = {
  light: { rendah: '#f0cf96', sedang: '#e08a46', tinggi: '#9e3a20', 'tidak-memadai': '#c8ced8' },
  dark: { rendah: '#7a4a27', sedang: '#d06c32', tinggi: '#ffac66', 'tidak-memadai': '#33405a' },
}

export const LABEL_KATEGORI: Record<Kategori, string> = {
  rendah: 'Rendah',
  sedang: 'Sedang',
  tinggi: 'Tinggi',
  'tidak-memadai': 'Data tidak memadai',
}
export const URUTAN_KATEGORI: Kategori[] = ['rendah', 'sedang', 'tinggi', 'tidak-memadai']

export const MAP = {
  /** Batas kerapatan piksel peta di HP bermemori kecil (≤ 4 GB) atau mode hemat data. Layar 3x digambar 2x:
   *  piksel yang harus digambar GPU tinggal 44%, peta tetap tajam. HP lain tidak berubah. */
  rasioPikselHemat: 2,
  center: [110.405, -7.002] as Position,
  zoom: 11.15,
  pitch: 52,
  bearing: -14,
  minZoom: 9.5,
  maxZoom: 17.5,
  // cukup luas untuk semua wilayah di pesisir utara Jawa (Jakarta sampai Demak)
  maxBounds: [
    [105.9, -7.7],
    [111.6, -5.6],
  ] as [Position, Position],
  styles: {
    light: 'https://tiles.openfreemap.org/styles/positron',
    dark: 'https://tiles.openfreemap.org/styles/dark',
  } as Record<Tema, string>,
} as const

/** Nominatim (OSM). Kebijakan publik: maks 1 permintaan/detik, TANPA autocomplete.
 *  Karena itu pencarian daring hanya dikirim saat pengguna menekan Enter / tombol Cari. */
export const NOMINATIM = {
  url: 'https://nominatim.openstreetmap.org/search',
  /** barat,utara,timur,selatan */
  viewbox: '110.26,-6.92,110.52,-7.12',
} as const

/** Pencarian alamat saat Nominatim menolak, lambat, atau tidak menemukan apa pun. Banyak pengunjung di satu
 *  Wi-Fi (mis. pameran) berbagi satu IP, sehingga batas 1 permintaan/detik Nominatim bisa terlampaui bersama.
 *  Photon (Komoot) memakai data OpenStreetMap yang sama. */
export const CARI_ALAMAT = {
  photon: 'https://photon.komoot.io/api/',
  /** batas tunggu satu layanan sebelum pindah ke cadangan */
  batasTungguMs: 8000,
  /** setelah Nominatim menolak (429/403), perangkat ini langsung memakai cadangan selama ini */
  istirahatMs: 60_000,
  /** hasil pencarian disimpan di perangkat supaya pencarian yang sama tidak dikirim ulang */
  simpanHari: 30,
  simpanMaks: 60,
} as const

export const MAKS_BANDING = 3

/** ASUMSI: laporan titik dihitung dari blok BLOK_PIKSEL x BLOK_PIKSEL piksel di sekitar titik
 *  (3 x 80 m = sekitar 240 m) dan dianggap memadai bila minimal MIN_PIKSEL_BLOK piksel terukur. */
export const BLOK_PIKSEL = 3
export const MIN_PIKSEL_BLOK = 4

/** ASUMSI Rencana Adaptasi Tenor: nilai bawaan isian, bisa diubah pengguna. Tinggi sekali peninggian
 *  dan luas lantai belum divalidasi; rencananya lewat wawancara warga dan pengembang. */
export const ADAPTASI_TINGGI_CM = 40
export const ADAPTASI_TINGGI_BATAS = { min: 10, max: 100, step: 5 } as const
/** Tipe rumah subsidi umum, untuk isian biaya. */
export const ADAPTASI_LUAS_M2 = 36
export const ADAPTASI_LUAS_BATAS = { min: 10, max: 500 } as const
/** Harga per m² sekali peninggian: TIDAK ADA nilai bawaan (belum ada sumber HSPK atau wawancara warga).
 *  Batas atas hanya penjaga salah ketik. */
export const ADAPTASI_HARGA_MAKS = 100_000_000
/** Ukur luas rumah di peta: kamera diperbesar ke UKUR_ZOOM; batas zoom dinaikkan sementara supaya sudut atap terlihat. */
export const UKUR_ZOOM = 18
export const UKUR_ZOOM_MAKS = 20.5
/** Kamera saat lokasi dipilih: langsung miring (3D) dan diputar dari utara. Arah putar dipakai bila
 *  pengguna belum memutar peta sendiri. */
export const KAMERA_PILIH = { zoom: 15.4, pitch: 58, bearing: -32 } as const
/** Simulasi turun tanah (tampilan 3D, setelah lokasi dipilih). Di dalam lingkaran radiusM, permukaan tanah
 *  digambar turun sesuai laju piksel selama tenor (dihaluskan antarpiksel, kernel Gauss sigmaSel piksel), lalu
 *  meluruh mulus ke permukaan hari ini mulai tepiMulai × radius. Kedalaman dilebih-lebihkan skalaTegak kali
 *  supaya terlihat; bangunan 3D ikut turun bersama tanahnya. Penanda visual, bukan ukuran per bangunan.
 *  kedalaman (m) = turun (cm) / 100 × skalaTegak, paling dalam maksDalamM. */
export const SIMULASI_TANAH = {
  radiusM: 480,
  tepiMulai: 0.55,
  sigmaSel: 0.8,
  skalaTegak: 50,
  maksDalamM: 100,
  /** titik kisi medan per sisi (sekitar 7 m antartitik untuk radius 480 m) */
  kisi: 140,
  /** durasi animasi (ms): jeda, lalu tanah turun mulus dari tahun 0 sampai tenor */
  jedaMs: 400,
  turunMs: 4200,
} as const
/** Mode "Bangunan rawan" di tampilan 3D: bangunan peta dasar di sekitar titik ditinggikan menurut perkiraan turun
 *  tanah selama tenor di tempatnya berdiri (laju piksel dihaluskan seperti simulasi). Makin tinggi = makin banyak
 *  turun. Tinggi hanya skala gambar: bukan tinggi bangunan dan bukan ukuran per bangunan. */
export const BANGUNAN_RAWAN = {
  radiusM: 600,
  /** tinggi gambar (m) per cm perkiraan turun, di atas tinggi dasar */
  mPerCm: 0.4,
  dasarM: 2,
  /** bangunan di tempat yang datanya tidak memadai: rendah dan abu-abu */
  tinggiTanpaDataM: 3,
  /** bagian kernel penghalus yang harus jatuh di piksel terukur supaya bangunan diberi tinggi */
  cakupanMin: 0.6,
  /** potongan bangunan lebih kecil dari ini (m²) diabaikan */
  minLuasM2: 6,
  maks: 6000,
  /** bangunan tumbuh dari tanah saat mode dinyalakan (ms) */
  tumbuhMs: 1400,
} as const

/** Warna alam di peta dasar, mirip peta ponsel: ruang terbuka hijau (taman, hutan kota, rumput, makam,
 *  lapangan) hijau dan laut/sungai biru. Kelas mengikuti OpenMapTiles. Digambar di bawah relief, citra satelit,
 *  dan piksel data, jadi warna data tetap di atasnya. */
export const WARNA_ALAM = {
  rth: { light: '#b3df98', dark: '#1f4029' } as Record<Tema, string>,
  hutan: { light: '#98cf7b', dark: '#1a3822' } as Record<Tema, string>,
  air: { light: '#8fc3ee', dark: '#163355' } as Record<Tema, string>,
  /** kelas yang diwarnai hijau, per lapis sumber OpenMapTiles */
  kelasHutan: ['wood', 'forest'],
  kelasRumput: ['grass'],
  kelasGunaLahan: ['park', 'cemetery', 'pitch', 'playground', 'stadium', 'garden', 'recreation_ground'],
} as const

/** Hiasan 3D di sekitar pusat peta saat tampilan 3D: pohon, lampu jalan, dan mobil yang berjalan di jalan peta
 *  dasar (OpenMapTiles). Hanya hiasan supaya tampilan hidup: bukan data, posisinya tidak menggambarkan pohon
 *  atau lampu sebenarnya. Kelas jalan mengikuti OpenMapTiles (transportation.class). Ukuran dalam meter. */
export const DEKOR_3D = {
  /** hiasan disusun dalam lingkaran ini di sekitar pusat peta, disusun ulang bila pusat bergeser geserUlangM */
  radiusM: 650,
  geserUlangM: 220,
  /** mulai tampil (memudar masuk) dari zoomMin, penuh di zoomPenuh */
  zoomMin: 14.6,
  zoomPenuh: 15.3,
  /** jumlah hiasan dikali faktor ini di layar kecil (ponsel) supaya ringan */
  faktorLayarKecil: 0.55,
  /** lebar badan jalan per kelas: pohon dan lampu diletakkan di luar badan jalan */
  lebarJalanM: { motorway: 10, trunk: 9, primary: 8, secondary: 7, tertiary: 6, minor: 4.5, service: 3.5, track: 3, path: 1.5, rail: 4 } as Record<string, number>,
  pohon: {
    /** jarak antarpohon di tepi jalan dan peluang ada pohon di tiap tempat */
    jarakM: { trunk: 13, primary: 13, secondary: 14, tertiary: 15, minor: 17, service: 22 } as Record<string, number>,
    peluang: { trunk: 0.8, primary: 0.8, secondary: 0.75, tertiary: 0.7, minor: 0.42, service: 0.18 } as Record<string, number>,
    /** jarak pohon dari tepi badan jalan */
    tepiM: 1.8,
    /** sebaran di lahan hijau (landcover/landuse/park): jarak kisi dan peluang */
    hijauJarakM: { wood: 8, forest: 8, grass: 13, cemetery: 10, park: 11, garden: 11 } as Record<string, number>,
    hijauPeluang: { wood: 0.75, forest: 0.75, grass: 0.32, cemetery: 0.45, park: 0.55, garden: 0.5 } as Record<string, number>,
    tinggiM: [5, 11] as const,
    lebarM: [3.4, 6.4] as const,
    /** bagian pohon berbentuk kerucut (cemara) */
    cemara: 0.16,
    maks: 2600,
  },
  lampu: {
    jarakM: { trunk: 30, primary: 30, secondary: 34, tertiary: 38, minor: 46 } as Record<string, number>,
    peluang: { trunk: 1, primary: 1, secondary: 1, tertiary: 0.9, minor: 0.5 } as Record<string, number>,
    tepiM: 0.6,
    maks: 650,
    /** tiang lampu digambar sedikit lebih besar dari ukuran nyata supaya terbaca */
    skalaTampil: 1.3,
  },
  mobil: {
    /** satu mobil tiap sekian meter jalan per kelas */
    meterPerMobil: { motorway: 70, trunk: 80, primary: 95, secondary: 120, tertiary: 150, minor: 380 } as Record<string, number>,
    /** kecepatan (m/detik) dan jarak lajur dari as jalan (lajur kiri, lalu lintas Indonesia) */
    lajuMps: { motorway: 17, trunk: 14, primary: 12, secondary: 10, tertiary: 8.5, minor: 6 } as Record<string, number>,
    lajurM: { motorway: 3, trunk: 2.6, primary: 2.2, secondary: 1.9, tertiary: 1.6, minor: 1.1 } as Record<string, number>,
    maks: 90,
    /** mobil digambar sedikit lebih besar dari ukuran nyata (4,3 m) supaya terbaca di zoom terdekat */
    skalaTampil: 1.4,
    /** jeda antargambar saat mobil berjalan (ms): sekitar 30 kali per detik, 15 kali di perangkat hemat
     *  (prosesor ≤ 4 inti, memori ≤ 4 GB, atau mode hemat data) supaya ponsel lama tidak cepat panas */
    selangMs: 33,
    selangHematMs: 66,
  },
} as const
/** Citra satelit (Esri World Imagery). Atribusi wajib tampil. Untuk layanan produksi berskala besar,
 *  pakai kunci ArcGIS atau penyedia citra berlisensi. */
export const SATELIT = {
  url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
  atribusi: 'Citra © Esri, Maxar, Earthstar Geographics',
  maxzoom: 19,
} as const
/** Peta mini jaringan air minum di laporan dan PDF: kotak radius ini (m) di sekitar titik. */
export const RADIUS_PETA_AIR_M = 250
/** Warna lapis air: pipa utama, pipa pembagi, dan sel yang turun cepat tanpa jaringan dalam jangkauan. */
export const WARNA_AIR = { transmisi: '#0b4f9c', distribusi: '#2b8be0', tanpa: '#c2185b' } as const

/** ASUMSI tanda tren: laju garis lurus PAROH_TRIWULAN epoch pertama dibanding PAROH_TRIWULAN epoch
 *  terakhir (14 triwulan, sekitar 3,5 tahun). Selisih lebih dari TREN_AMBANG_CM cm/tahun = mempercepat,
 *  kurang dari minusnya = melambat. Sama dengan uji mundur tim (pantau-ambles-olah/analisis-juri.js). */
export const TREN_AMBANG_CM = 1
export const PAROH_TRIWULAN = 14

/** Batasan produk. Wajib tampil di laporan, PDF, dan halaman metode.
 *  titik=true: angka dari blok piksel di sekitar titik; false: rata-rata kelurahan. */
export function batasan(titik: boolean, lebarBlokM = 240): string[] {
  return [
    titik
      ? `Laporan ini menggambarkan blok sekitar ${lebarBlokM} m di sekitar titik, bukan satu bangunan.`
      : 'Laporan ini bersifat kawasan (kelurahan), bukan per bangunan.',
    ...BATASAN_UMUM,
  ]
}

const BATASAN_UMUM: string[] = [
  'Kategori bukan jaminan bahwa suatu rumah aman atau tidak aman.',
  'Tidak menggantikan pemeriksaan legalitas tanah, survei geoteknik, penilaian bangunan, atau prosedur pembiayaan resmi.',
  'Proyeksi adalah perpanjangan tren masa lalu. Tren bisa berubah, jadi selalu dibaca "jika tren bertahan".',
  'Informasi ini untuk membantu adaptasi, bukan dasar menolak pengajuan KPR.',
]

export const PRINSIP = 'Informasi untuk adaptasi, bukan penolakan.'
