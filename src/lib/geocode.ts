// Pencarian lokasi: (1) luring dari daftar lokasi contoh + nama kelurahan,
// (2) daring lewat Nominatim, HANYA saat pengguna menekan Cari
// (kebijakan Nominatim: tanpa autocomplete, maksimal 1 permintaan per detik),
// dengan Photon sebagai cadangan dan hasil disimpan di perangkat (lihat cariAlamat).
import { CARI_ALAMAT, NOMINATIM } from './config'
import type { Tempat } from './gazetteer'
import type { Kawasan, Position } from './types'

export interface HasilCari {
  kunci: string
  label: string
  sub: string
  lngLat: Position
  sumber: 'lokal' | 'nominatim' | 'photon'
  kawasanId?: string
  perkiraan?: boolean
}

export function normal(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

/** Saran instan tanpa jaringan. */
export function cariLokal(q: string, kawasan: Kawasan[], maks = 6, tempat: Tempat[] = []): HasilCari[] {
  const n = normal(q).replace(/^(kelurahan|kel|kecamatan|kec|desa)\s+/, '')
  if (n.length < 2) return []
  const skor = (nama: string): number => {
    const m = normal(nama)
    if (m === n) return 3
    if (m.startsWith(n)) return 2
    return m.includes(n) ? 1 : 0
  }
  const calon: { s: number; h: HasilCari }[] = []
  for (const t of tempat) {
    const s = skor(t.label)
    if (s) {
      calon.push({
        s: s + 0.5,
        h: {
          kunci: `g-${t.label}`,
          label: t.label,
          sub: t.perkiraan ? 'Lokasi contoh, titik perkiraan' : 'Lokasi contoh',
          lngLat: t.lngLat,
          sumber: 'lokal',
          perkiraan: t.perkiraan,
        },
      })
    }
  }
  for (const k of kawasan) {
    const s = skor(k.nama)
    if (s) {
      calon.push({
        s,
        h: { kunci: `k-${k.id}`, label: `Kelurahan ${k.nama}`, sub: `Kecamatan ${k.kecamatan}`, lngLat: k.pusat, sumber: 'lokal', kawasanId: k.id },
      })
    }
  }
  return calon
    .sort((a, b) => b.s - a.s || a.h.label.localeCompare(b.h.label))
    .slice(0, maks)
    .map((c) => c.h)
}

let terakhir = 0

/** Cari alamat lewat Nominatim, dibatasi ke kotak wilayah yang sedang dipilih. */
export async function cariNominatim(q: string, signal?: AbortSignal, viewbox: string = NOMINATIM.viewbox): Promise<HasilCari[]> {
  const jeda = 1100 - (Date.now() - terakhir)
  if (jeda > 0) await new Promise((r) => setTimeout(r, jeda))
  terakhir = Date.now()

  const u = new URL(NOMINATIM.url)
  u.search = new URLSearchParams({
    format: 'jsonv2',
    q,
    limit: '5',
    countrycodes: 'id',
    viewbox,
    bounded: '1',
    'accept-language': 'id',
  }).toString()

  const res = await fetch(u, { signal, headers: { Accept: 'application/json' } })
  if (!res.ok) throw new GalatLayanan('Nominatim', res.status)
  const data: unknown = await res.json()
  if (!Array.isArray(data)) return []

  const hasil: HasilCari[] = []
  data.forEach((d: unknown, i: number) => {
    if (typeof d !== 'object' || d === null) return
    const o = d as Record<string, unknown>
    const lat = Number(o.lat)
    const lon = Number(o.lon)
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return
    const bagian = String(o.display_name ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
    const label = String(o.name || bagian[0] || q)
    hasil.push({
      kunci: `n-${i}-${lat}-${lon}`,
      label,
      sub: bagian
        .filter((b) => b !== label)
        .slice(0, 3)
        .join(', '),
      lngLat: [lon, lat],
      sumber: 'nominatim',
    })
  })
  return hasil
}

/** Galat dari layanan pencarian, membawa kode HTTP (0 bila tidak ada jawaban). */
export class GalatLayanan extends Error {
  constructor(
    readonly layanan: string,
    readonly kode: number,
  ) {
    super(`${layanan} ${kode}`)
  }
}

/** Cari alamat lewat Photon, dibatasi ke kotak wilayah. viewbox: barat,utara,timur,selatan (format Nominatim). */
export async function cariPhoton(q: string, signal?: AbortSignal, viewbox: string = NOMINATIM.viewbox): Promise<HasilCari[]> {
  const [barat, utara, timur, selatan] = viewbox.split(',')
  const u = new URL(CARI_ALAMAT.photon)
  // lang=default: nama setempat (Jawa Tengah), bukan bahasa peramban (Central Java)
  u.search = new URLSearchParams({ q, limit: '5', bbox: [barat, selatan, timur, utara].join(','), lang: 'default' }).toString()
  const res = await fetch(u, { signal, headers: { Accept: 'application/json' } })
  if (!res.ok) throw new GalatLayanan('Photon', res.status)
  const data: unknown = await res.json()
  const fitur = typeof data === 'object' && data !== null ? (data as { features?: unknown }).features : null
  if (!Array.isArray(fitur)) return []
  const hasil: HasilCari[] = []
  fitur.forEach((f: unknown, i: number) => {
    if (typeof f !== 'object' || f === null) return
    const o = f as { geometry?: { coordinates?: unknown }; properties?: Record<string, unknown> }
    const c = o.geometry?.coordinates
    if (!Array.isArray(c)) return
    const lon = Number(c[0])
    const lat = Number(c[1])
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return
    const p = o.properties ?? {}
    const teks = (k: string) => (typeof p[k] === 'string' ? (p[k] as string).trim() : '')
    const jalan = [teks('street'), teks('housenumber')].filter(Boolean).join(' ')
    const label = teks('name') || jalan || q
    const sub = [...new Set([jalan, teks('district'), teks('city') || teks('county'), teks('state')].filter((b) => b && b !== label))]
    hasil.push({ kunci: `p-${i}-${lat}-${lon}`, label, sub: sub.slice(0, 3).join(', '), lngLat: [lon, lat], sumber: 'photon' })
  })
  return hasil
}

// ---- cariAlamat: Nominatim, lalu Photon; hasil disimpan di perangkat ----

let istirahatSampai = 0
const simpananMemori = new Map<string, { t: number; h: HasilCari[] }>()
const KUNCI_SIMPAN = 'subten-cari-alamat-v1'

function bacaSimpanan(): Map<string, { t: number; h: HasilCari[] }> {
  try {
    const mentah = globalThis.localStorage?.getItem(KUNCI_SIMPAN)
    if (mentah) {
      const isi: unknown = JSON.parse(mentah)
      if (Array.isArray(isi)) for (const [k, v] of isi as [string, { t: number; h: HasilCari[] }][]) if (typeof k === 'string' && v && Array.isArray(v.h)) simpananMemori.set(k, v)
    }
  } catch {
    // penyimpanan tidak tersedia (mode privat) atau rusak: cukup simpanan di memori
  }
  return simpananMemori
}

function tulisSimpanan(kunci: string, h: HasilCari[]): void {
  const m = bacaSimpanan()
  m.delete(kunci)
  m.set(kunci, { t: Date.now(), h })
  while (m.size > CARI_ALAMAT.simpanMaks) m.delete(m.keys().next().value as string)
  try {
    globalThis.localStorage?.setItem(KUNCI_SIMPAN, JSON.stringify([...m]))
  } catch {
    // penuh atau diblokir: tetap ada di memori
  }
}

/** Gabungkan sinyal batal dari pengguna dengan batas waktu satu layanan. */
function denganBatasWaktu(signal: AbortSignal | undefined, ms: number): { signal: AbortSignal; selesai: () => void } {
  const c = new AbortController()
  const batal = () => c.abort()
  if (signal?.aborted) c.abort()
  signal?.addEventListener('abort', batal, { once: true })
  const t = setTimeout(batal, ms)
  return { signal: c.signal, selesai: () => (clearTimeout(t), signal?.removeEventListener('abort', batal)) }
}

/**
 * Cari alamat untuk kotak pencarian. Urutan: simpanan di perangkat, Nominatim, lalu Photon bila Nominatim menolak,
 * lambat, gagal dihubungi, atau tidak menemukan apa pun. Melempar galat hanya bila semua layanan gagal.
 */
export async function cariAlamat(q: string, signal?: AbortSignal, viewbox: string = NOMINATIM.viewbox): Promise<HasilCari[]> {
  const kunci = `${viewbox}|${normal(q)}`
  const ada = bacaSimpanan().get(kunci)
  if (ada && Date.now() - ada.t < CARI_ALAMAT.simpanHari * 864e5) return ada.h

  let galatAkhir: unknown = null
  let adaJawaban = false
  const layanan: [string, typeof cariNominatim][] = [
    ['nominatim', cariNominatim],
    ['photon', cariPhoton],
  ]
  for (const [nama, cari] of layanan) {
    if (nama === 'nominatim' && Date.now() < istirahatSampai) continue
    const w = denganBatasWaktu(signal, CARI_ALAMAT.batasTungguMs)
    try {
      const h = await cari(q, w.signal, viewbox)
      if (h.length) {
        tulisSimpanan(kunci, h)
        return h
      }
      adaJawaban = true
    } catch (e) {
      if (signal?.aborted) throw e
      galatAkhir = e
      if (nama === 'nominatim' && e instanceof GalatLayanan && (e.kode === 429 || e.kode === 403)) istirahatSampai = Date.now() + CARI_ALAMAT.istirahatMs
    } finally {
      w.selesai()
    }
  }
  // satu layanan menjawab "tidak ada" lebih berguna daripada galat layanan lain: tampilkan "tidak ditemukan"
  if (!adaJawaban && galatAkhir) throw galatAkhir
  return []
}

/** Untuk tes: kosongkan simpanan dan status istirahat. */
export function aturUlangCariAlamat(): void {
  istirahatSampai = 0
  terakhir = 0
  simpananMemori.clear()
  try {
    globalThis.localStorage?.removeItem(KUNCI_SIMPAN)
  } catch {
    // tidak ada penyimpanan
  }
}
