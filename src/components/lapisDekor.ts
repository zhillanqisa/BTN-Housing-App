// Lapis WebGL MapLibre (custom layer, mode 3D) untuk hiasan: pohon, lampu jalan, dan mobil yang berjalan.
// Penempatan dan gerak ada di lib/dekor3d.ts. Objek digambar berinstans (satu panggilan gambar per jenis) dalam
// bingkai lokal bermeter, sehingga presisi tetap baik di zoom dekat. Tinggi tanah mentah (tanpa pelebih-lebihan)
// disimpan per objek lalu dikali pelebih-lebihan terrain saat ini di shader: objek ikut turun bersama simulasi
// turun tanah. Hanya hiasan supaya tampilan 3D hidup, bukan data.
import type { CustomLayerInterface, CustomRenderMethodInput, Map as PetaGL } from 'maplibre-gl'
import { DEKOR_3D } from '../lib/config'
import { keLngLat, langkahMobil, poseMobil, type HasilDekor } from '../lib/dekor3d'

type V3 = readonly [number, number, number]

// ---------- mesh ----------

/** Penyusun mesh. Per titik: posisi, normal, warna, mode (10 float). Mode warna: 0 = warna instans,
 *  1 = warna instans bergradasi tinggi (tajuk pohon), 2 = warna titik, 3 = warna titik menyala (lampu). */
class Rakit {
  readonly data: number[] = []
  readonly indeks: number[] = []

  private titik(p: V3, n: V3, w: V3, mode: number): number {
    this.data.push(p[0], p[1], p[2], n[0], n[1], n[2], w[0], w[1], w[2], mode)
    return this.data.length / 10 - 1
  }

  kotak(a: V3, b: V3, w: V3, mode: number): this {
    const [x0, y0, z0] = a
    const [x1, y1, z1] = b
    const muka: [V3, V3[]][] = [
      [[1, 0, 0], [[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]]],
      [[-1, 0, 0], [[x0, y1, z0], [x0, y0, z0], [x0, y0, z1], [x0, y1, z1]]],
      [[0, 1, 0], [[x1, y1, z0], [x0, y1, z0], [x0, y1, z1], [x1, y1, z1]]],
      [[0, -1, 0], [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]]],
      [[0, 0, 1], [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]]],
      [[0, 0, -1], [[x0, y1, z0], [x1, y1, z0], [x1, y0, z0], [x0, y0, z0]]],
    ]
    for (const [n, sudut] of muka) {
      const i = sudut.map((p) => this.titik(p, n, w, mode))
      this.indeks.push(i[0]!, i[1]!, i[2]!, i[0]!, i[2]!, i[3]!)
    }
    return this
  }

  /** Tabung tegak (r1 = 0: kerucut) dengan normal halus; tutup atas bila r1 > 0. */
  tabung(z0: number, z1: number, r0: number, r1: number, sisi: number, w: V3, mode: number, cx = 0, cy = 0): this {
    const miring = (r0 - r1) / (z1 - z0)
    const awal = this.data.length / 10
    for (let k = 0; k <= sisi; k++) {
      const a = (2 * Math.PI * k) / sisi
      const c = Math.cos(a)
      const s = Math.sin(a)
      const pj = Math.hypot(c, s, miring)
      const n: V3 = [c / pj, s / pj, miring / pj]
      this.titik([cx + c * r0, cy + s * r0, z0], n, w, mode)
      this.titik([cx + c * r1, cy + s * r1, z1], n, w, mode)
    }
    for (let k = 0; k < sisi; k++) {
      const i = awal + 2 * k
      this.indeks.push(i, i + 2, i + 1, i + 1, i + 2, i + 3)
    }
    if (r1 > 0.001) {
      const tengah = this.titik([cx, cy, z1], [0, 0, 1], w, mode)
      const cincin: number[] = []
      for (let k = 0; k <= sisi; k++) {
        const a = (2 * Math.PI * k) / sisi
        cincin.push(this.titik([cx + Math.cos(a) * r1, cy + Math.sin(a) * r1, z1], [0, 0, 1], w, mode))
      }
      for (let k = 0; k < sisi; k++) this.indeks.push(tengah, cincin[k]!, cincin[k + 1]!)
    }
    return this
  }

  /** Elipsoid halus (ikosfer satu kali bagi). */
  bola(c: V3, r: V3, w: V3, mode: number): this {
    const awal = this.data.length / 10
    for (const v of IKOSFER.v) {
      const n = [v[0] / r[0], v[1] / r[1], v[2] / r[2]] as const
      const pj = Math.hypot(n[0], n[1], n[2])
      this.titik([c[0] + v[0] * r[0], c[1] + v[1] * r[1], c[2] + v[2] * r[2]], [n[0] / pj, n[1] / pj, n[2] / pj], w, mode)
    }
    for (const f of IKOSFER.f) this.indeks.push(awal + f[0], awal + f[1], awal + f[2])
    return this
  }
}

const IKOSFER = (() => {
  const t = (1 + Math.sqrt(5)) / 2
  const satuan = (p: number[]): V3 => {
    const l = Math.hypot(p[0]!, p[1]!, p[2]!)
    return [p[0]! / l, p[1]! / l, p[2]! / l]
  }
  const v: V3[] = [
    [-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t],
    [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1],
  ].map(satuan)
  const f0: [number, number, number][] = [
    [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
    [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
  ]
  const tengah = new Map<string, number>()
  const antara = (a: number, b: number) => {
    const k = a < b ? `${a},${b}` : `${b},${a}`
    let i = tengah.get(k)
    if (i === undefined) {
      const p = v[a]!
      const q = v[b]!
      i = v.length
      v.push(satuan([p[0] + q[0], p[1] + q[1], p[2] + q[2]]))
      tengah.set(k, i)
    }
    return i
  }
  const f: [number, number, number][] = []
  for (const [a, b, c] of f0) {
    const ab = antara(a, b)
    const bc = antara(b, c)
    const ca = antara(c, a)
    f.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca])
  }
  return { v, f }
})()

const PUTIH: V3 = [1, 1, 1]
const BATANG: V3 = [0.38, 0.27, 0.18]
const TIANG: V3 = [0.55, 0.58, 0.61]
const KEPALA_LAMPU: V3 = [0.3, 0.32, 0.35]
const NYALA: V3 = [1, 0.86, 0.55]
const KACA: V3 = [0.13, 0.17, 0.22]
const BAN: V3 = [0.07, 0.07, 0.08]
const LAMPU_DEPAN: V3 = [1, 0.95, 0.8]
const LAMPU_BELAKANG: V3 = [0.85, 0.08, 0.06]

/** Pohon rindang: tinggi 1, lebar tajuk 1 (diskalakan per pohon). Tajuk tiga gumpal supaya tidak kaku. */
const modelPohon = () =>
  new Rakit()
    .tabung(0, 0.5, 0.05, 0.035, 7, BATANG, 2)
    .bola([0, 0, 0.64], [0.46, 0.46, 0.27], PUTIH, 1)
    .bola([0.17, 0.1, 0.75], [0.3, 0.3, 0.2], PUTIH, 1)
    .bola([-0.16, -0.12, 0.57], [0.31, 0.31, 0.2], PUTIH, 1)

/** Cemara: kerucut bertingkat, tinggi 1, lebar 1. */
const modelCemara = () =>
  new Rakit()
    .tabung(0, 0.2, 0.06, 0.04, 6, BATANG, 2)
    .tabung(0.12, 0.62, 0.5, 0.06, 10, PUTIH, 1)
    .tabung(0.4, 0.84, 0.38, 0.04, 10, PUTIH, 1)
    .tabung(0.64, 1, 0.25, 0, 10, PUTIH, 1)

/** Lampu jalan (meter): tiang 7,4 m, lengan ke +x (arah jalan). */
const modelLampu = () =>
  new Rakit()
    .tabung(0, 7.4, 0.11, 0.07, 6, TIANG, 2)
    .kotak([0, -0.045, 7.12], [1.3, 0.045, 7.22], TIANG, 2)
    .kotak([1, -0.18, 6.98], [1.55, 0.18, 7.16], KEPALA_LAMPU, 2)
    .kotak([1.04, -0.14, 6.94], [1.51, 0.14, 6.98], NYALA, 3)

/** Mobil (meter): panjang 4,3 m, depan ke +x. Badan dan atap berwarna per mobil. */
function modelMobil(): Rakit {
  const r = new Rakit()
    .kotak([-2.15, -0.86, 0.32], [2.15, 0.86, 0.9], PUTIH, 0)
    .kotak([-1.25, -0.78, 0.9], [0.9, 0.78, 1.4], KACA, 2)
    .kotak([-1.18, -0.8, 1.4], [0.82, 0.8, 1.48], PUTIH, 0)
  for (const x of [-1.35, 1.35]) for (const y of [-0.8, 0.8]) r.kotak([x - 0.33, y - 0.13, 0], [x + 0.33, y + 0.13, 0.64], BAN, 2)
  for (const y of [-0.6, 0.6]) {
    r.kotak([2.14, y - 0.17, 0.62], [2.18, y + 0.17, 0.76], LAMPU_DEPAN, 3)
    r.kotak([-2.18, y - 0.17, 0.64], [-2.14, y + 0.17, 0.78], LAMPU_BELAKANG, 3)
  }
  return r
}

/** Palet mobil, urut sama dengan BOBOT_WARNA di dekor3d: putih, hitam, perak, abu, merah, biru, hijau. */
const WARNA_MOBIL: V3[] = [
  [0.93, 0.93, 0.91],
  [0.1, 0.11, 0.13],
  [0.74, 0.76, 0.78],
  [0.46, 0.48, 0.51],
  [0.74, 0.13, 0.12],
  [0.16, 0.3, 0.6],
  [0.2, 0.4, 0.3],
]

function warnaDaun(nada: number, cemara: boolean): V3 {
  const [a, b]: [V3, V3] = cemara
    ? [[0.19, 0.4, 0.23], [0.27, 0.48, 0.28]]
    : [[0.3, 0.52, 0.23], [0.5, 0.65, 0.29]]
  return [a[0] + (b[0] - a[0]) * nada, a[1] + (b[1] - a[1]) * nada, a[2] + (b[2] - a[2]) * nada]
}

// ---------- shader ----------

const VS = `#version 300 es
precision highp float;
uniform mat4 u_matriks;
uniform float u_eksag;
in vec3 a_pos;
in vec3 a_normal;
in vec3 a_warna;
in float a_mode;
in vec3 i_pos;
in vec3 i_skala;
in float i_arah;
in vec3 i_warna;
out vec3 v_warna;
out vec3 v_normal;
out float v_mode;
out float v_tinggi;
void main() {
  float c = cos(i_arah);
  float s = sin(i_arah);
  vec3 p = a_pos * i_skala;
  vec3 n = a_normal / i_skala;
  v_normal = vec3(c * n.x - s * n.y, s * n.x + c * n.y, n.z);
  v_warna = a_mode < 1.5 ? i_warna : a_warna;
  v_mode = a_mode;
  v_tinggi = a_pos.z;
  gl_Position = u_matriks * vec4(i_pos.x + c * p.x - s * p.y, i_pos.y + s * p.x + c * p.y, i_pos.z * u_eksag + p.z, 1.0);
}`

const FS = `#version 300 es
precision mediump float;
uniform vec3 u_cahaya;
uniform float u_gelap;
uniform float u_alfa;
in vec3 v_warna;
in vec3 v_normal;
in float v_mode;
in float v_tinggi;
out vec4 warna;
void main() {
  vec3 n = normalize(v_normal);
  vec3 dasar = v_warna;
  if (v_mode > 0.5 && v_mode < 1.5) dasar *= mix(0.66, 1.1, clamp((v_tinggi - 0.3) / 0.65, 0.0, 1.0));
  float sinar = max(dot(n, u_cahaya), 0.0);
  float terang = (mix(0.38, 0.6, 0.5 + 0.5 * n.z) + 0.6 * sinar) * mix(1.0, 0.5, u_gelap);
  vec3 c = v_mode > 2.5 ? v_warna * mix(1.0, 1.35, u_gelap) : dasar * terang;
  warna = vec4(c * u_alfa, u_alfa);
}`

/** Genangan cahaya lampu di tanah (tema gelap). */
const VS_PENDAR = `#version 300 es
precision highp float;
uniform mat4 u_matriks;
uniform float u_eksag;
in vec2 a_uv;
in vec3 i_pos;
in float i_arah;
out vec2 v_uv;
void main() {
  v_uv = a_uv;
  vec2 pusat = i_pos.xy + vec2(cos(i_arah), sin(i_arah)) * 2.0;
  gl_Position = u_matriks * vec4(pusat + a_uv * 14.0, i_pos.z * u_eksag + 0.6, 1.0);
}`

const FS_PENDAR = `#version 300 es
precision mediump float;
uniform float u_alfa;
in vec2 v_uv;
out vec4 warna;
void main() {
  float a = pow(max(0.0, 1.0 - length(v_uv)), 1.6) * 0.85 * u_alfa;
  warna = vec4(vec3(1.0, 0.78, 0.45) * a, a);
}`

const ATRIBUT = { a_pos: 0, a_normal: 1, a_warna: 2, a_mode: 3, i_pos: 4, i_skala: 5, i_arah: 6, i_warna: 7, a_uv: 0 } as const

function program(gl: WebGL2RenderingContext, vs: string, fs: string, atribut: (keyof typeof ATRIBUT)[]): WebGLProgram {
  const buat = (jenis: number, sumber: string) => {
    const s = gl.createShader(jenis)!
    gl.shaderSource(s, sumber)
    gl.compileShader(s)
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(`shader hiasan: ${gl.getShaderInfoLog(s)}`)
    return s
  }
  const p = gl.createProgram()
  const v = buat(gl.VERTEX_SHADER, vs)
  const f = buat(gl.FRAGMENT_SHADER, fs)
  gl.attachShader(p, v)
  gl.attachShader(p, f)
  for (const a of atribut) gl.bindAttribLocation(p, ATRIBUT[a], a)
  gl.linkProgram(p)
  gl.deleteShader(v)
  gl.deleteShader(f)
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`program hiasan: ${gl.getProgramInfoLog(p)}`)
  return p
}

/** Satu jenis objek: mesh + buffer instans (10 float per instans: posisi x, y, tinggi tanah mentah;
 *  skala x, y, z; arah; warna r, g, b). */
interface Jenis {
  vao: WebGLVertexArrayObject
  vbo: WebGLBuffer
  ibo: WebGLBuffer
  nIndeks: number
  inst: WebGLBuffer
  nInst: number
}

const PER_INSTANS = 10

function pasangInstans(gl: WebGL2RenderingContext, inst: WebGLBuffer, lengkap: boolean): void {
  gl.bindBuffer(gl.ARRAY_BUFFER, inst)
  const daftar: [number, number, number][] = lengkap
    ? [[ATRIBUT.i_pos, 3, 0], [ATRIBUT.i_skala, 3, 12], [ATRIBUT.i_arah, 1, 24], [ATRIBUT.i_warna, 3, 28]]
    : [[ATRIBUT.i_pos, 3, 0], [ATRIBUT.i_arah, 1, 24]]
  for (const [lok, n, geser] of daftar) {
    gl.enableVertexAttribArray(lok)
    gl.vertexAttribPointer(lok, n, gl.FLOAT, false, PER_INSTANS * 4, geser)
    gl.vertexAttribDivisor(lok, 1)
  }
}

function buatJenis(gl: WebGL2RenderingContext, r: Rakit): Jenis {
  const vao = gl.createVertexArray()
  gl.bindVertexArray(vao)
  const vbo = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(r.data), gl.STATIC_DRAW)
  for (const [lok, n, geser] of [[ATRIBUT.a_pos, 3, 0], [ATRIBUT.a_normal, 3, 12], [ATRIBUT.a_warna, 3, 24], [ATRIBUT.a_mode, 1, 36]] as const) {
    gl.enableVertexAttribArray(lok)
    gl.vertexAttribPointer(lok, n, gl.FLOAT, false, 40, geser)
  }
  const ibo = gl.createBuffer()
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo)
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(r.indeks), gl.STATIC_DRAW)
  const inst = gl.createBuffer()
  pasangInstans(gl, inst, true)
  gl.bindVertexArray(null)
  return { vao, vbo, ibo, nIndeks: r.indeks.length, inst, nInst: 0 }
}

/** u = A × B (matriks 4×4 kolom-utama). */
function kali(a: ArrayLike<number>, b: ArrayLike<number>): Float32Array {
  const u = new Float32Array(16)
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++) {
      let jumlah = 0
      for (let k = 0; k < 4; k++) jumlah += a[k * 4 + r]! * b[c * 4 + k]!
      u[c * 4 + r] = jumlah
    }
  return u
}

const halus = (t: number) => {
  const u = Math.min(1, Math.max(0, t))
  return u * u * (3 - 2 * u)
}

// arah datang cahaya (bingkai lokal: x timur, y utara, z atas): dari barat laut, tinggi 45°
const CAHAYA = [-0.5, 0.5, Math.SQRT1_2] as const

export interface PilihanDekor {
  /** Tinggi tanah mentah (m, tanpa pelebih-lebihan terrain) di lng/lat. */
  tinggiMentah: (lng: number, lat: number) => number
  gelap: () => boolean
  /** false bila pengguna meminta gerak dikurangi: mobil diam */
  bergerak: () => boolean
  /** jeda antargambar (ms) selama mobil berjalan */
  selangMs: () => number
}

interface SumberGL {
  gl: WebGL2RenderingContext
  prog: WebGLProgram
  progPendar: WebGLProgram
  pohon: Jenis
  cemara: Jenis
  lampu: Jenis
  mobil: Jenis
  pendar: { vao: WebGLVertexArrayObject; vbo: WebGLBuffer }
}

export class LapisDekor implements CustomLayerInterface {
  readonly id = 'pa-dekor-3d'
  readonly type = 'custom' as const
  readonly renderingMode = '3d' as const
  private peta: PetaGL | null = null
  private sgl: SumberGL | null = null
  private hasil: HasilDekor | null = null
  private aktif = false
  private waktu = 0
  private jadwal = 0
  private dataPohon = new Float32Array(0)
  private dataCemara = new Float32Array(0)
  private dataLampu = new Float32Array(0)
  private dataMobil = new Float32Array(0)
  /** tab kembali tampil: mobil berjalan lagi (selama tersembunyi tidak ada gambar yang dijadwalkan) */
  private readonly saatTampil = () => {
    if (!document.hidden) this.peta?.triggerRepaint()
  }

  constructor(private readonly o: PilihanDekor) {}

  /** Tampil atau tidak (tampilan 3D dan bukan sedang mengukur). */
  aturAktif(v: boolean): void {
    if (v === this.aktif) return
    this.aktif = v
    this.waktu = 0
    this.peta?.triggerRepaint()
  }

  /** Ganti seluruh hiasan (setelah disusun ulang di sekitar pusat baru). */
  isi(hasil: HasilDekor): void {
    this.hasil = hasil
    this.waktu = 0
    this.susunStatis()
    this.unggahStatis()
    this.peta?.triggerRepaint()
  }

  /** Baca ulang tinggi tanah objek diam (setelah DEM termuat, atau simulasi dipasang/dilepas). */
  sampelUlang(): void {
    if (!this.hasil) return
    for (const d of [this.dataPohon, this.dataCemara, this.dataLampu]) this.isiTinggi(d)
    this.unggahStatis()
    this.peta?.triggerRepaint()
  }

  private isiTinggi(d: Float32Array): void {
    const b = this.hasil!.b
    for (let i = 0; i < d.length; i += PER_INSTANS) {
      const [lng, lat] = keLngLat(b, d[i]!, d[i + 1]!)
      d[i + 2] = this.o.tinggiMentah(lng, lat)
    }
  }

  private susunStatis(): void {
    const h = this.hasil
    if (!h) return
    const bulat = h.pohon.filter((p) => !p.cemara)
    const cemara = h.pohon.filter((p) => p.cemara)
    const pohon = (daftar: typeof h.pohon) => {
      const d = new Float32Array(daftar.length * PER_INSTANS)
      daftar.forEach((p, k) => {
        const w = warnaDaun(p.nada, p.cemara)
        d.set([p.x, p.y, 0, p.lebar, p.lebar, p.tinggi, p.nada * 2 * Math.PI, w[0], w[1], w[2]], k * PER_INSTANS)
      })
      return d
    }
    this.dataPohon = pohon(bulat)
    this.dataCemara = pohon(cemara)
    this.dataLampu = new Float32Array(h.lampu.length * PER_INSTANS)
    const sk = DEKOR_3D.lampu.skalaTampil
    h.lampu.forEach((l, k) => this.dataLampu.set([l.x, l.y, 0, sk, sk, sk, l.arah, 0, 0, 0], k * PER_INSTANS))
    for (const d of [this.dataPohon, this.dataCemara, this.dataLampu]) this.isiTinggi(d)
    this.dataMobil = new Float32Array(h.mobil.length * PER_INSTANS)
  }

  private unggahStatis(): void {
    const s = this.sgl
    if (!s) return
    const { gl } = s
    for (const [j, d] of [[s.pohon, this.dataPohon], [s.cemara, this.dataCemara], [s.lampu, this.dataLampu]] as const) {
      gl.bindBuffer(gl.ARRAY_BUFFER, j.inst)
      gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW)
      j.nInst = d.length / PER_INSTANS
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, null)
  }

  /** Posisi mobil saat ini ke buffer instans (tinggi tanah dibaca per mobil karena mobil berpindah). */
  private isiMobil(): void {
    const h = this.hasil!
    const d = this.dataMobil
    const sk = DEKOR_3D.mobil.skalaTampil
    h.mobil.forEach((m, k) => {
      const p = poseMobil(m, h.jaringan)
      const [lng, lat] = keLngLat(h.b, p.x, p.y)
      const w = WARNA_MOBIL[m.warna] ?? WARNA_MOBIL[0]!
      d.set([p.x, p.y, this.o.tinggiMentah(lng, lat), sk, sk, sk, p.arah, w[0], w[1], w[2]], k * PER_INSTANS)
    })
  }

  onAdd(peta: PetaGL, gl: WebGLRenderingContext | WebGL2RenderingContext): void {
    this.peta = peta
    document.addEventListener('visibilitychange', this.saatTampil)
    const g = gl as WebGL2RenderingContext
    const prog = program(g, VS, FS, ['a_pos', 'a_normal', 'a_warna', 'a_mode', 'i_pos', 'i_skala', 'i_arah', 'i_warna'])
    const progPendar = program(g, VS_PENDAR, FS_PENDAR, ['a_uv', 'i_pos', 'i_arah'])
    const lampu = buatJenis(g, modelLampu())
    // genangan cahaya: segi empat [-1, 1]², memakai buffer instans lampu
    const vao = g.createVertexArray()
    g.bindVertexArray(vao)
    const vbo = g.createBuffer()
    g.bindBuffer(g.ARRAY_BUFFER, vbo)
    g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]), g.STATIC_DRAW)
    g.enableVertexAttribArray(ATRIBUT.a_uv)
    g.vertexAttribPointer(ATRIBUT.a_uv, 2, g.FLOAT, false, 8, 0)
    pasangInstans(g, lampu.inst, false)
    g.bindVertexArray(null)
    this.sgl = { gl: g, prog, progPendar, pohon: buatJenis(g, modelPohon()), cemara: buatJenis(g, modelCemara()), lampu, mobil: buatJenis(g, modelMobil()), pendar: { vao, vbo } }
    // gaya peta baru (mis. ganti tema): warna daun dan tinggi tanah dibaca ulang
    this.susunStatis()
    this.unggahStatis()
  }

  onRemove(): void {
    document.removeEventListener('visibilitychange', this.saatTampil)
    window.clearTimeout(this.jadwal)
    this.jadwal = 0
    const s = this.sgl
    if (s) {
      const { gl } = s
      for (const j of [s.pohon, s.cemara, s.lampu, s.mobil]) {
        gl.deleteVertexArray(j.vao)
        for (const b of [j.vbo, j.ibo, j.inst]) gl.deleteBuffer(b)
      }
      gl.deleteVertexArray(s.pendar.vao)
      gl.deleteBuffer(s.pendar.vbo)
      gl.deleteProgram(s.prog)
      gl.deleteProgram(s.progPendar)
    }
    this.sgl = null
    this.peta = null
  }

  render(_gl: WebGLRenderingContext | WebGL2RenderingContext, opsi: CustomRenderMethodInput): void {
    const peta = this.peta
    const h = this.hasil
    const s = this.sgl
    if (!this.aktif || !peta || !h || !s) return
    const terrain = (peta as unknown as { terrain?: { exaggeration: number } | null }).terrain
    if (!terrain) return
    const alfa = halus((peta.getZoom() - DEKOR_3D.zoomMin) / (DEKOR_3D.zoomPenuh - DEKOR_3D.zoomMin))
    if (alfa < 0.01) {
      this.waktu = 0
      return
    }
    const { gl } = s
    // mobil: maju sesuai waktu sejak gambar terakhir
    const kini = performance.now()
    const dt = this.waktu ? (kini - this.waktu) / 1000 : 0
    this.waktu = kini
    const bergerak = this.o.bergerak() && h.mobil.length > 0
    if (bergerak) for (const m of h.mobil) langkahMobil(m, h.jaringan, dt)
    if (h.mobil.length) {
      this.isiMobil()
      gl.bindBuffer(gl.ARRAY_BUFFER, s.mobil.inst)
      gl.bufferData(gl.ARRAY_BUFFER, this.dataMobil, gl.DYNAMIC_DRAW)
      s.mobil.nInst = h.mobil.length
    } else s.mobil.nInst = 0

    // bingkai lokal (meter, x timur, y utara) → koordinat Mercator → layar
    const { mx0, my0, s: m } = h.b
    const matriks = kali(opsi.defaultProjectionData.mainMatrix, [m, 0, 0, 0, 0, -m, 0, 0, 0, 0, m, 0, mx0, my0, 0, 1])
    const gelap = this.o.gelap() ? 1 : 0

    gl.useProgram(s.prog)
    gl.uniformMatrix4fv(gl.getUniformLocation(s.prog, 'u_matriks'), false, matriks)
    gl.uniform1f(gl.getUniformLocation(s.prog, 'u_eksag'), terrain.exaggeration)
    gl.uniform3f(gl.getUniformLocation(s.prog, 'u_cahaya'), CAHAYA[0], CAHAYA[1], CAHAYA[2])
    gl.uniform1f(gl.getUniformLocation(s.prog, 'u_gelap'), gelap)
    gl.uniform1f(gl.getUniformLocation(s.prog, 'u_alfa'), alfa)
    for (const j of [s.pohon, s.cemara, s.lampu, s.mobil]) {
      if (!j.nInst) continue
      gl.bindVertexArray(j.vao)
      gl.drawElementsInstanced(gl.TRIANGLES, j.nIndeks, gl.UNSIGNED_SHORT, 0, j.nInst)
    }
    if (gelap && s.lampu.nInst) {
      gl.useProgram(s.progPendar)
      gl.uniformMatrix4fv(gl.getUniformLocation(s.progPendar, 'u_matriks'), false, matriks)
      gl.uniform1f(gl.getUniformLocation(s.progPendar, 'u_eksag'), terrain.exaggeration)
      gl.uniform1f(gl.getUniformLocation(s.progPendar, 'u_alfa'), alfa)
      gl.depthMask(false)
      gl.blendFunc(gl.ONE, gl.ONE)
      gl.bindVertexArray(s.pendar.vao)
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, s.lampu.nInst)
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
      gl.depthMask(true)
    }
    gl.bindVertexArray(null)

    // mobil berjalan: minta gambar berikutnya (sekitar 30 kali per detik, lebih jarang di perangkat hemat)
    // selama hiasan tampil. Tab tersembunyi tidak menjadwalkan apa pun.
    if (bergerak && !this.jadwal && !document.hidden)
      this.jadwal = window.setTimeout(() => {
        this.jadwal = 0
        this.peta?.triggerRepaint()
      }, this.o.selangMs())
  }
}
