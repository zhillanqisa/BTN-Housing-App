// Ringkasan lintas wilayah (public/data/ringkasan-wilayah.json, ditulis scripts/ringkasan-wilayah.mjs).
// Dipakai kartu Perbandingan wilayah dan kartu Paparan & air tanah di Dashboard.
import { useEffect, useState } from 'react'
import { fmt } from './format'
import { adalahIdWilayah, urlRingkasan, type IdWilayah } from './wilayah'

export interface ZonaHunian {
  /** nama zona di peta pola ruang, mis. "Perumahan" atau "Kawasan Permukiman" */
  nama: string
  lapis: 'rdtr' | 'rtrw'
  sumber: string | null
  skala: string | null
  pikselTerukur: number
  cakupan: number | null
  /** persen piksel terukur di zona ini yang turun minimal 4 cm/tahun */
  persenTinggi: number | null
  luasMin4Km2: number | null
}

export interface UjiMundur {
  pikselDiuji: number
  persenTetap: number | null
  persenMelambat: number | null
  persenMempercepat: number | null
  lajuAwalMedian: number | null
  lajuAkhirMedian: number | null
  /** tebakan dikurangi ukuran, cm (positif = tebakan garis lurus lebih besar) */
  galatMedianCm: number | null
  galatAbsMedianCm: number | null
  galatRelatifMedian: number | null
  /** penurunan terukur selama paruh akhir, cm */
  turunSetelahMedianCm: number | null
  persenTebakanLebihBesar: number | null
  periodeAwal: [number, number]
  periodeAkhir: [number, number]
}

export interface AirPerpipaan {
  /** luas blok yang turun minimal 4 cm/tahun tanpa jaringan air minum dalam sekitar 120 m (menurut RDTR) */
  tanpaMin4Km2: number | null
  /** persen piksel >= 4 cm/tahun yang berada dalam sekitar 120 m dari jaringan */
  persenDalamJaringan: number | null
  sumber: string | null
}

export interface Paparan {
  zonaHunian: ZonaHunian | null
  ujiMundur: UjiMundur | null
  air: AirPerpipaan | null
}

export interface BarisRingkasan {
  id: IdWilayah
  status: 'olahan' | 'belum'
  nama?: string
  periode?: [string, string] | null
  lulusGerbang?: boolean | null
  nKelurahan?: number
  nKelurahanMemadai?: number
  nKelurahanTinggi?: number
  tercepat?: { nama: string; kecamatan: string; laju: number }[]
  piksel?: { persenTerukur: number; p95: number | null; maks: number | null; luasKm2: { min2: number | null; min4: number | null } }
  paparan?: Paparan
}

/** Di bawah jumlah piksel ini, hasil uji mundur diberi catatan sampel kecil. */
const SAMPEL_KECIL = 500
const tahun = (p: [number, number]) => `${Math.floor(p[0])}–${Math.floor(p[1])}`

/** Hasil uji mundur dalam bahasa awam. */
export function kalimatUji(u: UjiMundur): string {
  const kalimat = [
    `Tebakan dari tren ${tahun(u.periodeAwal)} untuk akhir ${Math.floor(u.periodeAkhir[1])} meleset sekitar ${fmt(u.galatAbsMedianCm ?? 0, 1)} cm dari ${fmt(u.turunSetelahMedianCm ?? 0, 1)} cm yang benar-benar turun (${fmt(Math.round(100 * (u.galatRelatifMedian ?? 0)))}%).`,
  ]
  const besar = u.persenTebakanLebihBesar ?? 50
  if (besar > 75) kalimat.push((u.persenMelambat ?? 0) >= 50 ? 'Tebakan cenderung kebesaran karena lajunya melambat.' : 'Tebakan cenderung kebesaran.')
  else if (besar < 25) kalimat.push((u.persenMempercepat ?? 0) > 0 ? 'Tebakan cenderung kekecilan karena sebagian lajunya makin cepat.' : 'Tebakan cenderung kekecilan.')
  if (u.pikselDiuji < SAMPEL_KECIL) kalimat.push(`Sampel kecil: ${fmt(u.pikselDiuji)} piksel.`)
  return kalimat.join(' ')
}

let simpanan: Promise<BarisRingkasan[] | null> | null = null

/** Muat ringkasan sekali per kunjungan. null bila file tidak ada atau rusak. */
export function ambilRingkasan(): Promise<BarisRingkasan[] | null> {
  simpanan ??= fetch(urlRingkasan())
    .then((r) => (r.ok ? r.json() : null))
    .then((j: { wilayah?: BarisRingkasan[] } | null) => (Array.isArray(j?.wilayah) ? j.wilayah.filter((w) => adalahIdWilayah(w.id)) : null))
    .catch(() => null)
  // gagal tidak disimpan: kunjungan berikutnya mencoba lagi
  void simpanan.then((h) => {
    if (!h) simpanan = null
  })
  return simpanan
}

/** Hook: ringkasan semua wilayah. undefined = sedang dimuat, null = tidak tersedia. */
export function useRingkasan(): BarisRingkasan[] | null | undefined {
  const [data, setData] = useState<BarisRingkasan[] | null | undefined>(undefined)
  useEffect(() => {
    let hidup = true
    void ambilRingkasan().then((d) => hidup && setData(d))
    return () => {
      hidup = false
    }
  }, [])
  return data
}
