// Tanda tren di titik: apakah penurunan melambat, tetap, atau makin cepat dibanding awal periode.
// Logika sama dengan uji mundur tim (pantau-ambles-olah/analisis-juri.js): garis lurus kuadrat terkecil
// pada PAROH_TRIWULAN epoch pertama dan PAROH_TRIWULAN epoch terakhir. Untuk blok piksel, median laju
// paruh awal dan median laju paruh akhir atas piksel terukur.
import { PAROH_TRIWULAN, TREN_AMBANG_CM } from './config'
import { fmt } from './format'

export type ArahTren = 'melambat' | 'tetap' | 'mempercepat'

/** Label untuk orang awam. "Laju tetap", bukan "stabil": tanahnya tetap turun, hanya kecepatannya yang sama. */
export const LABEL_ARAH: Record<ArahTren, string> = { melambat: 'Melambat', tetap: 'Laju tetap', mempercepat: 'Makin cepat' }

export interface LajuParoh {
  /** laju paruh awal dan akhir, cm/tahun, positif = turun */
  lajuAwal: number
  lajuAkhir: number
}

export interface Tren extends LajuParoh {
  arah: ArahTren
  /** tahun desimal epoch pertama dan terakhir tiap paruh */
  periodeAwal: [number, number]
  periodeAkhir: [number, number]
}

/** Paruh terpendek yang masih bermakna (4 triwulan = 1 tahun). */
const MIN_PAROH = 4

/** Kemiringan garis lurus kuadrat terkecil. null bila kurang dari 2 titik atau waktunya tidak bervariasi. */
export function kemiringan(t: ArrayLike<number>, y: ArrayLike<number>, dari = 0, sampai = Math.min(t.length, y.length)): number | null {
  const n = sampai - dari
  if (n < 2) return null
  let st = 0
  let sy = 0
  for (let i = dari; i < sampai; i++) {
    st += t[i]!
    sy += y[i]!
  }
  const mt = st / n
  const my = sy / n
  let atas = 0
  let bawah = 0
  for (let i = dari; i < sampai; i++) {
    const dt = t[i]! - mt
    atas += dt * (y[i]! - my)
    bawah += dt * dt
  }
  return bawah > 0 ? atas / bawah : null
}

export function arahTren(lajuAwal: number, lajuAkhir: number): ArahTren {
  const d = lajuAkhir - lajuAwal
  if (d < -TREN_AMBANG_CM) return 'melambat'
  if (d > TREN_AMBANG_CM) return 'mempercepat'
  return 'tetap'
}

/** Panjang tiap paruh untuk n epoch: PAROH_TRIWULAN, atau separuh deret bila lebih pendek. 0 bila terlalu pendek. */
export function panjangParoh(n: number): number {
  const p = Math.min(PAROH_TRIWULAN, Math.floor(n / 2))
  return p >= MIN_PAROH ? p : 0
}

/** Laju paruh awal dan akhir satu deret. nilai dalam cm, negatif = turun (format deret aplikasi). */
export function lajuParoh(epoch: ArrayLike<number>, nilai: ArrayLike<number>): LajuParoh | null {
  const n = Math.min(epoch.length, nilai.length)
  const p = panjangParoh(n)
  if (!p) return null
  const a = kemiringan(epoch, nilai, 0, p)
  const b = kemiringan(epoch, nilai, n - p, n)
  if (a == null || b == null) return null
  return { lajuAwal: -a, lajuAkhir: -b }
}

function median(v: number[]): number {
  const s = [...v].sort((a, b) => a - b)
  const t = s.length >> 1
  return s.length % 2 ? s[t]! : (s[t - 1]! + s[t]!) / 2
}

function susunTren(l: LajuParoh, epoch: ArrayLike<number>): Tren {
  const n = epoch.length
  const p = panjangParoh(n)
  return {
    lajuAwal: l.lajuAwal,
    lajuAkhir: l.lajuAkhir,
    arah: arahTren(l.lajuAwal, l.lajuAkhir),
    periodeAwal: [epoch[0]!, epoch[p - 1]!],
    periodeAkhir: [epoch[n - p]!, epoch[n - 1]!],
  }
}

/** Tren satu deret [tahun, cm] (mis. rata-rata kelurahan pada data tanpa grid). null bila deret terlalu pendek. */
export function hitungTren(deret: [number, number][]): Tren | null {
  const epoch = deret.map((d) => d[0])
  const l = lajuParoh(
    epoch,
    deret.map((d) => d[1]),
  )
  return l ? susunTren(l, epoch) : null
}

/** "Laju 2020–2023: 9,0 cm/th · Laju 2023–2026: 9,2 cm/th." */
export function rincianTren(t: Tren): string {
  const th = (p: [number, number]) => `${Math.floor(p[0])}–${Math.floor(p[1])}`
  return `Laju ${th(t.periodeAwal)}: ${fmt(t.lajuAwal, 1)} cm/th · Laju ${th(t.periodeAkhir)}: ${fmt(t.lajuAkhir, 1)} cm/th.`
}

/** Arti tanda tren bagi perkiraan, dalam bahasa awam. jadwalLajuAkhir: jadwal peninggian sudah memakai laju paruh akhir. */
export function kalimatTren(t: Tren, opsi: { titik?: boolean; jadwalLajuAkhir?: boolean } = {}): string {
  const di = opsi.titik === false ? 'di kawasan ini' : 'di titik ini'
  switch (t.arah) {
    case 'melambat':
      return `Belakangan tanah ${di} turun lebih pelan dibanding awal periode. Perkiraan di laporan ini mungkin lebih besar dari kenyataan.`
    case 'mempercepat':
      return opsi.jadwalLajuAkhir
        ? `Belakangan tanah ${di} turun lebih cepat. Jadwal di atas sudah memakai kecepatan terbaru yang lebih tinggi.`
        : `Belakangan tanah ${di} turun lebih cepat dibanding awal periode. Perkiraan di laporan ini mungkin lebih kecil dari kenyataan.`
    default:
      return `Kecepatan turun ${di} hampir sama sejak ${Math.floor(t.periodeAwal[0])}, jadi perkiraan memakai kecepatan rata-rata. Angkanya ikut berubah bila data baru menunjukkan perubahan.`
  }
}

/** Tren blok: median laju paruh awal dan median laju paruh akhir atas piksel. null bila daftar kosong. */
export function trenMedian(daftar: LajuParoh[], epoch: ArrayLike<number>): Tren | null {
  if (!daftar.length || !panjangParoh(epoch.length)) return null
  return susunTren({ lajuAwal: median(daftar.map((d) => d.lajuAwal)), lajuAkhir: median(daftar.map((d) => d.lajuAkhir)) }, epoch)
}
