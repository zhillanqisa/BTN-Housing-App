// Hiasan 3D di sekitar pusat peta untuk tampilan 3D: pohon, lampu jalan, dan mobil yang berjalan.
// Hanya hiasan visual: bukan data, posisinya tidak menggambarkan pohon, lampu, atau lalu lintas sebenarnya.
// Ditempatkan dari jalan, bangunan, lahan hijau, dan air peta dasar (OpenMapTiles), memakai bilangan acak tetap
// dari posisi mutlak supaya hiasan tidak berpindah saat disusun ulang. Fungsi di sini murni (tanpa MapLibre dan
// WebGL) supaya bisa diuji. Pengaturan di DEKOR_3D (config.ts).
import { DEKOR_3D } from './config'
import type { Position } from './types'

const KELILING_BUMI = 40075016.68557849
const RAD = Math.PI / 180

// ---------- bingkai lokal ----------

/** Bingkai lokal dalam meter di sekitar titik asal: x ke timur, y ke utara. Dihitung dari koordinat Web
 *  Mercator (sama dengan peta), sehingga objek yang digambar dengan matriks peta jatuh tepat di tempatnya. */
export interface Bingkai {
  lng0: number
  lat0: number
  /** koordinat Mercator titik asal (0..1) */
  mx0: number
  my0: number
  /** satuan Mercator per meter di lintang titik asal */
  s: number
}

export const mercX = (lng: number) => (180 + lng) / 360
export const mercY = (lat: number) => (180 - (180 / Math.PI) * Math.log(Math.tan(Math.PI / 4 + (lat * RAD) / 2))) / 360

export function bingkai(pusat: Position): Bingkai {
  const [lng0, lat0] = pusat
  return { lng0, lat0, mx0: mercX(lng0), my0: mercY(lat0), s: 1 / (KELILING_BUMI * Math.cos(lat0 * RAD)) }
}

export function keLokal(b: Bingkai, lng: number, lat: number): [number, number] {
  return [(mercX(lng) - b.mx0) / b.s, (b.my0 - mercY(lat)) / b.s]
}

export function keLngLat(b: Bingkai, x: number, y: number): Position {
  const mx = b.mx0 + x * b.s
  const my = b.my0 - y * b.s
  return [mx * 360 - 180, (360 / Math.PI) * Math.atan(Math.exp((180 - my * 360) * RAD)) - 90]
}

// ---------- bilangan acak tetap ----------

/** Bilangan acak tetap di [0, 1) dari tiga bilangan bulat (hash): sama setiap kali dihitung. */
export function acak(a: number, b = 0, c = 0): number {
  let h = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul((b | 0) + 0x632be5ab, 0x165667b1) ^ Math.imul((c | 0) + 0x5bd1e995, 0x2c1b3c6d)
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b)
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35)
  h ^= h >>> 16
  return (h >>> 0) / 4294967296
}

/** Kunci posisi mutlak (sel sekitar 1 m di koordinat Mercator): sama di setiap penyusunan, tidak bergantung
 *  pada titik asal bingkai. */
const SKALA_KUNCI = 2 ** 25
function kunciMutlak(b: Bingkai, x: number, y: number): [number, number] {
  return [Math.round((b.mx0 + x * b.s) * SKALA_KUNCI), Math.round((b.my0 - y * b.s) * SKALA_KUNCI)]
}

const antara = (a: number, b: number, t: number) => a + (b - a) * t
const halus = (t: number) => {
  const u = Math.min(1, Math.max(0, t))
  return u * u * (3 - 2 * u)
}

// ---------- indeks ruang ----------

/** Indeks ruang sederhana: sel persegi berukuran tetap (meter). */
class Kisi<T> {
  private readonly sel = new Map<number, T[]>()
  constructor(private readonly ukuran: number) {}

  private kunci(i: number, j: number): number {
    return (i + 100000) * 200000 + (j + 100000)
  }

  tambah(isi: T, x0: number, y0: number, x1: number, y1: number): void {
    const u = this.ukuran
    for (let i = Math.floor(x0 / u); i <= Math.floor(x1 / u); i++)
      for (let j = Math.floor(y0 / u); j <= Math.floor(y1 / u); j++) {
        const k = this.kunci(i, j)
        const daftar = this.sel.get(k)
        if (daftar) daftar.push(isi)
        else this.sel.set(k, [isi])
      }
  }

  /** Isi sel yang menyentuh kotak [x−r, x+r] × [y−r, y+r]. Bisa berulang bila isi melintasi beberapa sel. */
  sekitar(x: number, y: number, r = 0): T[] {
    const u = this.ukuran
    const hasil: T[] = []
    for (let i = Math.floor((x - r) / u); i <= Math.floor((x + r) / u); i++)
      for (let j = Math.floor((y - r) / u); j <= Math.floor((y + r) / u); j++) {
        const daftar = this.sel.get(this.kunci(i, j))
        if (daftar) for (const d of daftar) hasil.push(d)
      }
    return hasil
  }
}

// ---------- bahan dari peta dasar ----------

/** Garis jalan atau rel dari peta dasar (satu LineString). kelas = transportation.class OpenMapTiles. */
export interface GarisDasar {
  kelas: string
  titik: Position[]
}

/** Bidang dari peta dasar (satu Polygon: cincin luar lalu lubang). */
export interface BidangDasar {
  kelas: string
  cincin: Position[][]
}

export interface BahanDekor {
  jalan: GarisDasar[]
  bangunan: BidangDasar[]
  /** lahan hijau: kelas wood, forest, grass, cemetery, park, garden (lihat DEKOR_3D.pohon.hijauJarakM) */
  hijau: BidangDasar[]
  air: BidangDasar[]
}

interface Ruas {
  ax: number
  ay: number
  bx: number
  by: number
  setengah: number
}

interface BidangLokal {
  kelas: string
  /** tiap cincin: x0, y0, x1, y1, ... */
  cincin: number[][]
  x0: number
  y0: number
  x1: number
  y1: number
}

interface GarisLokal {
  kelas: string
  xy: number[]
}

/** Bahan dalam bingkai lokal beserta indeks ruangnya. */
export interface Lingkungan {
  b: Bingkai
  radiusM: number
  garis: GarisLokal[]
  ruas: Kisi<Ruas>
  bangunan: Kisi<BidangLokal>
  air: Kisi<BidangLokal>
  hijau: BidangLokal[]
}

function bidangLokal(b: Bingkai, d: BidangDasar, batas: number): BidangLokal | null {
  let x0 = Infinity
  let y0 = Infinity
  let x1 = -Infinity
  let y1 = -Infinity
  const cincin = d.cincin.map((r) => {
    const xy: number[] = []
    for (const p of r) {
      const [x, y] = keLokal(b, p[0], p[1])
      xy.push(x, y)
      if (x < x0) x0 = x
      if (x > x1) x1 = x
      if (y < y0) y0 = y
      if (y > y1) y1 = y
    }
    return xy
  })
  if (!cincin.length || cincin[0]!.length < 6 || x1 < -batas || x0 > batas || y1 < -batas || y0 > batas) return null
  return { kelas: d.kelas, cincin, x0, y0, x1, y1 }
}

/** Tambahkan ke indeks dengan kotak dipangkas ke batas (bidang besar seperti laut tidak memenuhi semua sel). */
function tambahTerpangkas<T>(k: Kisi<T>, isi: T, x0: number, y0: number, x1: number, y1: number, batas: number): void {
  const a = Math.max(x0, -batas)
  const c = Math.min(x1, batas)
  const bb = Math.max(y0, -batas)
  const d = Math.min(y1, batas)
  if (a <= c && bb <= d) k.tambah(isi, a, bb, c, d)
}

/** Susun lingkungan lokal dari bahan peta dasar di sekitar pusat. */
export function siapkanLingkungan(bahan: BahanDekor, pusat: Position, radiusM: number = DEKOR_3D.radiusM): Lingkungan {
  const b = bingkai(pusat)
  const batas = radiusM + 60
  const ruas = new Kisi<Ruas>(30)
  const bangunan = new Kisi<BidangLokal>(30)
  const air = new Kisi<BidangLokal>(60)
  const garis: GarisLokal[] = []
  for (const g of bahan.jalan) {
    const xy: number[] = []
    let dekat = false
    for (const p of g.titik) {
      const [x, y] = keLokal(b, p[0], p[1])
      xy.push(x, y)
      if (Math.abs(x) <= batas && Math.abs(y) <= batas) dekat = true
    }
    if (xy.length < 4 || !dekat) continue
    garis.push({ kelas: g.kelas, xy })
    const setengah = (DEKOR_3D.lebarJalanM[g.kelas] ?? 3) / 2
    for (let i = 0; i + 3 < xy.length; i += 2) {
      const r: Ruas = { ax: xy[i]!, ay: xy[i + 1]!, bx: xy[i + 2]!, by: xy[i + 3]!, setengah }
      tambahTerpangkas(ruas, r, Math.min(r.ax, r.bx) - setengah, Math.min(r.ay, r.by) - setengah, Math.max(r.ax, r.bx) + setengah, Math.max(r.ay, r.by) + setengah, batas)
    }
  }
  for (const d of bahan.bangunan) {
    const l = bidangLokal(b, d, batas)
    if (l) tambahTerpangkas(bangunan, l, l.x0, l.y0, l.x1, l.y1, batas)
  }
  for (const d of bahan.air) {
    const l = bidangLokal(b, d, batas)
    if (l) tambahTerpangkas(air, l, l.x0, l.y0, l.x1, l.y1, batas)
  }
  const hijau: BidangLokal[] = []
  for (const d of bahan.hijau) {
    const l = bidangLokal(b, d, batas)
    if (l) hijau.push(l)
  }
  return { b, radiusM, garis, ruas, bangunan, air, hijau }
}

// ---------- uji tempat ----------

function dalamBidang(bd: BidangLokal, x: number, y: number): boolean {
  if (x < bd.x0 || x > bd.x1 || y < bd.y0 || y > bd.y1) return false
  let dalam = false
  for (const r of bd.cincin)
    for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
      const xi = r[i]!
      const yi = r[i + 1]!
      const xj = r[j]!
      const yj = r[j + 1]!
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) dalam = !dalam
    }
  return dalam
}

function jarakRuas(r: Ruas, x: number, y: number): number {
  const dx = r.bx - r.ax
  const dy = r.by - r.ay
  const l2 = dx * dx + dy * dy
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - r.ax) * dx + (y - r.ay) * dy) / l2)) : 0
  return Math.hypot(x - r.ax - t * dx, y - r.ay - t * dy)
}

const SEKELILING: readonly (readonly [number, number])[] = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]

/** Tempat kosong untuk hiasan berjari-jari r: di luar bangunan, air, dan badan jalan. */
function lapang(l: Lingkungan, x: number, y: number, r: number): boolean {
  for (const [dx, dy] of SEKELILING) {
    const px = x + dx * r
    const py = y + dy * r
    for (const bd of l.bangunan.sekitar(px, py)) if (dalamBidang(bd, px, py)) return false
  }
  for (const a of l.air.sekitar(x, y)) if (dalamBidang(a, x, y)) return false
  for (const rs of l.ruas.sekitar(x, y, 8)) if (jarakRuas(rs, x, y) < rs.setengah + r * 0.4) return false
  return true
}

// ---------- pemilihan berjarak ----------

interface Calon<T> {
  x: number
  y: number
  prioritas: number
  jarakMin: number
  isi: T
}

/** Ambil calon menurut prioritas (acak tetap) dengan jarak minimum antarhiasan: calon ganda dari ubin yang
 *  bertumpuk tersaring, dan hasilnya tidak bergantung pada urutan fitur. Bila melebihi maks, yang terdekat
 *  ke pusat dipertahankan. */
function pilihBerjarak<T>(calon: Calon<T>[], maks: number): T[] {
  calon.sort((a, b) => a.prioritas - b.prioritas)
  const kisi = new Kisi<Calon<T>>(12)
  const terima: Calon<T>[] = []
  for (const c of calon) {
    let bentrok = false
    for (const o of kisi.sekitar(c.x, c.y, c.jarakMin))
      if (Math.hypot(o.x - c.x, o.y - c.y) < c.jarakMin) {
        bentrok = true
        break
      }
    if (bentrok) continue
    terima.push(c)
    kisi.tambah(c, c.x, c.y, c.x, c.y)
  }
  if (terima.length > maks) terima.sort((a, b) => a.x * a.x + a.y * a.y - (b.x * b.x + b.y * b.y)).length = maks
  return terima.map((c) => c.isi)
}

/** Telusuri tiap garis jalan berkelas yang ada di `jarakM`: tempat tiap jarak (dimulai setengah jarak dari
 *  ujung), di kedua sisi, sejauh setengah lebar jalan + tepiM dari as jalan. sisi +1 = kiri arah garis. */
function sepanjangJalan(
  l: Lingkungan,
  jarakM: Record<string, number>,
  tepiM: number,
  tiap: (x: number, y: number, kelas: string, sisi: 1 | -1, ux: number, uy: number, ke: number) => void,
): void {
  for (const g of l.garis) {
    const jarak = jarakM[g.kelas]
    if (!jarak) continue
    const geser = (DEKOR_3D.lebarJalanM[g.kelas] ?? 3) / 2 + tepiM
    let berikut = jarak / 2
    let tempuh = 0
    let ke = 0
    for (let i = 0; i + 3 < g.xy.length; i += 2) {
      const ax = g.xy[i]!
      const ay = g.xy[i + 1]!
      const dx = g.xy[i + 2]! - ax
      const dy = g.xy[i + 3]! - ay
      const pj = Math.hypot(dx, dy)
      if (pj < 1e-6) continue
      const ux = dx / pj
      const uy = dy / pj
      while (berikut <= tempuh + pj) {
        const t = berikut - tempuh
        const px = ax + ux * t
        const py = ay + uy * t
        tiap(px - uy * geser, py + ux * geser, g.kelas, 1, ux, uy, ke)
        tiap(px + uy * geser, py - ux * geser, g.kelas, -1, ux, uy, ke)
        ke += 1
        berikut += jarak
      }
      tempuh += pj
    }
  }
}

// ---------- pohon ----------

export interface Pohon {
  x: number
  y: number
  tinggi: number
  lebar: number
  cemara: boolean
  /** 0..1: variasi warna daun */
  nada: number
}

function pohonDari(x: number, y: number, ka: number, kb: number, garam: number, jarakMin: number): Calon<Pohon> {
  const P = DEKOR_3D.pohon
  const cemara = acak(ka, kb, garam + 3) < P.cemara
  const tinggi = antara(P.tinggiM[0], P.tinggiM[1], acak(ka, kb, garam + 1)) * (cemara ? 1.15 : 1)
  const lebar = antara(P.lebarM[0], P.lebarM[1], acak(ka, kb, garam + 2)) * (cemara ? 0.72 : 1)
  return { x, y, prioritas: acak(ka, kb, garam + 4), jarakMin, isi: { x, y, tinggi, lebar, cemara, nada: acak(ka, kb, garam + 5) } }
}

/** Pohon di tepi jalan dan tersebar di lahan hijau. faktor < 1 mengurangi kepadatan (layar kecil). */
export function susunPohon(l: Lingkungan, faktor = 1): Pohon[] {
  const P = DEKOR_3D.pohon
  const R2 = l.radiusM * l.radiusM
  const calon: Calon<Pohon>[] = []
  sepanjangJalan(l, P.jarakM, P.tepiM, (x, y, kelas) => {
    if (x * x + y * y > R2) return
    const [ka, kb] = kunciMutlak(l.b, x, y)
    if (acak(ka, kb, 11) >= (P.peluang[kelas] ?? 0) * faktor) return
    if (!lapang(l, x, y, 1.6)) return
    calon.push(pohonDari(x, y, ka, kb, 20, (P.jarakM[kelas] ?? 15) * 0.6))
  })
  // lahan hijau: kisi tetap di koordinat Mercator (lintang dibulatkan) supaya tidak bergeser saat disusun ulang
  const sAcuan = 1 / (KELILING_BUMI * Math.cos((Math.round(l.b.lat0 * 2) / 2) * RAD))
  for (const h of l.hijau) {
    const jarak = P.hijauJarakM[h.kelas]
    const peluang = (P.hijauPeluang[h.kelas] ?? 0) * faktor
    if (!jarak || peluang <= 0) continue
    const langkah = jarak * sAcuan
    const x0 = Math.max(h.x0, -l.radiusM)
    const x1 = Math.min(h.x1, l.radiusM)
    const y0 = Math.max(h.y0, -l.radiusM)
    const y1 = Math.min(h.y1, l.radiusM)
    if (x0 > x1 || y0 > y1) continue
    const i0 = Math.ceil((l.b.mx0 + x0 * l.b.s) / langkah)
    const i1 = Math.floor((l.b.mx0 + x1 * l.b.s) / langkah)
    const j0 = Math.ceil((l.b.my0 - y1 * l.b.s) / langkah)
    const j1 = Math.floor((l.b.my0 - y0 * l.b.s) / langkah)
    for (let i = i0; i <= i1; i++)
      for (let j = j0; j <= j1; j++) {
        if (acak(i, j, 33) >= peluang) continue
        const mx = (i + (acak(i, j, 31) - 0.5) * 0.7) * langkah
        const my = (j + (acak(i, j, 32) - 0.5) * 0.7) * langkah
        const x = (mx - l.b.mx0) / l.b.s
        const y = (l.b.my0 - my) / l.b.s
        if (x * x + y * y > R2 || !dalamBidang(h, x, y) || !lapang(l, x, y, 1.6)) continue
        calon.push(pohonDari(x, y, i, j, 40, jarak * 0.55))
      }
  }
  return pilihBerjarak(calon, Math.round(P.maks * faktor))
}

// ---------- lampu jalan ----------

export interface Lampu {
  x: number
  y: number
  /** arah lengan lampu (radian dari timur, berlawanan jarum jam): menghadap ke jalan */
  arah: number
}

/** Lampu jalan: selang-seling kiri-kanan di jalan besar, satu sisi di jalan kecil (minor). */
export function susunLampu(l: Lingkungan, faktor = 1): Lampu[] {
  const L = DEKOR_3D.lampu
  const R2 = l.radiusM * l.radiusM
  const calon: Calon<Lampu>[] = []
  sepanjangJalan(l, L.jarakM, L.tepiM, (x, y, kelas, sisi, ux, uy, ke) => {
    if (kelas === 'minor' ? sisi < 0 : (ke % 2 === 0) !== sisi > 0) return
    if (x * x + y * y > R2) return
    const [ka, kb] = kunciMutlak(l.b, x, y)
    if (acak(ka, kb, 51) >= (L.peluang[kelas] ?? 0) * faktor) return
    if (!lapang(l, x, y, 0.4)) return
    // lengan menghadap as jalan: dari lampu ke arah −sisi × normal kiri
    const arah = Math.atan2(-sisi * ux, sisi * uy)
    calon.push({ x, y, prioritas: acak(ka, kb, 52), jarakMin: (L.jarakM[kelas] ?? 35) * 0.55, isi: { x, y, arah } })
  })
  return pilihBerjarak(calon, Math.round(L.maks * faktor))
}

// ---------- jaringan jalan untuk mobil ----------

export interface Sisi {
  a: number
  b: number
  panjang: number
  kelas: string
  /** arah satuan a → b */
  ux: number
  uy: number
  mati?: boolean
}

export interface Jaringan {
  x: number[]
  y: number[]
  sisi: Sisi[]
  /** sisi hidup yang menyentuh tiap simpul */
  dekat: number[][]
  /** panjang total komponen terhubung tiap sisi (m) */
  panjangKomponen: number[]
  radiusM: number
}

function sisiBaru(x: number[], y: number[], a: number, b: number, kelas: string): Sisi {
  const dx = x[b]! - x[a]!
  const dy = y[b]! - y[a]!
  const panjang = Math.max(1e-3, Math.hypot(dx, dy))
  return { a, b, panjang, kelas, ux: dx / panjang, uy: dy / panjang }
}

/** Graf jalan dari garis berkelas mobil. Simpul digabung bila berjarak di bawah 0,5 m; ujung buntu yang
 *  berhenti dekat jalan lain (potongan ubin peta) disambungkan ke jalan itu. */
export function susunJaringan(l: Lingkungan, kelas: readonly string[] = Object.keys(DEKOR_3D.mobil.lajuMps)): Jaringan {
  const boleh = new Set(kelas)
  const x: number[] = []
  const y: number[] = []
  const simpul = new Map<string, number>()
  const idSimpul = (px: number, py: number) => {
    const k = `${Math.round(px * 2)},${Math.round(py * 2)}`
    let i = simpul.get(k)
    if (i === undefined) {
      i = x.length
      simpul.set(k, i)
      x.push(px)
      y.push(py)
    }
    return i
  }
  const batas2 = (l.radiusM + 80) ** 2
  const sisi: Sisi[] = []
  const ada = new Set<string>()
  for (const g of l.garis) {
    if (!boleh.has(g.kelas)) continue
    for (let i = 0; i + 3 < g.xy.length; i += 2) {
      const ax = g.xy[i]!
      const ay = g.xy[i + 1]!
      const bx = g.xy[i + 2]!
      const by = g.xy[i + 3]!
      if (ax * ax + ay * ay > batas2 && bx * bx + by * by > batas2) continue
      const a = idSimpul(ax, ay)
      const b = idSimpul(bx, by)
      if (a === b) continue
      const k = a < b ? `${a}-${b}` : `${b}-${a}`
      if (ada.has(k)) continue
      ada.add(k)
      sisi.push(sisiBaru(x, y, a, b, g.kelas))
    }
  }
  sambungUjung(x, y, sisi)
  const dekat: number[][] = x.map(() => [])
  sisi.forEach((s, i) => {
    if (s.mati) return
    dekat[s.a]!.push(i)
    dekat[s.b]!.push(i)
  })
  return { x, y, sisi, dekat, panjangKomponen: komponen(sisi, dekat), radiusM: l.radiusM }
}

function sambungUjung(x: number[], y: number[], sisi: Sisi[]): void {
  const derajat = new Array<number>(x.length).fill(0)
  for (const s of sisi) {
    derajat[s.a]! += 1
    derajat[s.b]! += 1
  }
  const kisi = new Kisi<number>(20)
  sisi.forEach((s, i) => kisi.tambah(i, Math.min(x[s.a]!, x[s.b]!) - 3, Math.min(y[s.a]!, y[s.b]!) - 3, Math.max(x[s.a]!, x[s.b]!) + 3, Math.max(y[s.a]!, y[s.b]!) + 3))
  const nSimpul = x.length
  for (let n = 0; n < nSimpul; n++) {
    if (derajat[n] !== 1) continue
    const nx = x[n]!
    const ny = y[n]!
    let terbaik = -1
    let tTerbaik = 0
    let dTerbaik = 2.5
    for (const i of kisi.sekitar(nx, ny)) {
      const s = sisi[i]!
      if (s.mati || s.a === n || s.b === n) continue
      const t = ((nx - x[s.a]!) * s.ux + (ny - y[s.a]!) * s.uy) / s.panjang
      if (t <= 0.02 || t >= 0.98) continue
      const d = Math.hypot(nx - x[s.a]! - s.ux * s.panjang * t, ny - y[s.a]! - s.uy * s.panjang * t)
      if (d < dTerbaik) {
        dTerbaik = d
        terbaik = i
        tTerbaik = t
      }
    }
    if (terbaik < 0) continue
    const s = sisi[terbaik]!
    s.mati = true
    let m = n
    if (dTerbaik >= 0.3) {
      m = x.length
      x.push(x[s.a]! + s.ux * s.panjang * tTerbaik)
      y.push(y[s.a]! + s.uy * s.panjang * tTerbaik)
      sisi.push(sisiBaru(x, y, n, m, s.kelas))
    }
    // belahan masuk indeks: jalan buntu lain di ruas yang sama ikut tersambung
    for (const [a, b] of [[s.a, m], [m, s.b]] as const) {
      kisi.tambah(sisi.length, Math.min(x[a]!, x[b]!) - 3, Math.min(y[a]!, y[b]!) - 3, Math.max(x[a]!, x[b]!) + 3, Math.max(y[a]!, y[b]!) + 3)
      sisi.push(sisiBaru(x, y, a, b, s.kelas))
    }
    derajat[n]! += 1
  }
}

function komponen(sisi: Sisi[], dekat: number[][]): number[] {
  const label = new Array<number>(sisi.length).fill(-1)
  const panjang: number[] = []
  sisi.forEach((s0, i0) => {
    if (s0.mati || label[i0]! >= 0) return
    const id = panjang.length
    let total = 0
    const tumpuk = [i0]
    label[i0] = id
    while (tumpuk.length) {
      const i = tumpuk.pop()!
      const s = sisi[i]!
      total += s.panjang
      for (const n of [s.a, s.b])
        for (const j of dekat[n]!)
          if (label[j]! < 0) {
            label[j] = id
            tumpuk.push(j)
          }
    }
    panjang.push(total)
  })
  return label.map((k) => (k >= 0 ? panjang[k]! : 0))
}

// ---------- mobil ----------

interface Jalur {
  e: number
  maju: boolean
}

export interface Mobil {
  id: number
  e: number
  /** true: berjalan dari simpul a ke b */
  maju: boolean
  /** jarak tempuh di sisi kini dari simpul awal (m) */
  s: number
  /** pengali kecepatan kelas jalan (variasi antarmobil) */
  cepat: number
  /** indeks warna (lihat lapisDekor) */
  warna: number
  langkah: number
  dulu: Jalur | null
  nanti: Jalur | null
}

/** Bagian warna mobil Indonesia (putih, hitam, perak, abu, merah, biru, hijau): indeks ke palet lapisDekor. */
const BOBOT_WARNA = [0.3, 0.2, 0.2, 0.12, 0.07, 0.06, 0.05]

function pilihWarna(r: number): number {
  let sisa = r
  for (let i = 0; i < BOBOT_WARNA.length; i++) {
    sisa -= BOBOT_WARNA[i]!
    if (sisa < 0) return i
  }
  return 0
}

const dalamRadius = (j: Jaringan, n: number) => j.x[n]! ** 2 + j.y[n]! ** 2 <= j.radiusM ** 2

/** Sebar mobil di sisi jalan di dalam radius, sebanyak panjang jalan / meterPerMobil per kelas. Hanya di
 *  jaringan yang tersambung cukup panjang (bukan potongan pendek terpisah). */
export function sebarMobil(j: Jaringan, faktor = 1): Mobil[] {
  const M = DEKOR_3D.mobil
  const bobot: number[] = []
  let total = 0
  j.sisi.forEach((s, i) => {
    const per = M.meterPerMobil[s.kelas]
    const w = !s.mati && per && j.panjangKomponen[i]! >= 400 && dalamRadius(j, s.a) && dalamRadius(j, s.b) ? s.panjang / per : 0
    bobot.push(w)
    total += w
  })
  const jumlah = Math.min(Math.round(M.maks * faktor), Math.round(total * faktor))
  const mobil: Mobil[] = []
  for (let id = 0; id < jumlah; id++) {
    let r = acak(id, 91, 7) * total
    let e = 0
    while (e < bobot.length - 1 && r >= bobot[e]!) r -= bobot[e++]!
    const s = j.sisi[e]!
    const m: Mobil = {
      id,
      e,
      maju: acak(id, 93, 7) < 0.5,
      s: acak(id, 92, 7) * s.panjang,
      cepat: 0.85 + 0.3 * acak(id, 94, 7),
      warna: pilihWarna(acak(id, 95, 7)),
      langkah: 0,
      dulu: null,
      nanti: null,
    }
    m.nanti = pilihBerikut(m, j)
    mobil.push(m)
  }
  return mobil
}

function arahSisi(j: Jaringan, e: number, maju: boolean): [number, number] {
  const s = j.sisi[e]!
  return maju ? [s.ux, s.uy] : [-s.ux, -s.uy]
}

/** Sisi berikut di ujung sisi kini: utamakan lurus dan kelas sama; berbalik arah bila buntu atau keluar radius. */
function pilihBerikut(m: Mobil, j: Jaringan): Jalur {
  const kini = j.sisi[m.e]!
  const n = m.maju ? kini.b : kini.a
  const [hx, hy] = arahSisi(j, m.e, m.maju)
  const pilihan: { e: number; maju: boolean; w: number }[] = []
  let total = 0
  for (const i of j.dekat[n] ?? []) {
    if (i === m.e) continue
    const s = j.sisi[i]!
    const maju = s.a === n
    if (!dalamRadius(j, maju ? s.b : s.a)) continue
    const [dx, dy] = arahSisi(j, i, maju)
    const w = (1 + hx * dx + hy * dy) ** 2 + 0.06 + (s.kelas === kini.kelas ? 0.6 : 0)
    pilihan.push({ e: i, maju, w })
    total += w
  }
  if (!pilihan.length) return { e: m.e, maju: !m.maju }
  let r = acak(m.id, m.langkah, 77) * total
  for (const p of pilihan) {
    r -= p.w
    if (r < 0) return { e: p.e, maju: p.maju }
  }
  const akhir = pilihan[pilihan.length - 1]!
  return { e: akhir.e, maju: akhir.maju }
}

/** Majukan mobil sejauh ds (meter parameter s) di sepanjang jaringan, berpindah sisi di simpul. */
function majuS(m: Mobil, j: Jaringan, ds: number): void {
  let sisa = ds
  for (let ulang = 0; ulang < 64; ulang++) {
    const e = j.sisi[m.e]!
    if (m.s + sisa < e.panjang) {
      m.s += sisa
      return
    }
    sisa -= e.panjang - m.s
    const nanti = m.nanti ?? pilihBerikut(m, j)
    m.dulu = { e: m.e, maju: m.maju }
    m.e = nanti.e
    m.maju = nanti.maju
    m.s = 0
    m.langkah += 1
    m.nanti = pilihBerikut(m, j)
  }
}

/** Majukan mobil selama dt detik (dibatasi 0,1 detik supaya tidak melompat setelah tab tersembunyi). Di
 *  belokan satu meter s bisa lebih atau kurang dari satu meter lintasan, jadi langkah dipecah per 0,25 m
 *  lintasan dan dibagi faktor setempat supaya laju nyata tetap. */
export function langkahMobil(m: Mobil, j: Jaringan, dt: number): void {
  let jarak = Math.min(0.1, Math.max(0, dt)) * m.cepat * (DEKOR_3D.mobil.lajuMps[j.sisi[m.e]!.kelas] ?? 6)
  for (let ulang = 0; ulang < 400 && jarak > 1e-9; ulang++) {
    const f = Math.max(0.3, poseMobil(m, j).faktor)
    const potong = Math.min(jarak, 0.25)
    majuS(m, j, potong / f)
    jarak -= potong
  }
}

/** Titik di lajur kiri (lalu lintas Indonesia) pada garis sisi, s dari simpul awal arah tempuh; s boleh di
 *  luar [0, panjang] (garis diperpanjang) untuk menghaluskan belokan. */
function titikLajur(j: Jaringan, e: number, maju: boolean, s: number): [number, number, number, number] {
  const sd = j.sisi[e]!
  const awal = maju ? sd.a : sd.b
  const [dx, dy] = arahSisi(j, e, maju)
  const lajur = DEKOR_3D.mobil.lajurM[sd.kelas] ?? 1.2
  return [j.x[awal]! + dx * s - dy * lajur, j.y[awal]! + dy * s + dx * lajur, dx, dy]
}

export interface Pose {
  x: number
  y: number
  /** arah hadap (radian dari timur, berlawanan jarum jam) */
  arah: number
  /** panjang lintasan per meter s (1 di jalan lurus, lain di belokan) */
  faktor: number
}

/** Belokan dari sisi `a` (panjang La) ke sisi `b` sebagai kurva Bézier kuadrat: dari lajur a sejauh B sebelum
 *  simpul, lewat titik tengah kedua lajur di simpul, ke lajur b sejauh B setelah simpul. u ∈ [0, 1]. Putar
 *  balik (b = a berlawanan arah) menjadi lengkung U ke lajur seberang. */
function belok(j: Jaringan, a: Jalur, b: Jalur, La: number, B: number, u: number): Pose {
  const p0 = titikLajur(j, a.e, a.maju, La - B)
  const p2 = titikLajur(j, b.e, b.maju, B)
  const q1 = titikLajur(j, a.e, a.maju, La)
  const q2 = titikLajur(j, b.e, b.maju, 0)
  const cx = (q1[0] + q2[0]) / 2
  const cy = (q1[1] + q2[1]) / 2
  const v = 1 - u
  const x = v * v * p0[0] + 2 * u * v * cx + u * u * p2[0]
  const y = v * v * p0[1] + 2 * u * v * cy + u * u * p2[1]
  const tx = v * (cx - p0[0]) + u * (p2[0] - cx)
  const ty = v * (cy - p0[1]) + u * (p2[1] - cy)
  const t = Math.hypot(tx, ty)
  const arah = t > 1e-6 ? Math.atan2(ty, tx) : Math.atan2(halus(u) < 0.5 ? p0[3] : p2[3], halus(u) < 0.5 ? p0[2] : p2[2])
  // dB/du = 2T dan ds/du = 2B: panjang lintasan per meter s = |T| / B
  return { x, y, arah, faktor: t / B }
}

/** Posisi (m, bingkai lokal) dan arah hadap mobil. Dalam B meter dari simpul, mobil mengikuti kurva belokan
 *  ke sisi berikut (atau dari sisi sebelumnya), sehingga belokan dan putar balik mulus tanpa lompatan. */
export function poseMobil(m: Mobil, j: Jaringan): Pose {
  const L = j.sisi[m.e]!.panjang
  if (m.nanti) {
    const B = Math.min(5, L / 2, j.sisi[m.nanti.e]!.panjang / 2)
    if (B > 0 && m.s > L - B) return belok(j, { e: m.e, maju: m.maju }, m.nanti, L, B, (m.s - (L - B)) / (2 * B))
  }
  if (m.dulu) {
    const Lp = j.sisi[m.dulu.e]!.panjang
    const B = Math.min(5, Lp / 2, L / 2)
    if (B > 0 && m.s < B) return belok(j, m.dulu, { e: m.e, maju: m.maju }, Lp, B, 0.5 + m.s / (2 * B))
  }
  const p = titikLajur(j, m.e, m.maju, m.s)
  return { x: p[0], y: p[1], arah: Math.atan2(p[3], p[2]), faktor: 1 }
}

// ---------- semuanya ----------

export interface HasilDekor {
  b: Bingkai
  pohon: Pohon[]
  lampu: Lampu[]
  jaringan: Jaringan
  mobil: Mobil[]
}

/** Susun semua hiasan di sekitar pusat. faktor < 1 mengurangi jumlah (layar kecil). */
export function susunDekor(bahan: BahanDekor, pusat: Position, faktor = 1): HasilDekor {
  const l = siapkanLingkungan(bahan, pusat)
  const jaringan = susunJaringan(l)
  return { b: l.b, pohon: susunPohon(l, faktor), lampu: susunLampu(l, faktor), jaringan, mobil: sebarMobil(jaringan, faktor) }
}
