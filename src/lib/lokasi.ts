// Bacaan satu lokasi: dari blok piksel di sekitar titik, atau dari kelurahan bila data tanpa grid.
import { cariKawasanDiTitik } from './data'
import { airDi, statistikTitik, type Grid } from './grid'
import { hitungTren, type Tren } from './tren'
import type { Kawasan, Position } from './types'

export const LABEL_TITIK = 'Titik pilihan'

export interface Bacaan {
  /** titik = angka dari blok piksel di sekitar titik; kawasan = rata-rata kelurahan (data tanpa grid) */
  mode: 'titik' | 'kawasan'
  /** kelurahan tempat titik berada, dengan agregat aslinya */
  kelurahan: Kawasan
  /** angka yang dilaporkan. Berbentuk Kawasan supaya komponen laporan dan PDF dipakai ulang. */
  data: Kawasan
  /** mode titik: jumlah piksel blok yang berada di dalam wilayah */
  nBlok: number
  /** arah tren; null bila data tidak memadai atau deret belum dimuat */
  tren: Tren | null
  /** jaringan air minum di titik menurut lapis wilayah (mis. RDTR Pekalongan); null bila wilayah tanpa data jaringan */
  air: { ada: boolean; lebarM: number; judul: string } | null
}

function bacaAir(grid: Grid, lngLat: Position): Bacaan['air'] {
  const ada = airDi(grid, lngLat)
  const info = grid.kepala.air
  return ada == null || !info ? null : { ada, lebarM: info.lebarM, judul: info.judul }
}

/** null bila titik berada di luar wilayah uji. */
export function bacaLokasi(lngLat: Position, kawasan: Kawasan[], grid: Grid | null): Bacaan | null {
  const kelurahan = cariKawasanDiTitik(lngLat, kawasan)
  if (!kelurahan) return null
  if (!grid) return { mode: 'kawasan', kelurahan, data: kelurahan, nBlok: 0, tren: kelurahan.memadai ? hitungTren(kelurahan.deret) : null, air: null }
  const s = statistikTitik(grid, lngLat)
  return {
    mode: 'titik',
    kelurahan,
    nBlok: s.nBlok,
    tren: s.memadai ? s.tren : null,
    air: bacaAir(grid, lngLat),
    data: { ...kelurahan, laju: s.laju, sigma: s.sigma, sebaran: s.sebaran, nPiksel: s.nPiksel, koherensi: null, memadai: s.memadai, deret: s.deret },
  }
}

/** Kunci stabil sebuah titik (5 desimal, sekitar 1 m): untuk daftar banding dan key React. */
export const kunciTitik = (p: Position): string => `${p[1].toFixed(5)},${p[0].toFixed(5)}`
