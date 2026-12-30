// State aplikasi (zustand). Satu sumber kebenaran untuk dataset, grid piksel, pilihan lokasi,
// tenor, ambang kategori, daftar banding, dan tampilan peta.
import { useMemo } from 'react'
import { create } from 'zustand'
import { ADAPTASI_HARGA_MAKS, ADAPTASI_LUAS_BATAS, ADAPTASI_LUAS_M2, ADAPTASI_TINGGI_BATAS, ADAPTASI_TINGGI_CM, DEFAULT_TENOR, DEFAULT_THRESHOLDS, MAKS_BANDING, THRESHOLD_LIMITS } from './config'
import { ambilDatasetDemo, cariKawasanDiTitik, indeksKawasan } from './data'
import { sorotanWilayah } from './gazetteer'
import { ambilDeret, ambilGrid, ambilIndeksUbin, ambilUbinDi, type Grid } from './grid'
import { ambilGarisAir, type RuasAir } from './jaringan'
import { berpotongan, luasM2 } from './ukur'
import { ambilKonteks, JENIS_LAPIS, type JenisLapis, type LapisKonteks } from './konteks'
import { bacaLokasi, kunciTitik, LABEL_TITIK, type Bacaan } from './lokasi'
import { terpasang } from './pasang'
import { urlWilayah, WILAYAH_AWAL, wilayahDiTitik, type IdWilayah } from './wilayah'
import type { AsalPilihan, Dataset, DatasetMeta, Kawasan, ModePeta, Position, Selection, Tema, Tenor, Thresholds, TitikBanding } from './types'

let indeks = new Map<string, Kawasan>()

/** Ambil kawasan dari indeks (di luar React). */
export function kawasanById(id: string | null | undefined): Kawasan | null {
  return id ? (indeks.get(id) ?? null) : null
}

function temaAwal(): Tema {
  if (typeof document === 'undefined') return 'light'
  return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light'
}

function rapikanAmbang(t: Thresholds): Thresholds {
  const { min, max, step } = THRESHOLD_LIMITS
  const snap = (v: number) => Math.round(Math.min(max, Math.max(min, v)) / step) * step
  let sedang = snap(t.sedang)
  let tinggi = snap(t.tinggi)
  if (tinggi <= sedang) {
    if (sedang + step <= max) tinggi = sedang + step
    else sedang = tinggi - step
  }
  return { sedang, tinggi }
}

export interface AppState {
  status: 'memuat' | 'siap' | 'gagal'
  galat: string | null
  meta: DatasetMeta | null
  kawasan: Kawasan[]
  /** Grid piksel. null = data tanpa grid (mis. unggahan per kelurahan): laporan memakai rata-rata kelurahan. */
  grid: Grid | null
  /** Naik setiap dataset diganti; dipakai peta untuk setData. */
  versiData: number
  /** Naik saat grid diganti atau deret waktunya selesai dimuat. */
  versiGrid: number
  thresholds: Thresholds
  tenor: Tenor
  selection: Selection | null
  /** Titik yang dibandingkan (maks MAKS_BANDING) */
  banding: TitikBanding[]
  tema: Tema
  modePeta: ModePeta
  tigaD: boolean
  /** Citra satelit sebagai peta dasar. Saat mengukur rumah, citra selalu tampil. */
  satelit: boolean
  /** Tampilan 3D di sekitar titik: false = simulasi tanah turun, true = bangunan setinggi perkiraan turun tanah */
  bangunanRawan: boolean
  /** Naik setiap tombol "Putar ulang simulasi" ditekan: simulasi turun tanah di peta diputar dari awal. */
  ulangSimulasi: number
  /** Lapis konteks yang sudah termuat (pola ruang, geologi). Tidak bergantung pada dataset laju. */
  konteks: Partial<Record<JenisLapis, LapisKonteks>>
  /** Lapis konteks yang ditampilkan di peta. null = hanya laju. */
  lapisKonteks: JenisLapis | null
  /** Wilayah yang sedang dibuka. Semua data (kelurahan, grid, konteks) milik wilayah ini. */
  wilayah: IdWilayah
  /** Rencana Adaptasi: tinggi sekali peninggian (cm), isian pengguna dengan bawaan ADAPTASI_TINGGI_CM */
  tinggiPeninggian: number
  /** Rencana Adaptasi: luas lantai (m²), bawaan ADAPTASI_LUAS_M2 */
  luasLantai: number
  /** Rencana Adaptasi: harga per m² sekali peninggian (Rp). null = belum diisi; tidak ada nilai bawaan */
  hargaM2: number | null
  /** Lapis jaringan air minum menurut RDTR di peta (A3). Hanya berarti bila grid wilayah punya lapis air. */
  lapisAir: boolean
  /** Garis jaringan air wilayah ini. null sampai diminta (lapis peta atau peta mini laporan). */
  garisAir: RuasAir[] | null
  /** Mode ukur luas rumah di peta: sudut yang sudah diketuk. null = tidak sedang mengukur.
   *  dariBangunan: bentuk diambil dari peta bangunan; manual: ketukan selalu menambah sudut. */
  ukur: { titik: Position[]; dariBangunan: boolean; manual: boolean } | null
  /** Bentuk rumah dari ukur terakhir (tampil di peta). null bila luas diketik. */
  bentukRumah: Position[] | null
  /** Naik setiap tombol "Lihat di peta" ditekan: peta mendekat ke titik, lembar ponsel turun. */
  fokusPeta: number

  muatDemo: () => Promise<void>
  /** Pindah wilayah: muat datanya; pilihan titik dipertahankan hanya bila ada di wilayah baru. */
  pilihWilayah: (w: IdWilayah) => Promise<void>
  pakaiDataset: (ds: Dataset, grid?: Grid | null) => void
  pilihTitik: (lngLat: Position, asal: AsalPilihan, label?: string) => void
  pilihKawasan: (id: string, asal: AsalPilihan) => void
  tutupLaporan: () => void
  setTenor: (t: Tenor) => void
  setThresholds: (t: Thresholds) => void
  resetThresholds: () => void
  toggleBanding: (t: TitikBanding) => void
  kosongkanBanding: () => void
  setTema: (t: Tema) => void
  setModePeta: (m: ModePeta) => void
  setTigaD: (v: boolean) => void
  setSatelit: (v: boolean) => void
  putarSimulasi: () => void
  setBangunanRawan: (v: boolean) => void
  setLapisKonteks: (l: JenisLapis | null) => void
  setTinggiPeninggian: (cm: number) => void
  setLuasLantai: (m2: number) => void
  /** null atau 0 mengosongkan isian */
  setHargaM2: (rp: number | null) => void
  /** Nyalakan atau matikan lapis jaringan air; garisnya dimuat saat pertama dinyalakan. */
  setLapisAir: (v: boolean) => void
  /** Pengguna mematikan lapis air: tetap mati saat titik lain dipilih. */
  matikanLapisAir: () => void
  muatGarisAir: () => Promise<void>
  mulaiUkur: () => void
  setTitikUkur: (titik: Position[], dariBangunan?: boolean) => void
  /** Kosongkan gambar dan gambar sudut demi sudut (tanpa mengambil bentuk bangunan). */
  gambarSendiri: () => void
  /** Tampilkan satu lapis (jaringan air atau lapis konteks) di peta dan dekatkan peta ke titik terpilih. */
  tampilkanDiPeta: (l: 'air' | JenisLapis) => void
  /** Akhiri mode ukur. pakai = true: luas gambar jadi luas lantai. true bila luas dipakai. */
  selesaiUkur: (pakai: boolean) => boolean
}

let mintaKe = 0
/** grid yang garis jaringannya sedang atau sudah dimuat (mencegah unduhan ganda) */
let garisDimuat: Grid | null = null
let janjiGaris: Promise<void> | null = null
/** Pengguna mematikan lapis jaringan air lewat legenda: jangan dinyalakan otomatis lagi. */
let airDimatikan = false
/** Lapis jaringan air menyala sendiri saat laporan dibuka di wilayah yang punya datanya (A3 dipetakan, bukan hanya teks). */
const airOtomatis = (grid: Grid | null) => !airDimatikan && !!grid?.air && !!grid.kepala.berkas.airGaris
/** Wilayah milik data yang sedang terpasang; beda dengan state.wilayah selama data wilayah baru dimuat. */
let wilayahTermuat: IdWilayah | null = null

export const useApp = create<AppState>()((set, get) => ({
  status: 'memuat',
  galat: null,
  meta: null,
  kawasan: [],
  grid: null,
  versiData: 0,
  versiGrid: 0,
  thresholds: DEFAULT_THRESHOLDS,
  tenor: DEFAULT_TENOR,
  selection: null,
  banding: [],
  tema: temaAwal(),
  modePeta: 'laju',
  // peta dibuka tegak dari atas; memilih lokasi langsung memiringkan peta (3D). Tombol 3D/2D tetap bisa dipakai.
  tigaD: false,
  satelit: false,
  bangunanRawan: false,
  ulangSimulasi: 0,
  konteks: {},
  lapisKonteks: null,
  wilayah: WILAYAH_AWAL,
  tinggiPeninggian: ADAPTASI_TINGGI_CM,
  luasLantai: ADAPTASI_LUAS_M2,
  hargaM2: null,
  lapisAir: false,
  garisAir: null,
  ukur: null,
  bentukRumah: null,
  fokusPeta: 0,

  muatDemo: async () => {
    const w = get().wilayah
    const url = urlWilayah(w)
    // permintaan lama yang selesai belakangan tidak boleh menimpa wilayah yang baru dipilih
    const ke = ++mintaKe
    set({ status: 'memuat', galat: null, konteks: {} })
    try {
      const [ds, grid] = await Promise.all([ambilDatasetDemo(url.kawasan), ambilGrid(url.grid)])
      if (ke !== mintaKe) return
      get().pakaiDataset(ds, grid)
      wilayahTermuat = w
      // Lapis konteks tidak wajib dan jauh lebih besar dari data utama (ratusan KB): dimuat setelah kawasan
      // dan grid terpasang, supaya peta laju di ponsel tidak menunggu unduhan yang berebut sinyal.
      for (const j of JENIS_LAPIS) {
        const u = url.konteks[j]
        if (!u) continue
        void ambilKonteks(j, u).then((l) => {
          if (l && ke === mintaKe) set((s) => ({ konteks: { ...s.konteks, [j]: l } }))
        })
      }
      // deret waktu adalah file terbesar: dimuat setelah peta dan laju tampil
      if (grid) void muatDeretGrid(grid, url.grid)
    } catch (e) {
      if (ke !== mintaKe) return
      const galat = e instanceof Error ? e.message : 'Gagal memuat data.'
      // data wilayah lama tidak boleh tetap tampil di bawah nama wilayah baru
      if (wilayahTermuat !== w) {
        indeks = new Map()
        wilayahTermuat = null
        set((s) => ({ status: 'gagal', galat, meta: null, kawasan: [], grid: null, selection: null, banding: [], versiData: s.versiData + 1, versiGrid: s.versiGrid + 1 }))
      } else set({ status: 'gagal', galat })
    }
  },

  pilihWilayah: async (w) => {
    const s = get()
    if (w === s.wilayah && s.status === 'siap') return
    const sel = s.selection
    const tetap = sel && wilayahDiTitik(sel.lngLat)?.id === w
    // banding antarwilayah belum didukung: daftar banding dikosongkan saat pindah wilayah
    set({ wilayah: w, selection: tetap ? sel : null, banding: [] })
    await get().muatDemo()
  },

  pakaiDataset: (ds, grid = null) => {
    const kawasan = indeksKawasan(ds)
    indeks = new Map(kawasan.map((k) => [k.id, k]))
    const sel = get().selection
    const k = sel ? cariKawasanDiTitik(sel.lngLat, kawasan) : null
    // Label buatan aplikasi mengikuti jenis data: per titik bila ada grid, per kelurahan bila tidak.
    // Label dari pengguna atau pencarian (mis. "Tanah Mas") dibiarkan.
    let label = sel?.label ?? ''
    if (sel && (label === LABEL_TITIK || label.startsWith('Kelurahan ') || label.startsWith('Pusat Kelurahan '))) {
      const diPusat = !!k && kunciTitik(k.pusat) === kunciTitik(sel.lngLat)
      label = grid ? (k && diPusat ? `Pusat Kelurahan ${k.nama}` : LABEL_TITIK) : k ? `Kelurahan ${k.nama}` : LABEL_TITIK
    }
    set((s) => ({
      status: 'siap',
      galat: null,
      meta: ds.metadata,
      kawasan,
      grid,
      versiData: s.versiData + 1,
      versiGrid: s.versiGrid + 1,
      banding: s.banding.filter((t) => cariKawasanDiTitik(t.lngLat, kawasan)),
      selection: sel ? { ...sel, kawasanId: k?.id ?? null, label } : null,
      // garis jaringan milik wilayah lama; lapis air tetap menyala hanya bila wilayah baru punya datanya
      garisAir: null,
      lapisAir: (s.lapisAir || (!!s.selection && airOtomatis(grid ?? null))) && !!grid?.air,
      ukur: null,
    }))
    if (get().lapisAir) void get().muatGarisAir()
  },

  pilihTitik: (lngLat, asal, label) => {
    const { kawasan, grid } = get()
    const k = cariKawasanDiTitik(lngLat, kawasan)
    // tanpa grid, angka yang tampil adalah rata-rata kelurahan: beri nama kelurahannya
    const bawaan = !grid && k ? `Kelurahan ${k.nama}` : LABEL_TITIK
    // bentuk rumah hasil ukur milik lokasi lama: dilepas, luasnya tetap sebagai isian
    // lokasi dipilih: peta langsung miring 3D supaya simulasi turun tanah di sekitarnya terlihat
    set({ selection: { lngLat, kawasanId: k?.id ?? null, label: label?.trim() || bawaan, asal }, ukur: null, bentukRumah: null, tigaD: true })
    if (airOtomatis(grid)) get().setLapisAir(true)
  },

  pilihKawasan: (id, asal) => {
    const k = kawasanById(id)
    if (!k) return
    // dengan grid, yang dibaca adalah blok piksel di pusat kelurahan, bukan rata-rata kelurahan
    const label = get().grid ? `Pusat Kelurahan ${k.nama}` : `Kelurahan ${k.nama}`
    set({ selection: { lngLat: k.pusat, kawasanId: k.id, label, asal }, ukur: null, bentukRumah: null, tigaD: true })
    if (airOtomatis(get().grid)) get().setLapisAir(true)
  },

  // laporan ditutup: peta kembali ke tampilan awal, tegak dari atas
  tutupLaporan: () => set({ selection: null, ukur: null, bentukRumah: null, tigaD: false }),
  setTenor: (tenor) => set({ tenor }),
  setThresholds: (t) => set({ thresholds: rapikanAmbang(t) }),
  resetThresholds: () => set({ thresholds: DEFAULT_THRESHOLDS }),

  toggleBanding: (t) =>
    set((s) => {
      const kunci = kunciTitik(t.lngLat)
      if (s.banding.some((x) => kunciTitik(x.lngLat) === kunci)) return { banding: s.banding.filter((x) => kunciTitik(x.lngLat) !== kunci) }
      if (s.banding.length >= MAKS_BANDING || !cariKawasanDiTitik(t.lngLat, s.kawasan)) return s
      return { banding: [...s.banding, { lngLat: t.lngLat, label: t.label }] }
    }),
  kosongkanBanding: () => set({ banding: [] }),

  setTema: (tema) => {
    if (typeof document !== 'undefined') {
      document.documentElement.setAttribute('data-theme', tema)
      // warna bilah status di aplikasi terpasang mengikuti tema aplikasi, bukan tema sistem ponsel
      // (selama layar pembuka masih tampil, warnanya tetap navy)
      if (!document.getElementById('pembuka')) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', tema === 'dark' ? '#0b1220' : '#f1f4f8')
      try {
        localStorage.setItem('pa-tema', tema)
      } catch {
        /* penyimpanan lokal tidak tersedia: abaikan */
      }
    }
    set({ tema })
  },
  setModePeta: (modePeta) => set({ modePeta }),
  setTigaD: (tigaD) => set({ tigaD }),
  setSatelit: (satelit) => set({ satelit }),
  putarSimulasi: () => set((s) => ({ ulangSimulasi: s.ulangSimulasi + 1 })),
  setBangunanRawan: (bangunanRawan) => set({ bangunanRawan }),
  setLapisKonteks: (lapisKonteks) => set({ lapisKonteks }),
  setTinggiPeninggian: (cm) => {
    if (!Number.isFinite(cm)) return
    const { min, max } = ADAPTASI_TINGGI_BATAS
    set({ tinggiPeninggian: Math.min(max, Math.max(min, Math.round(cm))) })
  },
  setLuasLantai: (m2) => {
    if (!Number.isFinite(m2)) return
    const { min, max } = ADAPTASI_LUAS_BATAS
    // luas diketik: bentuk hasil ukur tidak lagi mewakili isian
    set({ luasLantai: Math.min(max, Math.max(min, Math.round(m2))), bentukRumah: null })
  },
  setHargaM2: (rp) => set({ hargaM2: rp != null && Number.isFinite(rp) && rp > 0 ? Math.min(ADAPTASI_HARGA_MAKS, Math.round(rp)) : null }),

  setLapisAir: (v) => {
    if (v) airDimatikan = false
    set({ lapisAir: v })
    if (v) void get().muatGarisAir()
  },
  matikanLapisAir: () => {
    airDimatikan = true
    set({ lapisAir: false })
  },
  muatGarisAir: () => {
    const { grid, garisAir, wilayah } = get()
    const nama = grid?.kepala.berkas.airGaris
    if (!grid || !nama || garisAir) return Promise.resolve()
    // pemanggil kedua (mis. PDF) menunggu unduhan yang sama
    if (garisDimuat === grid && janjiGaris) return janjiGaris
    garisDimuat = grid
    const url = urlWilayah(wilayah).grid
    janjiGaris = ambilGarisAir(url.slice(0, url.lastIndexOf('/') + 1) + nama)
      .catch(() => null)
      .then((ruas) => {
        // wilayah sudah berganti selama memuat: abaikan; gagal: boleh dicoba lagi
        if (get().grid === grid && ruas) set({ garisAir: ruas })
        else if (garisDimuat === grid) garisDimuat = null
      })
    return janjiGaris
  },
  mulaiUkur: () => set({ ukur: { titik: [], dariBangunan: false, manual: false } }),
  setTitikUkur: (titik, dariBangunan = false) => set((s) => ({ ukur: { titik, dariBangunan, manual: s.ukur?.manual ?? false } })),
  gambarSendiri: () => set({ ukur: { titik: [], dariBangunan: false, manual: true } }),
  tampilkanDiPeta: (l) => {
    // satu lapis sekali tampil supaya peta tetap terbaca
    if (l === 'air') {
      set((s) => ({ lapisAir: true, lapisKonteks: null, fokusPeta: s.fokusPeta + 1 }))
      void get().muatGarisAir()
    } else set((s) => ({ lapisKonteks: l, lapisAir: false, fokusPeta: s.fokusPeta + 1 }))
  },
  selesaiUkur: (pakai) => {
    const u = get().ukur
    const luas = u ? luasM2(u.titik) : 0
    const { min, max } = ADAPTASI_LUAS_BATAS
    const sah = pakai && !!u && u.titik.length >= 3 && luas >= min && luas <= max && !berpotongan(u.titik)
    set(sah ? { ukur: null, luasLantai: Math.round(luas), bentukRumah: u!.titik } : { ukur: null })
    return sah
  },
}))

/** Deret waktu grid: per ubin bila tersedia (hanya blok titik yang tampil diunduh), bila tidak seluruh file. */
async function muatDeretGrid(grid: Grid, urlGrid: string): Promise<void> {
  if (await ambilIndeksUbin(grid, urlGrid)) {
    if (useApp.getState().grid !== grid) return
    urlGridAktif = { grid, url: urlGrid }
    muatUbinTampil()
    // aplikasi terpasang dipakai juga tanpa sinyal: deret seluruh wilayah menyusul saat peramban senggang
    if (terpasang()) jadwalkanDeretPenuh(grid, urlGrid)
    return
  }
  if ((await ambilDeret(grid, urlGrid)) && useApp.getState().grid === grid) useApp.setState((s) => ({ versiGrid: s.versiGrid + 1 }))
}

let urlGridAktif: { grid: Grid; url: string } | null = null

/** Unduh deret seluruh wilayah (satu file, sama dengan sebelum ada ubin) setelah peta dan laporan siap, supaya
 *  grafik semua titik tetap ada saat luring. Hanya untuk aplikasi terpasang, dan tidak saat mode hemat data. */
function jadwalkanDeretPenuh(grid: Grid, urlGrid: string): void {
  const nav = navigator as Navigator & { connection?: { saveData?: boolean } }
  if (grid.deret || nav.connection?.saveData) return
  const mulai = () => {
    if (useApp.getState().grid !== grid || grid.deret) return
    void ambilDeret(grid, urlGrid).then((ok) => {
      if (ok && useApp.getState().grid === grid) useApp.setState((s) => ({ versiGrid: s.versiGrid + 1 }))
    })
  }
  const w = window as Window & { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number }
  setTimeout(() => (w.requestIdleCallback ? w.requestIdleCallback(mulai, { timeout: 10_000 }) : mulai()), 5000)
}

/** Muat ulang ubin deret yang gagal (tombol "Coba lagi" di laporan, atau saat sinyal kembali). */
export function muatUlangDeret(): void {
  muatUbinTampil()
}

/** Unduh ubin deret untuk titik yang tampil. Titik terpilih dan daftar banding lebih dulu, lokasi contoh menyusul;
 *  versiGrid naik sekali per kelompok (bukan per ubin), supaya kartu dan laporan tidak digambar ulang berkali-kali. */
function muatUbinTampil(): void {
  const s = useApp.getState()
  const g = s.grid
  if (!g?.ubin) return
  const kelompok: Position[][] = [[...(s.selection ? [s.selection.lngLat] : []), ...s.banding.map((t) => t.lngLat)], sorotanWilayah(s.wilayah).map((t) => t.lngLat)]
  for (const titik of kelompok) {
    if (!titik.length) continue
    void Promise.all(titik.map((p) => ambilUbinDi(g, p))).then((hasil) => {
      if (hasil.some(Boolean) && useApp.getState().grid === g) useApp.setState((x) => ({ versiGrid: x.versiGrid + 1 }))
    })
  }
}

// titik baru dipilih, banding bertambah, atau wilayah/grid berganti: ubin deret yang belum ada diunduh
useApp.subscribe((s, p) => {
  if (s.grid !== p.grid || s.selection !== p.selection || s.banding !== p.banding || s.wilayah !== p.wilayah) muatUbinTampil()
})

if (typeof window !== 'undefined') {
  // sinyal kembali: ubin yang tadi gagal dicoba lagi tanpa perlu klik ulang
  window.addEventListener('online', muatUbinTampil)
  // baru dipasang dari tab peramban: siapkan deret seluruh wilayah untuk dipakai tanpa sinyal
  window.addEventListener('appinstalled', () => {
    const a = urlGridAktif
    if (a && useApp.getState().grid === a.grid) jadwalkanDeretPenuh(a.grid, a.url)
  })
}

/** Hook: bacaan untuk satu titik (blok piksel bila ada grid, kelurahan bila tidak). null = di luar wilayah. */
export function useBacaan(lngLat: Position | null | undefined): Bacaan | null {
  const kawasan = useApp((s) => s.kawasan)
  const grid = useApp((s) => s.grid)
  const versiGrid = useApp((s) => s.versiGrid)
  const lon = lngLat?.[0]
  const lat = lngLat?.[1]
  // versiGrid ikut jadi kunci: deret waktu dipasang ke objek grid yang sama setelah selesai dimuat
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => (lon == null || lat == null ? null : bacaLokasi([lon, lat], kawasan, grid)), [lon, lat, kawasan, grid, versiGrid])
}

/** Jembatan non-reaktif ke peta: gambar untuk PDF dan perintah kamera dari tombol kontrol. */
export const jembatanPeta: {
  ambilGambar: (() => string | null) | null
  zoom: ((delta: number) => void) | null
  aturUlang: (() => void) | null
} = { ambilGambar: null, zoom: null, aturUlang: null }
