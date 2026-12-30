// Peta MapLibre GL JS v6 di atas peta dasar OpenFreeMap.
// Bila dataset punya grid: laju/kategori tampil per piksel (sekitar 80 m) dan titik terpilih
// disorot sebagai blok piksel. Tanpa grid (mis. data unggahan): koroplet per kelurahan.
import { useEffect, useRef, useState } from 'react'
import { Map as PetaGL, Marker, Popup, addProtocol, setWorkerUrl, type GeoJSONSource, type ImageSource, type FilterSpecification, type MapGeoJSONFeature, type MapLayerMouseEvent, type PaddingOptions } from 'maplibre-gl'
import type { ExpressionSpecification, GeoJSONSourceSpecification, StyleSpecification } from '@maplibre/maplibre-gl-style-spec'
// MapLibre v6 memuat worker dari file terpisah; Vite membundelnya lewat ?worker&url.
import urlPekerja from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import { BANGUNAN_RAWAN, DEKOR_3D, KAMERA_PILIH, WARNA_ALAM, LABEL_KATEGORI, LAJU_BINS, MAP, RAMP, SATELIT, UKUR_ZOOM, UKUR_ZOOM_MAKS, WARNA_AIR, WARNA_KATEGORI } from '../lib/config'
import { geojsonPeta } from '../lib/data'
import { fmt } from '../lib/format'
import { mergeBBox, polygonsOf } from '../lib/geo'
import { batasBlok, lukisGrid, nilaiDi, type Grid, type RGBA } from '../lib/grid'
import { geojsonAir, lukisTanpaAir, type RuasAir } from '../lib/jaringan'
import { JENIS_LAPIS, konteksDi, LABEL_LAPIS, lapisBahaya, type JenisLapis, type LapisKonteks } from '../lib/konteks'
import { geserAtasPx, layarKecil, PECAHAN_SEDANG } from '../lib/layar'
import { bacaLokasi } from '../lib/lokasi'
import { binLaju, hitungProyeksi, klasifikasi, teksProyeksi } from '../lib/risk'
import { jembatanPeta, kawasanById, useApp } from '../lib/store'
import { geojsonRawan, susunBangunanRawan, ubinDekat } from '../lib/bangunanRawan'
import { susunDekor, type BahanDekor, type BidangDasar } from '../lib/dekor3d'
import { elevasiDi, faseSimulasi, gambarKedalaman, isiUbinTerrarium, jarakM, konturTurun, lingkaranSim, susunMedan, type MedanTurun } from '../lib/tema3d'
import { cincinBangunan } from '../lib/ukur'
import { wilayahById, wilayahDiTitik } from '../lib/wilayah'
import type { BBox, Kawasan, ModePeta, Position, Tema, Tenor, Thresholds } from '../lib/types'
import { Notice } from '../ui/primitives'
import { LapisDekor } from './lapisDekor'
import PanelUkur from './UkurLuas'

setWorkerUrl(urlPekerja)

const SRC = 'pa-kawasan'
const L_ISI = 'pa-kawasan-isi'
const L_RTH_LAHAN = 'pa-rth-lahan'
const L_RTH_TAMAN = 'pa-rth-taman'
const L_RTH_RUMPUT = 'pa-rth-rumput'
const L_RTH_HUTAN = 'pa-rth-hutan'
const L_ARSIR = 'pa-kawasan-arsir'
const L_GARIS = 'pa-kawasan-garis'
const L_PILIH_LUAR = 'pa-pilih-luar'
const L_PILIH = 'pa-pilih'
const L_BANGUNAN = 'pa-bangunan'
const ARSIR = 'pa-hatch'
const SRC_GRID = 'pa-grid'
const L_GRID = 'pa-grid-piksel'
const SRC_BLOK = 'pa-blok'
const L_BLOK_LUAR = 'pa-blok-luar'
const L_BLOK = 'pa-blok-garis'
// Sorotan kelurahan yang memuat titik terpilih: area di luarnya diredupkan, batasnya diberi cahaya.
const SRC_REDUP = 'pa-redup'
const L_REDUP = 'pa-redup-isi'
const L_PILIH_HALO = 'pa-pilih-halo'
// sorotan lokasi terpilih: teal logo (sama dengan --accent di styles/app.css), kontras dengan skala jingga
const aksen = (gelap: boolean) => (gelap ? '#34b5a3' : '#13796f')
const srcKonteks = (j: JenisLapis) => `pa-konteks-${j}`
const lIsiKonteks = (j: JenisLapis) => `pa-konteks-${j}-isi`
const lGarisKonteks = (j: JenisLapis) => `pa-konteks-${j}-garis`
const lPendarKonteks = (j: JenisLapis) => `pa-konteks-${j}-pendar`
// Relief bayangan dan medan 3D dari ubin elevasi terbuka (Mapzen Terrain Tiles di AWS Open Data).
// Dua sumber terpisah: MapLibre menyarankan sumber berbeda untuk hillshade dan terrain.
const DEM_URL = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'
const DEM_ATRIBUSI = '<a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md" target="_blank" rel="noopener">Relief © Mapzen</a>'
const SRC_DEM = 'pa-dem'
const SRC_DEM_3D = 'pa-dem-3d'
const L_RELIEF = 'pa-relief'
const EKSAGERASI_3D = 1.6
const OPASITAS_GRID = { biasa: { light: 0.76, dark: 0.82 }, satelit: { light: 0.56, dark: 0.6 }, sim: { light: 0.42, dark: 0.48 }, rawan: { light: 0.3, dark: 0.36 }, konteks: { light: 0.3, dark: 0.34 }, ukur: { light: 0.14, dark: 0.18 } }
// Jaringan air minum menurut RDTR (A3): garis pipa dan sel yang turun cepat tanpa jaringan dalam jangkauan
const SRC_AIR_GARIS = 'pa-air-garis'
const L_AIR_SELUBUNG = 'pa-air-selubung'
const L_AIR_GARIS = 'pa-air-garis'
const SRC_AIR_TANPA = 'pa-air-tanpa'
const L_AIR_TANPA = 'pa-air-tanpa'
// Ukur luas rumah: bentuk yang sedang digambar atau hasil ukur terakhir
const SRC_UKUR = 'pa-ukur'
const L_UKUR_ISI = 'pa-ukur-isi'
const L_UKUR_GARIS = 'pa-ukur-garis'
const L_UKUR_TITIK = 'pa-ukur-titik'
// Citra satelit: di atas isian peta dasar, di bawah semua lapis kita dan jalan/label peta dasar
const SRC_SATELIT = 'pa-satelit'
const L_SATELIT = 'pa-satelit'
// Simulasi turun tanah di sekitar titik terpilih: DEM buatan (permukaan mulus yang turun) sebagai terrain,
// bayangan lereng cekungan, dan garis batas lingkaran simulasi. Ubin DEM dibuat di peramban lewat protokol.
const PROTOKOL_SIM = 'subten-sim'
const SRC_SIM_DEM = 'pa-sim-dem'
const SRC_SIM_BAYANG = 'pa-sim-bayang'
const L_SIM_BAYANG = 'pa-sim-bayang'
const SRC_SIM_CINCIN = 'pa-sim-cincin'
const L_SIM_CINCIN = 'pa-sim-cincin'
/** bayangan kedalaman: makin dalam turunnya, makin gelap tanahnya */
const SRC_SIM_GELAP = 'pa-sim-gelap'
const L_SIM_GELAP = 'pa-sim-gelap'
/** garis kontur turun (cm nyata) dan labelnya */
const SRC_SIM_KONTUR = 'pa-sim-kontur'
const L_SIM_KONTUR = 'pa-sim-kontur'
const L_SIM_KONTUR_LABEL = 'pa-sim-kontur-label'
const L_SIM_CINCIN_TEPI = 'pa-sim-cincin-tepi'
const L_SIM_KONTUR_TEPI = 'pa-sim-kontur-tepi'
const L_SIM_SEMUA = [L_SIM_GELAP, L_SIM_BAYANG, L_SIM_CINCIN_TEPI, L_SIM_CINCIN, L_SIM_KONTUR_TEPI, L_SIM_KONTUR, L_SIM_KONTUR_LABEL]
const PNG_KOSONG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII='
/** kekuatan bayangan lereng cekungan di akhir tenor */
const BAYANG_SIM = 1
/** opasitas bangunan 3D: biasa, dan selama simulasi (tembus pandang supaya bentuk tanah terlihat) */
const OPASITAS_BANGUNAN = { light: 0.8, dark: 0.82, sim: 0.45 }
/** sumber vektor peta dasar OpenFreeMap (lapis bangunan) */
const SRC_DASAR = 'openmaptiles'

const ekspr = (e: unknown) => e as ExpressionSpecification
const KOSONG = { type: 'FeatureCollection' as const, features: [] }

// Kotak jauh lebih luas dari batas gerak peta: lubangnya adalah kelurahan terpilih.
const DUNIA: Position[] = [
  [109.4, -8],
  [111.5, -8],
  [111.5, -6.1],
  [109.4, -6.1],
  [109.4, -8],
]
const luasBertanda = (r: Position[]) => r.reduce((a, p, i) => (i ? a + (r[i - 1]![0] * p[1] - p[0] * r[i - 1]![1]) : a), 0) / 2
/** MapLibre mengenali lubang dari arah putaran yang berlawanan dengan cincin luar. */
const searah = (r: Position[], berlawananJarum: boolean) => ((luasBertanda(r) > 0) === berlawananJarum ? r : [...r].reverse())

function topengLuar(k: Kawasan) {
  return {
    type: 'FeatureCollection' as const,
    features: [
      {
        type: 'Feature' as const,
        properties: {},
        geometry: { type: 'Polygon' as const, coordinates: [searah(DUNIA, true), ...polygonsOf(k.geometry).map((p) => searah(p[0]!, false))] },
      },
    ],
  }
}


function warnaIsi(mode: ModePeta, tema: Tema, t: Thresholds): ExpressionSpecification {
  const w = WARNA_KATEGORI[tema]
  const tak = ['==', ['get', 'memadai'], false]
  if (mode === 'kategori') {
    return ekspr(['case', tak, w['tidak-memadai'], ['>=', ['get', 'laju'], t.tinggi], w.tinggi, ['>=', ['get', 'laju'], t.sedang], w.sedang, w.rendah])
  }
  const r = RAMP[tema]
  return ekspr([
    'case',
    tak,
    w['tidak-memadai'],
    ['step', ['get', 'laju'], r[0], LAJU_BINS[0], r[1], LAJU_BINS[1], r[2], LAJU_BINS[2], r[3], LAJU_BINS[3], r[4]],
  ])
}

/** Dengan grid, isi kelurahan dibuat tembus pandang (tetap menangkap kursor untuk tooltip). */
function opasitasIsi(adaGrid: boolean, gelap: boolean): ExpressionSpecification | number {
  if (adaGrid) return 0
  return ekspr(['case', ['boolean', ['feature-state', 'hover'], false], 0.92, gelap ? 0.78 : 0.7])
}

function rgba(hex: string, alfa = 255): RGBA {
  const n = Number.parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255, alfa]
}

/** Grid sebagai PNG (data URL): satu piksel gambar = satu piksel data. */
function gambarGrid(grid: Grid, mode: ModePeta, tema: Tema, t: Thresholds): string {
  const w = WARNA_KATEGORI[tema]
  const kosong = rgba(w['tidak-memadai'], 150)
  const data =
    mode === 'kategori'
      ? lukisGrid(grid, (laju) => (laju >= t.tinggi ? 2 : laju >= t.sedang ? 1 : 0), [rgba(w.rendah), rgba(w.sedang), rgba(w.tinggi)], kosong)
      : lukisGrid(grid, binLaju, RAMP[tema].map((h) => rgba(h)), kosong)
  const { nx, ny } = grid.kepala
  const c = document.createElement('canvas')
  c.width = nx
  c.height = ny
  c.getContext('2d')!.putImageData(new ImageData(data, nx, ny), 0, 0)
  return c.toDataURL('image/png')
}

type Sudut = [[number, number], [number, number], [number, number], [number, number]]
function sudutGrid(grid: Grid): Sudut {
  const [barat, selatan, timur, utara] = grid.kepala.bbox
  return [[barat, utara], [timur, utara], [timur, selatan], [barat, selatan]]
}

function poligonKotak(b: BBox) {
  return {
    type: 'FeatureCollection' as const,
    features: [
      {
        type: 'Feature' as const,
        properties: {},
        geometry: { type: 'Polygon' as const, coordinates: [[[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]], [b[0], b[1]]]] },
      },
    ],
  }
}

/** Pola arsir 45 derajat untuk "data tidak memadai". */
function gambarArsir(tema: Tema): ImageData {
  const n = 16
  const c = document.createElement('canvas')
  c.width = n
  c.height = n
  const g = c.getContext('2d')!
  g.strokeStyle = tema === 'dark' ? 'rgba(255,255,255,0.36)' : 'rgba(15,29,51,0.36)'
  g.lineWidth = 1.4
  for (const o of [-16, -8, 0, 8, 16]) {
    g.beginPath()
    g.moveTo(o, n)
    g.lineTo(o + n, 0)
    g.stroke()
  }
  return g.getImageData(0, 0, n, n)
}

/** Gaya cadangan bila peta dasar gagal dimuat (mis. tanpa internet): latar polos. */
function gayaCadangan(tema: Tema): StyleSpecification {
  return {
    version: 8,
    sources: {},
    layers: [{ id: 'latar', type: 'background', paint: { 'background-color': tema === 'dark' ? '#0b1220' : '#e9edf3' } }],
  }
}

/** Ruang kosong supaya titik fokus tidak tertutup panel. laporan=true: di ponsel, lembar laporan
 *  menutup bagian bawah layar (posisi sedang), jadi titik ditaruh di peta yang masih terlihat. */
function bantalan(laporan = false): PaddingOptions {
  if (!layarKecil()) return { left: 440, top: 96, right: 76, bottom: 56 }
  const bawah = laporan ? Math.round(window.innerHeight * PECAHAN_SEDANG) : 230
  const atas = geserAtasPx()
  return { left: 24, top: 150 + atas, right: 64, bottom: Math.min(bawah, window.innerHeight - 260 - atas) }
}

/** Paskan kotak ke layar dengan bantalan(). Bantalan yang tersimpan di kamera (dari flyTo ke titik
 *  terpilih, di ponsel bawahnya 56% layar) dinolkan dulu: MapLibre menjumlahkannya dengan bantalan
 *  baru, dan di ponsel jumlahnya melebihi tinggi layar sehingga fitBounds batal diam-diam
 *  ("Map cannot fit within canvas"), dan peta tertinggal di lokasi lama. */
function pasKotak(map: PetaGL, kotak: BBox, pitch: number, duration: number) {
  map.setPadding({ top: 0, right: 0, bottom: 0, left: 0 })
  map.fitBounds([[kotak[0], kotak[1]], [kotak[2], kotak[3]]], { padding: bantalan(), pitch, bearing: MAP.bearing, duration })
}

interface Ringkas {
  kawasan: Kawasan[]
  grid: Grid | null
  tema: Tema
  modePeta: ModePeta
  thresholds: Thresholds
  tigaD: boolean
  satelit: boolean
  konteks: Partial<Record<JenisLapis, LapisKonteks>>
  lapisKonteks: JenisLapis | null
  lapisAir: boolean
  garisAir: RuasAir[] | null
  ukur: { titik: Position[] } | null
}

/** Lapis air tampil hanya bila dinyalakan dan grid wilayah punya data jaringan. */
const airTampil = (s: Ringkas) => s.lapisAir && !!s.grid?.air
/** Citra satelit tampil bila dinyalakan, dan selalu saat mengukur rumah (atap terlihat jelas). */
const satelitTampil = (s: Ringkas) => s.satelit || !!s.ukur
// saat mengukur rumah, piksel dibuat sangat tipis supaya bentuk bangunan peta dasar terlihat
const opasitasGrid = (s: Ringkas) =>
  OPASITAS_GRID[s.ukur ? 'ukur' : s.lapisKonteks || airTampil(s) ? 'konteks' : rawanAktif ? 'rawan' : simAktif ? 'sim' : satelitTampil(s) ? 'satelit' : 'biasa'][s.tema]

/** Citra satelit dan relief: relief bayangan disembunyikan di atas citra (citra sudah berbayang). */
function terapkanSatelit(map: PetaGL, s: Ringkas): void {
  const tampil = satelitTampil(s)
  if (map.getLayer(L_SATELIT)) map.setLayoutProperty(L_SATELIT, 'visibility', tampil ? 'visible' : 'none')
  if (map.getLayer(L_RELIEF)) map.setLayoutProperty(L_RELIEF, 'visibility', tampil ? 'none' : 'visible')
  if (map.getLayer(L_GRID)) map.setPaintProperty(L_GRID, 'raster-opacity', opasitasGrid(s))
}

const kurangGerak = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/** Perangkat hemat: prosesor ≤ 4 inti, memori ≤ 4 GB, atau mode hemat data. Animasi hiasan diperlambat. */
function perangkatHemat(): boolean {
  if (typeof navigator === 'undefined') return false
  const n = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } }
  return (n.hardwareConcurrency || 8) <= 4 || (n.deviceMemory ?? 8) <= 4 || !!n.connection?.saveData
}

/** Kerapatan piksel kanvas peta: dibatasi di HP bermemori kecil atau mode hemat data (deviceMemory hanya ada di
 *  Chrome/Android; perangkat yang tidak melaporkannya tidak diubah). undefined = bawaan MapLibre. */
function rasioPikselPeta(): number | undefined {
  if (typeof navigator === 'undefined' || typeof window === 'undefined') return undefined
  const n = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } }
  const lemah = (n.deviceMemory ?? 8) <= 4 || !!n.connection?.saveData
  return lemah && window.devicePixelRatio > MAP.rasioPikselHemat ? MAP.rasioPikselHemat : undefined
}

/** Jalankan fn setelah kamera berhenti dan ubin termuat. Diperiksa berkala, tidak bergantung pada satu event
 *  "idle" (bisa terlewat saat peta baru dimuat). Harus diam dua pemeriksaan berturut-turut: tepat setelah
 *  kamera berhenti, ubin tampilan akhir belum diminta. Paling lama menunggu 6 detik setelah kamera diam. */
function setelahDiam(map: PetaGL, fn: () => void): () => void {
  let batal = false
  let pewaktu = 0
  let diamBeruntun = 0
  let diamSejak = 0
  const cek = () => {
    if (batal) return
    const kini = performance.now()
    if (map.isMoving()) {
      diamBeruntun = 0
      diamSejak = 0
    } else {
      if (!diamSejak) diamSejak = kini
      diamBeruntun = map.areTilesLoaded() ? diamBeruntun + 1 : 0
      if (diamBeruntun >= 2 || kini - diamSejak > 6000) {
        fn()
        return
      }
    }
    pewaktu = window.setTimeout(cek, 120)
  }
  pewaktu = window.setTimeout(cek, 120)
  return () => {
    batal = true
    window.clearTimeout(pewaktu)
  }
}

/** Simulasi turun tanah sedang tampil di peta (terrain memakai DEM simulasi). */
let simAktif = false
/** Medan yang sedang dilayani protokol ubin; kunci berganti tiap simulasi baru supaya ubin lama tidak terpakai. */
let medanKini: { kunci: string; medan: MedanTurun } | null = null
let nomorSim = 0
let protokolTerpasang = false
let konturF = -1

/** Daftarkan protokol ubin DEM simulasi (sekali): subten-sim://kunci/z/x/y -> ubin terrarium 256 px. */
function pasangProtokolSim(): void {
  if (protokolTerpasang) return
  protokolTerpasang = true
  addProtocol(PROTOKOL_SIM, async (params) => {
    const m = /^subten-sim:\/\/([^/]+)\/(\d+)\/(\d+)\/(\d+)/.exec(params.url)
    if (!m) throw new Error('alamat ubin simulasi tidak sah')
    const medan = medanKini && medanKini.kunci === m[1] ? medanKini.medan : null
    const px = isiUbinTerrarium(medan, Number(m[2]), Number(m[3]), Number(m[4]))
    return { data: await createImageBitmap(new ImageData(px, 256, 256), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }) }
  })
}

/** Atur seberapa jauh tanah sudah turun (0 = hari ini, 1 = akhir tenor) lewat exaggeration terrain, tanpa
 *  membuat ulang terrain (setTerrain membuat ulang terrain dan seluruh teksturnya, terlalu berat per frame).
 *  Bidang internal MapLibre ini dibaca ulang tiap frame oleh shader dan oleh sampler elevasi. */
function aturTurun(map: PetaGL, f: number): void {
  const t = (map as unknown as { terrain?: { exaggeration: number; coverage?: { exaggeration: number } } | null }).terrain
  if (t) {
    const e = Math.max(0.0001, f)
    t.exaggeration = e
    if (t.coverage) t.coverage.exaggeration = e
  }
  if (map.getLayer(L_SIM_BAYANG)) map.setPaintProperty(L_SIM_BAYANG, 'hillshade-exaggeration', BAYANG_SIM * f)
  if (map.getLayer(L_SIM_GELAP)) map.setPaintProperty(L_SIM_GELAP, 'raster-opacity', f)
  // kontur dihitung ulang tiap kemajuan 3% saja: cukup halus, tanpa membebani sumber geojson tiap frame
  if (medanKini && (f >= 1 || f <= 0 || Math.abs(f - konturF) >= 0.03)) {
    konturF = f
    ;(map.getSource(SRC_SIM_KONTUR) as GeoJSONSource | undefined)?.setData({
      type: 'FeatureCollection',
      features: konturTurun(medanKini.medan, f).map((k) => ({
        type: 'Feature' as const,
        properties: { cm: k.cm },
        geometry: { type: 'MultiLineString' as const, coordinates: k.garis },
      })),
    })
  }
  map.triggerRepaint()
}

/** Jalankan animasi: jeda, lalu permukaan turun mulus dari tahun 0 sampai tenor. */
function jalankanSimulasi(map: PetaGL, padaF: (f: number) => void): () => void {
  const mulai = performance.now()
  let bingkai = 0
  const langkah = (kini: number) => {
    if (!simAktif) return
    const { f, selesai } = faseSimulasi(kini - mulai)
    aturTurun(map, f)
    padaF(f)
    if (!selesai) bingkai = requestAnimationFrame(langkah)
  }
  bingkai = requestAnimationFrame(langkah)
  return () => cancelAnimationFrame(bingkai)
}

/** Bangunan peta dasar: 3D putih di tampilan 3D (berdiri di atas terrain, jadi ikut turun saat simulasi),
 *  tapak 2D di tampilan datar. */
function aturBangunanDasar(map: PetaGL, tigaD: boolean): void {
  // mode bangunan rawan: bangunan 3D biasa diganti bangunan setinggi perkiraan turun (di sekitar titik)
  const tiga = tigaD && !rawanAktif && !!map.getLayer(L_BANGUNAN)
  if (map.getLayer(L_BANGUNAN)) map.setLayoutProperty(L_BANGUNAN, 'visibility', tiga ? 'visible' : 'none')
  if (map.getLayer('building')) map.setLayoutProperty('building', 'visibility', tiga ? 'none' : 'visible')
}

// ---------- bangunan rawan: bangunan di sekitar titik setinggi perkiraan turun selama tenor (lib/bangunanRawan.ts) ----------
const SRC_RAWAN = 'pa-rawan'
const L_RAWAN = 'pa-bangunan-rawan'
const SRC_RAWAN_CINCIN = 'pa-rawan-cincin'
const L_RAWAN_CINCIN = 'pa-rawan-cincin'
let rawanAktif = false
const tinggiRawan = (f: number) => ekspr(['*', ['get', 'tinggi'], f])

/** Poligon bangunan peta dasar dari ubin termuat di sekitar pusat. Ubin jauh dilewati sebelum geometrinya dibaca:
 *  membaca geometri seluruh ubin (puluhan ribu bangunan) memakan ratusan milidetik. */
function poligonBangunan(map: PetaGL, pusat: Position, radiusM: number): Position[][][] {
  const hasil: Position[][][] = []
  for (const f of map.querySourceFeatures(SRC_DASAR, { sourceLayer: 'building' })) {
    if (!ubinDekat(f._z, f._x, f._y, pusat, radiusM)) continue
    const g = f.geometry
    if (g.type === 'Polygon') hasil.push(g.coordinates as Position[][])
    else if (g.type === 'MultiPolygon') for (const p of g.coordinates) hasil.push(p as Position[][])
  }
  return hasil
}

/** Tampilkan atau sembunyikan bangunan rawan; bangunan 3D biasa dan piksel menyesuaikan. */
function aturTampilRawan(map: PetaGL, aktif: boolean): void {
  rawanAktif = aktif
  const s = useApp.getState()
  for (const id of [L_RAWAN, L_RAWAN_CINCIN]) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', aktif ? 'visible' : 'none')
  aturBangunanDasar(map, s.tigaD)
  if (map.getLayer(L_GRID)) map.setPaintProperty(L_GRID, 'raster-opacity', opasitasGrid(s))
}

/** Susun ulang bangunan rawan dari ubin yang termuat (dipanggil lagi setelah peta bergeser). */
function isiRawan(map: PetaGL): void {
  const s = useApp.getState()
  const src = map.getSource(SRC_RAWAN) as GeoJSONSource | undefined
  if (!rawanAktif || !src || !s.selection || !s.grid) return
  const daftar = susunBangunanRawan(s.grid, poligonBangunan(map, s.selection.lngLat, BANGUNAN_RAWAN.radiusM), s.selection.lngLat, s.tenor)
  src.setData(geojsonRawan(daftar) as unknown as Parameters<GeoJSONSource['setData']>[0])
}

/** Bangunan tumbuh dari tanah sampai tinggi penuh. Mengembalikan fungsi batal (langsung ke tinggi penuh). */
function tumbuhkanRawan(map: PetaGL): () => void {
  const t0 = performance.now()
  let id = 0
  const atur = (f: number) => {
    if (map.getLayer(L_RAWAN)) map.setPaintProperty(L_RAWAN, 'fill-extrusion-height', tinggiRawan(f))
  }
  const langkah = () => {
    const u = Math.min(1, (performance.now() - t0) / BANGUNAN_RAWAN.tumbuhMs)
    atur(Math.round((1 - (1 - u) ** 3) * 1000) / 1000)
    if (u < 1) id = requestAnimationFrame(langkah)
  }
  id = requestAnimationFrame(langkah)
  return () => {
    cancelAnimationFrame(id)
    atur(1)
  }
}

/** Pasang medan simulasi baru: ubin DEM berkunci baru, garis lingkaran, bayangan, dan terrain simulasi. */
function pasangSimulasi(map: PetaGL, medan: MedanTurun): void {
  nomorSim += 1
  medanKini = { kunci: String(nomorSim), medan }
  const url = `${PROTOKOL_SIM}://${medanKini.kunci}/{z}/{x}/{y}`
  for (const id of [SRC_SIM_DEM, SRC_SIM_BAYANG]) (map.getSource(id) as unknown as { setTiles?: (t: string[]) => void } | undefined)?.setTiles?.([url])
  ;(map.getSource(SRC_SIM_CINCIN) as GeoJSONSource | undefined)?.setData({
    type: 'Feature',
    properties: {},
    geometry: { type: 'LineString', coordinates: lingkaranSim(medan.pusat, medan.radiusM) },
  })
  const gelap = useApp.getState().tema === 'dark'
  const n = medan.n
  const kanvas = document.createElement('canvas')
  kanvas.width = n
  kanvas.height = n
  kanvas.getContext('2d')!.putImageData(new ImageData(gambarKedalaman(medan, gelap ? [0, 0, 0] : [43, 26, 14], gelap ? 0.62 : 0.55), n, n), 0, 0)
  const [b, sl, t, u] = medan.bbox
  ;(map.getSource(SRC_SIM_GELAP) as ImageSource | undefined)?.updateImage({
    url: kanvas.toDataURL('image/png'),
    coordinates: [[b, u], [t, u], [t, sl], [b, sl]],
  })
  konturF = -1
  // tepat di atas piksel grid (grid bisa terpasang belakangan dan menutupi bayangan)
  if (map.getLayer(L_ISI)) for (const l of [L_SIM_GELAP, L_SIM_BAYANG]) if (map.getLayer(l)) map.moveLayer(l, L_ISI)
  for (const l of L_SIM_SEMUA) if (map.getLayer(l)) map.setLayoutProperty(l, 'visibility', 'visible')
  simAktif = true
  aturTampilanSim(map)
  // kamera tidak ikut turun bersama tanah di tengah layar: yang turun tanahnya, bukan pandangan
  map.setCenterClampedToGround(false)
  if (map.getTerrain()?.source !== SRC_SIM_DEM) map.setTerrain({ source: SRC_SIM_DEM, exaggeration: 1 })
  lapisDekor?.sampelUlang()
}

/** Lepas simulasi: terrain kembali ke DEM nyata (3D) atau datar (2D). */
function lepasSimulasi(map: PetaGL, tigaD: boolean): void {
  if (!simAktif) return
  simAktif = false
  medanKini = null
  for (const l of L_SIM_SEMUA) if (map.getLayer(l)) map.setLayoutProperty(l, 'visibility', 'none')
  for (const id of [SRC_SIM_CINCIN, SRC_SIM_KONTUR]) (map.getSource(id) as GeoJSONSource | undefined)?.setData(KOSONG)
  map.setCenterClampedToGround(true)
  aturTampilanSim(map)
  terapkanMedan(map, tigaD, useApp.getState().tema === 'dark')
  lapisDekor?.sampelUlang()
}

/** Selama simulasi: warna piksel dihaluskan dan ditipiskan, bangunan tembus pandang, supaya bentuk permukaan
 *  tanah yang turun terbaca. Di luar simulasi kembali ke piksel tegas dan bangunan biasa. */
function aturTampilanSim(map: PetaGL): void {
  const s = useApp.getState()
  if (map.getLayer(L_GRID)) {
    map.setPaintProperty(L_GRID, 'raster-resampling', simAktif ? 'linear' : 'nearest')
    map.setPaintProperty(L_GRID, 'raster-opacity', opasitasGrid(s))
  }
  if (map.getLayer(L_BANGUNAN)) map.setPaintProperty(L_BANGUNAN, 'fill-extrusion-opacity', simAktif ? OPASITAS_BANGUNAN.sim : OPASITAS_BANGUNAN[s.tema])
}

// ---------- hiasan 3D: pohon, lampu jalan, mobil (lib/dekor3d.ts, lapisDekor.ts) ----------
const L_DEKOR = 'pa-dekor-3d'
let lapisDekor: LapisDekor | null = null
let dekorPusat: Position | null = null
let batalDekor: (() => void) | null = null
let pewaktuSampel = 0

/** Tinggi tanah mentah (m, tanpa pelebih-lebihan) di lng/lat: DEM simulasi saat simulasi tampil, selain itu
 *  terrain yang tergambar dibagi pelebih-lebihannya. */
function tinggiMentah(map: PetaGL, lng: number, lat: number): number {
  if (simAktif && medanKini) return elevasiDi(medanKini.medan, lng, lat)
  const t = (map as unknown as { terrain?: { exaggeration: number } | null }).terrain
  if (!t || t.exaggeration <= 1e-6) return 0
  return (map.queryTerrainElevation([lng, lat]) ?? 0) / t.exaggeration
}

/** Bahan hiasan dari ubin peta dasar yang termuat: jalan, bangunan, air, dan lahan hijau. */
function bahanDekor(map: PetaGL): BahanDekor {
  const bahan: BahanDekor = { jalan: [], bangunan: [], hijau: [], air: [] }
  const ambil = (lapis: string) => map.querySourceFeatures(SRC_DASAR, { sourceLayer: lapis })
  const bidang = (ke: BidangDasar[], kelas: string, g: MapGeoJSONFeature['geometry']) => {
    if (g.type === 'Polygon') ke.push({ kelas, cincin: g.coordinates as Position[][] })
    else if (g.type === 'MultiPolygon') for (const p of g.coordinates) ke.push({ kelas, cincin: p as Position[][] })
  }
  for (const f of ambil('transportation')) {
    const kelas = String(f.properties?.class ?? '')
    if (!(kelas in DEKOR_3D.lebarJalanM) || f.properties?.brunnel === 'tunnel') continue
    const g = f.geometry
    if (g.type === 'LineString') bahan.jalan.push({ kelas, titik: g.coordinates as Position[] })
    else if (g.type === 'MultiLineString') for (const t of g.coordinates) bahan.jalan.push({ kelas, titik: t as Position[] })
  }
  for (const f of ambil('building')) bidang(bahan.bangunan, 'building', f.geometry)
  for (const f of ambil('water')) bidang(bahan.air, String(f.properties?.class ?? 'water'), f.geometry)
  for (const f of ambil('landcover')) {
    const kelas = String(f.properties?.class ?? '')
    if (kelas === 'wood' || kelas === 'forest' || kelas === 'grass') bidang(bahan.hijau, kelas, f.geometry)
  }
  for (const f of ambil('landuse')) if (f.properties?.class === 'cemetery') bidang(bahan.hijau, 'cemetery', f.geometry)
  for (const f of ambil('park')) bidang(bahan.hijau, 'park', f.geometry)
  return bahan
}

/** Hiasan tampil di tampilan 3D (bukan saat mengukur rumah). Disusun ulang setelah peta diam bila pusat peta
 *  bergeser lebih dari geserUlangM dari pusat susunan terakhir; selain itu cukup baca ulang tinggi tanahnya. */
function aturDekor(map: PetaGL): void {
  const l = lapisDekor
  if (!l || !map.getLayer(L_DEKOR)) return
  const s = useApp.getState()
  const boleh = s.tigaD && !s.ukur && !!map.getTerrain() && !!map.getSource(SRC_DASAR)
  l.aturAktif(boleh)
  if (!boleh || map.getZoom() < DEKOR_3D.zoomMin) {
    batalDekor?.()
    batalDekor = null
    return
  }
  const c = map.getCenter()
  if (dekorPusat && jarakM(dekorPusat, [c.lng, c.lat]) < DEKOR_3D.geserUlangM) {
    l.sampelUlang()
    return
  }
  batalDekor?.()
  batalDekor = setelahDiam(map, () => {
    batalDekor = null
    const k = map.getCenter()
    dekorPusat = [k.lng, k.lat]
    l.isi(susunDekor(bahanDekor(map), dekorPusat, layarKecil() ? DEKOR_3D.faktorLayarKecil : 1))
  })
}

/** Sel yang turun cepat tanpa jaringan air sebagai PNG (data URL), sejajar dengan grid laju. */
function gambarTanpaAir(grid: Grid, ambang: number): string {
  const { nx, ny } = grid.kepala
  const c = document.createElement('canvas')
  c.width = nx
  c.height = ny
  c.getContext('2d')!.putImageData(new ImageData(lukisTanpaAir(grid, ambang, rgba(WARNA_AIR.tanpa, 235)), nx, ny), 0, 0)
  return c.toDataURL('image/png')
}

// gambar dan data lapis air yang terakhir dipasang (berganti saat pindah wilayah atau ambang)
let kunciTanpaAir: { grid: Grid; ambang: number } | null = null
let dataGarisAir: RuasAir[] | null | undefined

/** Lapis jaringan air: pasang sumber bila perlu, perbarui datanya, atur tampil. Aman dipanggil berulang. */
function terapkanAir(map: PetaGL, s: Ringkas): void {
  if (!map.getLayer(L_ISI)) return
  const gelap = s.tema === 'dark'
  const tampil = airTampil(s)
  const simbolPertama = (map.getStyle().layers ?? []).find((l) => l.type === 'symbol')?.id
  // sel turun cepat tanpa jaringan: di atas piksel laju, di bawah garis pipa
  if (tampil && s.grid) {
    const src = map.getSource(SRC_AIR_TANPA) as ImageSource | undefined
    const baru = !kunciTanpaAir || kunciTanpaAir.grid !== s.grid || kunciTanpaAir.ambang !== s.thresholds.tinggi
    if (!src) map.addSource(SRC_AIR_TANPA, { type: 'image', url: gambarTanpaAir(s.grid, s.thresholds.tinggi), coordinates: sudutGrid(s.grid) })
    else if (baru) src.updateImage({ url: gambarTanpaAir(s.grid, s.thresholds.tinggi), coordinates: sudutGrid(s.grid) })
    kunciTanpaAir = { grid: s.grid, ambang: s.thresholds.tinggi }
    if (!map.getLayer(L_AIR_TANPA)) {
      map.addLayer({ id: L_AIR_TANPA, type: 'raster', source: SRC_AIR_TANPA, paint: { 'raster-resampling': 'nearest', 'raster-opacity': 0.88, 'raster-fade-duration': 0 } }, L_ISI)
    }
  }
  if (!map.getSource(SRC_AIR_GARIS)) {
    map.addSource(SRC_AIR_GARIS, { type: 'geojson', data: KOSONG })
    dataGarisAir = undefined
  }
  if (dataGarisAir !== s.garisAir) {
    ;(map.getSource(SRC_AIR_GARIS) as GeoJSONSource).setData(geojsonAir(s.garisAir) as never)
    dataGarisAir = s.garisAir
  }
  const utama = ['==', ['get', 'jenis'], 'transmisi']
  if (!map.getLayer(L_AIR_SELUBUNG)) {
    map.addLayer(
      {
        id: L_AIR_SELUBUNG,
        type: 'line',
        source: SRC_AIR_GARIS,
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': gelap ? '#0b1220' : '#ffffff',
          'line-opacity': 0.85,
          'line-width': ekspr(['interpolate', ['linear'], ['zoom'], 11, ['case', utama, 2.6, 1.4], 16, ['case', utama, 7, 4.2]]),
        },
      },
      simbolPertama,
    )
  }
  if (!map.getLayer(L_AIR_GARIS)) {
    map.addLayer(
      {
        id: L_AIR_GARIS,
        type: 'line',
        source: SRC_AIR_GARIS,
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': ekspr(['case', utama, WARNA_AIR.transmisi, WARNA_AIR.distribusi]),
          'line-width': ekspr(['interpolate', ['linear'], ['zoom'], 11, ['case', utama, 1.3, 0.6], 16, ['case', utama, 4, 2.2]]),
        },
      },
      simbolPertama,
    )
  }
  const v = tampil ? 'visible' : 'none'
  for (const l of [L_AIR_SELUBUNG, L_AIR_GARIS, L_AIR_TANPA]) if (map.getLayer(l)) map.setLayoutProperty(l, 'visibility', v)
  if (map.getLayer(L_GRID)) map.setPaintProperty(L_GRID, 'raster-opacity', opasitasGrid(s))
}

/** Bentuk ukur sebagai GeoJSON: poligon (minimal tiga sudut), garis tepi, dan titik sudut. */
function geojsonUkur(titik: Position[], menggambar: boolean) {
  const fitur: object[] = []
  if (titik.length >= 3) fitur.push({ type: 'Feature', properties: { jenis: 'isi' }, geometry: { type: 'Polygon', coordinates: [[...titik, titik[0]!]] } })
  if (titik.length >= 2) {
    const tepi = titik.length >= 3 ? [...titik, titik[0]!] : titik
    fitur.push({ type: 'Feature', properties: { jenis: 'tepi' }, geometry: { type: 'LineString', coordinates: tepi } })
  }
  if (menggambar) for (const p of titik) fitur.push({ type: 'Feature', properties: { jenis: 'sudut' }, geometry: { type: 'Point', coordinates: p } })
  return { type: 'FeatureCollection' as const, features: fitur }
}

/** Bentuk bangunan peta dasar (OpenStreetMap) yang diketuk. null bila tidak ada bangunan di sana. */
function bangunanDi(map: PetaGL, titikLayar: { x: number; y: number }, di: Position): Position[] | null {
  const ids = (map.getStyle().layers ?? []).filter((l) => 'source-layer' in l && l['source-layer'] === 'building' && map.getLayer(l.id)).map((l) => l.id)
  if (!ids.length) return null
  for (const f of map.queryRenderedFeatures([titikLayar.x, titikLayar.y], { layers: ids })) {
    const c = cincinBangunan(f.geometry as { type: string; coordinates?: unknown }, di)
    if (c) return c
  }
  return null
}

// data terakhir yang dipasang ke tiap sumber lapis konteks (berganti saat pindah wilayah)
const dataKonteks = new Map<string, unknown>()

/** Lapis konteks (pola ruang, geologi): pasang yang sudah termuat, tampilkan hanya yang dipilih. */
function terapkanKonteks(map: PetaGL, s: Ringkas): void {
  if (!map.getLayer(L_ISI)) return
  const gelap = s.tema === 'dark'
  for (const j of JENIS_LAPIS) {
    const l = s.konteks[j]
    const src = srcKonteks(j)
    if (!l) {
      // wilayah ini tidak punya lapis tersebut: kosongkan bila sumbernya pernah dipasang
      if (map.getSource(src) && dataKonteks.get(src) !== KOSONG) {
        ;(map.getSource(src) as GeoJSONSource).setData(KOSONG)
        dataKonteks.set(src, KOSONG)
      }
      continue
    }
    if (!map.getSource(src)) {
      map.addSource(src, { type: 'geojson', data: l.geojson as GeoJSONSourceSpecification['data'] })
      dataKonteks.set(src, l.geojson)
    } else if (dataKonteks.get(src) !== l.geojson) {
      ;(map.getSource(src) as GeoJSONSource).setData(l.geojson as GeoJSONSourceSpecification['data'] as never)
      dataKonteks.set(src, l.geojson)
    }
    // di bawah lapis redup, supaya sorotan kelurahan tetap bekerja
    const sebelum = map.getLayer(L_REDUP) ? L_REDUP : undefined
    const bahaya = lapisBahaya(j)
    if (!map.getLayer(lIsiKonteks(j))) {
      map.addLayer(
        { id: lIsiKonteks(j), type: 'fill', source: src, paint: { 'fill-color': ekspr(['get', 'warna']), 'fill-opacity': bahaya ? (gelap ? 0.46 : 0.5) : gelap ? 0.5 : 0.56, 'fill-antialias': true } },
        sebelum,
      )
    }
    // lapis bahaya: pendar lembut di tepi kelas, lalu garis tipis berwarna kelas (tanpa garis gelap yang keras)
    if (bahaya && !map.getLayer(lPendarKonteks(j))) {
      map.addLayer(
        {
          id: lPendarKonteks(j),
          type: 'line',
          source: src,
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: {
            'line-color': ekspr(['get', 'warna']),
            'line-width': ekspr(['interpolate', ['linear'], ['zoom'], 10, 3, 15, 12]),
            'line-blur': ekspr(['interpolate', ['linear'], ['zoom'], 10, 3, 15, 10]),
            'line-opacity': gelap ? 0.55 : 0.45,
          },
        },
        sebelum,
      )
    }
    if (!map.getLayer(lGarisKonteks(j))) {
      map.addLayer(
        {
          id: lGarisKonteks(j),
          type: 'line',
          source: src,
          layout: { 'line-join': 'round' },
          paint: bahaya
            ? { 'line-color': ekspr(['get', 'warna']), 'line-width': ekspr(['interpolate', ['linear'], ['zoom'], 10, 0.5, 15, 1.4]), 'line-opacity': 0.95 }
            : { 'line-color': gelap ? 'rgba(255,255,255,0.55)' : 'rgba(15,29,51,0.45)', 'line-width': ekspr(['interpolate', ['linear'], ['zoom'], 10, 0.6, 15, 1.6]) },
        },
        sebelum,
      )
    }
    const tampil = s.lapisKonteks === j ? 'visible' : 'none'
    map.setLayoutProperty(lIsiKonteks(j), 'visibility', tampil)
    map.setLayoutProperty(lGarisKonteks(j), 'visibility', tampil)
    if (map.getLayer(lPendarKonteks(j))) map.setLayoutProperty(lPendarKonteks(j), 'visibility', tampil)
  }
  if (map.getLayer(L_GRID)) map.setPaintProperty(L_GRID, 'raster-opacity', opasitasGrid(s))
  // saat lapis konteks tampil, redupan di luar kelurahan dibuat tipis supaya warna kelasnya tetap terbaca
  if (map.getLayer(L_REDUP)) map.setPaintProperty(L_REDUP, 'fill-opacity', opasitasRedup(s))
}

function opasitasRedup(s: Ringkas): number {
  const gelap = s.tema === 'dark'
  if (s.ukur) return 0
  if (s.lapisKonteks || airTampil(s)) return gelap ? 0.18 : 0.1
  return gelap ? 0.42 : 0.26
}

/** Pasang sumber dan layer kita di atas gaya peta dasar. Aman dipanggil berulang. */
function pasang(map: PetaGL, s: Ringkas): void {
  const layers = map.getStyle().layers ?? []
  const sebelumJalan = layers.find((l) => 'source-layer' in l && l['source-layer'] === 'transportation')?.id
  const simbolPertama = layers.find((l) => l.type === 'symbol')?.id
  const bawah = sebelumJalan ?? simbolPertama
  const gelap = s.tema === 'dark'
  const adaGrid = !!s.grid

  if (!map.hasImage(ARSIR)) map.addImage(ARSIR, gambarArsir(s.tema))
  if (!map.getSource(SRC)) map.addSource(SRC, { type: 'geojson', data: geojsonPeta(s.kawasan), promoteId: 'id' })

  // Relief bayangan tipis di bawah semua lapis data: perbukitan terlihat timbul, dataran pantai tetap rata.
  if (!map.getSource(SRC_DEM)) map.addSource(SRC_DEM, { type: 'raster-dem', tiles: [DEM_URL], tileSize: 256, maxzoom: 14, encoding: 'terrarium', attribution: DEM_ATRIBUSI })
  if (!map.getLayer(L_RELIEF)) {
    map.addLayer(
      {
        id: L_RELIEF,
        type: 'hillshade',
        source: SRC_DEM,
        paint: gelap
          ? { 'hillshade-exaggeration': 0.55, 'hillshade-shadow-color': '#000000', 'hillshade-highlight-color': 'rgba(160,185,230,0.22)', 'hillshade-accent-color': '#050a14' }
          : { 'hillshade-exaggeration': 0.3, 'hillshade-shadow-color': '#2b3a55', 'hillshade-highlight-color': 'rgba(255,255,255,0.55)', 'hillshade-accent-color': '#4f5b73' },
      },
      bawah,
    )
  }
  // citra satelit menutup isian peta dasar (air, guna lahan, bangunan datar); jalan dan label tetap di atasnya
  if (!map.getSource(SRC_SATELIT)) {
    map.addSource(SRC_SATELIT, { type: 'raster', tiles: [SATELIT.url], tileSize: 256, maxzoom: SATELIT.maxzoom, attribution: SATELIT.atribusi })
  }
  if (!map.getLayer(L_SATELIT)) {
    map.addLayer(
      { id: L_SATELIT, type: 'raster', source: SRC_SATELIT, layout: { visibility: satelitTampil(s) ? 'visible' : 'none' }, paint: { 'raster-fade-duration': 200 } },
      L_RELIEF,
    )
  }
  if (satelitTampil(s)) map.setLayoutProperty(L_RELIEF, 'visibility', 'none')
  warnaiAlam(map, s.tema)
  terapkanMedan(map, s.tigaD, gelap)

  if (s.grid && !map.getSource(SRC_GRID)) {
    map.addSource(SRC_GRID, { type: 'image', url: gambarGrid(s.grid, s.modePeta, s.tema, s.thresholds), coordinates: sudutGrid(s.grid) })
  }
  if (s.grid && !map.getLayer(L_GRID)) {
    // grid bisa tiba setelah lapis lain terpasang: selalu sisipkan di bawah lapis kita (konteks, redup)
    map.addLayer(
      { id: L_GRID, type: 'raster', source: SRC_GRID, paint: { 'raster-resampling': 'nearest', 'raster-opacity': opasitasGrid(s), 'raster-fade-duration': 0 } },
      map.getLayer(L_ISI) ? L_ISI : bawah,
    )
  }

  if (!map.getLayer(L_ISI)) {
    map.addLayer(
      { id: L_ISI, type: 'fill', source: SRC, paint: { 'fill-color': warnaIsi(s.modePeta, s.tema, s.thresholds), 'fill-opacity': opasitasIsi(adaGrid, gelap) } },
      bawah,
    )
  }
  if (!map.getLayer(L_ARSIR)) {
    map.addLayer(
      { id: L_ARSIR, type: 'fill', source: SRC, filter: ['==', ['get', 'memadai'], false], layout: { visibility: adaGrid ? 'none' : 'visible' }, paint: { 'fill-pattern': ARSIR } },
      bawah,
    )
  }
  if (!map.getLayer(L_GARIS)) {
    map.addLayer(
      {
        id: L_GARIS,
        type: 'line',
        source: SRC,
        paint: {
          'line-color': gelap ? 'rgba(255,255,255,0.3)' : 'rgba(15,29,51,0.26)',
          'line-width': ekspr(['interpolate', ['linear'], ['zoom'], 10, 0.5, 14, 1.3]),
        },
      },
      simbolPertama,
    )
  }
  // lapis redup: di atas piksel dan lapis konteks, di bawah jalan dan label peta dasar
  if (!map.getSource(SRC_REDUP)) map.addSource(SRC_REDUP, { type: 'geojson', data: KOSONG })
  if (!map.getLayer(L_REDUP)) {
    map.addLayer({ id: L_REDUP, type: 'fill', source: SRC_REDUP, paint: { 'fill-color': gelap ? '#000000' : '#0f1d33', 'fill-opacity': opasitasRedup(s) } }, bawah)
  }
  terapkanKonteks(map, s)
  const tanpaPilihan = ['==', ['get', 'id'], '__tidak_ada__'] as ['==', ['get', string], string]
  const luar = gelap ? '#070c16' : '#0f1d33'
  // Bangunan 3D dari tile vektor peta dasar (OpenMapTiles: layer "building", atribut render_height).
  if (map.getSource(SRC_DASAR) && !map.getLayer(L_BANGUNAN)) {
    map.addLayer(
      {
        id: L_BANGUNAN,
        type: 'fill-extrusion',
        source: SRC_DASAR,
        'source-layer': 'building',
        minzoom: 13,
        filter: ['!=', ['get', 'hide_3d'], true],
        layout: { visibility: s.tigaD ? 'visible' : 'none' },
        paint: {
          'fill-extrusion-color': gelap ? '#243149' : '#ffffff',
          'fill-extrusion-height': ekspr(['interpolate', ['linear'], ['zoom'], 13, 0, 14.2, ['coalesce', ['get', 'render_height'], 5]]),
          'fill-extrusion-base': ekspr(['coalesce', ['get', 'render_min_height'], 0]),
          'fill-extrusion-opacity': simAktif ? OPASITAS_BANGUNAN.sim : OPASITAS_BANGUNAN[gelap ? 'dark' : 'light'],
        },
      },
      simbolPertama,
    )
  }
  // bangunan rawan (kosong sampai efeknya mengisi) dan lingkaran batasnya
  if (!map.getSource(SRC_RAWAN)) map.addSource(SRC_RAWAN, { type: 'geojson', data: KOSONG })
  if (!map.getLayer(L_RAWAN)) {
    map.addLayer(
      {
        id: L_RAWAN,
        type: 'fill-extrusion',
        source: SRC_RAWAN,
        layout: { visibility: rawanAktif ? 'visible' : 'none' },
        paint: {
          'fill-extrusion-color': warnaIsi(s.modePeta, s.tema, s.thresholds),
          'fill-extrusion-height': tinggiRawan(1),
          'fill-extrusion-base': 0,
          'fill-extrusion-opacity': 0.95,
          'fill-extrusion-vertical-gradient': true,
        },
      },
      simbolPertama,
    )
  }
  if (!map.getSource(SRC_RAWAN_CINCIN)) map.addSource(SRC_RAWAN_CINCIN, { type: 'geojson', data: KOSONG })
  if (!map.getLayer(L_RAWAN_CINCIN)) {
    map.addLayer(
      {
        id: L_RAWAN_CINCIN,
        type: 'line',
        source: SRC_RAWAN_CINCIN,
        layout: { visibility: rawanAktif ? 'visible' : 'none', 'line-join': 'round' },
        paint: { 'line-color': gelap ? '#ffffff' : '#101a2b', 'line-width': 2.2, 'line-dasharray': [2, 1.4], 'line-opacity': 0.85 },
      },
      L_RAWAN,
    )
  }
  // hiasan 3D tepat di bawah bangunan: bangunan tembus pandang (saat simulasi) tetap menampakkan pohon di baliknya
  if (lapisDekor && !map.getLayer(L_DEKOR) && map.getSource(SRC_DASAR)) map.addLayer(lapisDekor, map.getLayer(L_BANGUNAN) ? L_BANGUNAN : simbolPertama)
  // Simulasi turun tanah (lihat lib/tema3d.ts): DEM simulasi untuk terrain, salinannya untuk bayangan lereng
  // (MapLibre menyarankan sumber terpisah), dan garis lingkaran batas. Kosong sampai efek simulasi mengisi.
  pasangProtokolSim()
  if (!map.getSource(SRC_SIM_DEM)) {
    // gaya baru (mis. ganti tema): simulasi dipasang ulang oleh efeknya
    simAktif = false
    medanKini = null
    for (const id of [SRC_SIM_DEM, SRC_SIM_BAYANG])
      if (!map.getSource(id)) map.addSource(id, { type: 'raster-dem', tiles: [`${PROTOKOL_SIM}://0/{z}/{x}/{y}`], tileSize: 256, maxzoom: 15, encoding: 'terrarium' })
  }
  if (!map.getSource(SRC_SIM_GELAP))
    map.addSource(SRC_SIM_GELAP, { type: 'image', url: PNG_KOSONG, coordinates: [[0, 0.001], [0.001, 0.001], [0.001, 0], [0, 0]] })
  if (!map.getLayer(L_SIM_GELAP)) {
    map.addLayer(
      {
        id: L_SIM_GELAP,
        type: 'raster',
        source: SRC_SIM_GELAP,
        layout: { visibility: 'none' },
        paint: { 'raster-opacity': 0, 'raster-resampling': 'linear', 'raster-fade-duration': 0 },
      },
      map.getLayer(L_ISI) ? L_ISI : simbolPertama,
    )
  }
  if (!map.getLayer(L_SIM_BAYANG)) {
    map.addLayer(
      {
        id: L_SIM_BAYANG,
        type: 'hillshade',
        source: SRC_SIM_BAYANG,
        layout: { visibility: 'none' },
        paint: {
          'hillshade-exaggeration': 0,
          'hillshade-illumination-anchor': 'map',
          'hillshade-illumination-direction': 315,
          'hillshade-shadow-color': gelap ? '#000000' : '#2b1d14',
          'hillshade-highlight-color': '#ffffff',
          'hillshade-accent-color': gelap ? '#000000' : '#2b1d14',
        },
      },
      map.getLayer(L_ISI) ? L_ISI : simbolPertama,
    )
  }
  if (!map.getSource(SRC_SIM_CINCIN)) map.addSource(SRC_SIM_CINCIN, { type: 'geojson', data: KOSONG })
  if (!map.getLayer(L_SIM_CINCIN_TEPI)) {
    map.addLayer(
      {
        id: L_SIM_CINCIN_TEPI,
        type: 'line',
        source: SRC_SIM_CINCIN,
        layout: { visibility: 'none', 'line-join': 'round' },
        paint: { 'line-color': '#101a2b', 'line-width': 5, 'line-opacity': 0.45, 'line-blur': 1 },
      },
      simbolPertama,
    )
  }
  if (!map.getLayer(L_SIM_CINCIN)) {
    map.addLayer(
      {
        id: L_SIM_CINCIN,
        type: 'line',
        source: SRC_SIM_CINCIN,
        layout: { visibility: 'none', 'line-join': 'round' },
        paint: { 'line-color': '#ffffff', 'line-width': 2.6, 'line-dasharray': [2, 1.4], 'line-opacity': 1 },
      },
      simbolPertama,
    )
  }
  if (!map.getSource(SRC_SIM_KONTUR)) map.addSource(SRC_SIM_KONTUR, { type: 'geojson', data: KOSONG })
  if (!map.getLayer(L_SIM_KONTUR_TEPI)) {
    map.addLayer(
      {
        id: L_SIM_KONTUR_TEPI,
        type: 'line',
        source: SRC_SIM_KONTUR,
        layout: { visibility: 'none', 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': '#2a1608', 'line-width': 5.5, 'line-opacity': 0.55, 'line-blur': 1 },
      },
      simbolPertama,
    )
  }
  if (!map.getLayer(L_SIM_KONTUR)) {
    map.addLayer(
      {
        id: L_SIM_KONTUR,
        type: 'line',
        source: SRC_SIM_KONTUR,
        layout: { visibility: 'none', 'line-join': 'round', 'line-cap': 'round' },
        // kuning terang: kontras dengan bangunan putih dan warna laju
        paint: { 'line-color': '#ffd84d', 'line-width': 2.6, 'line-opacity': 1 },
      },
      simbolPertama,
    )
  }
  if (!map.getLayer(L_SIM_KONTUR_LABEL)) {
    // di atas label peta dasar: angka kontur selalu terbaca
    map.addLayer({
      id: L_SIM_KONTUR_LABEL,
      type: 'symbol',
      source: SRC_SIM_KONTUR,
      layout: {
        visibility: 'none',
        'symbol-placement': 'line',
        'symbol-spacing': 260,
        'text-field': ['concat', ['to-string', ['get', 'cm']], ' cm'],
        'text-font': ['Noto Sans Bold'],
        'text-size': 12.5,
        'text-max-angle': 35,
        'text-keep-upright': true,
      },
      paint: { 'text-color': '#ffe27a', 'text-halo-color': '#2a1608', 'text-halo-width': 2 },
    })
  }
  aturBangunanDasar(map, s.tigaD)
  // Batas kelurahan terpilih: cahaya lebar, garis gelap, lalu garis aksen. Setelah bangunan 3D supaya tidak tertutup.
  if (!map.getLayer(L_PILIH_HALO)) {
    map.addLayer(
      {
        id: L_PILIH_HALO,
        type: 'line',
        source: SRC,
        filter: tanpaPilihan,
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': aksen(gelap), 'line-width': 16, 'line-blur': 12, 'line-opacity': gelap ? 0.55 : 0.7 },
      },
      simbolPertama,
    )
  }
  if (!map.getLayer(L_PILIH_LUAR)) {
    map.addLayer(
      { id: L_PILIH_LUAR, type: 'line', source: SRC, filter: tanpaPilihan, layout: { 'line-join': 'round' }, paint: { 'line-color': luar, 'line-width': 5.5 } },
      simbolPertama,
    )
  }
  if (!map.getLayer(L_PILIH)) {
    map.addLayer(
      { id: L_PILIH, type: 'line', source: SRC, filter: tanpaPilihan, layout: { 'line-join': 'round' }, paint: { 'line-color': aksen(gelap), 'line-width': 2.6 } },
      simbolPertama,
    )
  }
  // Blok piksel di sekitar titik terpilih (hanya terisi bila ada grid). Dipasang setelah
  // bangunan 3D supaya garisnya tidak tertutup: blok 240 m lebih kecil dari satu blok kota.
  if (!map.getSource(SRC_BLOK)) map.addSource(SRC_BLOK, { type: 'geojson', data: KOSONG })
  if (!map.getLayer(L_BLOK_LUAR)) {
    map.addLayer({ id: L_BLOK_LUAR, type: 'line', source: SRC_BLOK, layout: { 'line-join': 'round' }, paint: { 'line-color': luar, 'line-width': 6 } }, simbolPertama)
  }
  if (!map.getLayer(L_BLOK)) {
    map.addLayer({ id: L_BLOK, type: 'line', source: SRC_BLOK, layout: { 'line-join': 'round' }, paint: { 'line-color': aksen(gelap), 'line-width': 2.8 } }, simbolPertama)
  }
  terapkanAir(map, s)
  // bentuk ukur rumah: paling atas, di atas label, supaya sudutnya selalu terlihat saat digambar
  if (!map.getSource(SRC_UKUR)) map.addSource(SRC_UKUR, { type: 'geojson', data: KOSONG })
  if (!map.getLayer(L_UKUR_ISI)) {
    map.addLayer({ id: L_UKUR_ISI, type: 'fill', source: SRC_UKUR, filter: ['==', ['get', 'jenis'], 'isi'], paint: { 'fill-color': aksen(gelap), 'fill-opacity': 0.28 } })
  }
  if (!map.getLayer(L_UKUR_GARIS)) {
    map.addLayer({
      id: L_UKUR_GARIS,
      type: 'line',
      source: SRC_UKUR,
      filter: ['==', ['get', 'jenis'], 'tepi'],
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': aksen(gelap), 'line-width': 3 },
    })
  }
  if (!map.getLayer(L_UKUR_TITIK)) {
    map.addLayer({
      id: L_UKUR_TITIK,
      type: 'circle',
      source: SRC_UKUR,
      filter: ['==', ['get', 'jenis'], 'sudut'],
      paint: { 'circle-radius': 6, 'circle-color': '#ffffff', 'circle-stroke-color': aksen(gelap), 'circle-stroke-width': 3 },
    })
  }
}

/** Medan dan langit untuk tampilan 3D. Di 2D medan dimatikan: peta datar lebih tajam dan ringan. */
function terapkanMedan(map: PetaGL, tigaD: boolean, gelap: boolean): void {
  if (tigaD) {
    if (simAktif && map.getSource(SRC_SIM_DEM)) {
      // simulasi turun tanah: terrain = DEM simulasi (lihat pasangSimulasi)
      if (map.getTerrain()?.source !== SRC_SIM_DEM) map.setTerrain({ source: SRC_SIM_DEM, exaggeration: 1 })
    } else {
      if (!map.getSource(SRC_DEM_3D)) map.addSource(SRC_DEM_3D, { type: 'raster-dem', tiles: [DEM_URL], tileSize: 256, maxzoom: 14, encoding: 'terrarium' })
      map.setTerrain({ source: SRC_DEM_3D, exaggeration: EKSAGERASI_3D })
    }
    map.setSky(
      gelap
        ? { 'sky-color': '#08101d', 'horizon-color': '#1d2f52', 'fog-color': '#0b1220', 'sky-horizon-blend': 0.6, 'horizon-fog-blend': 0.6, 'fog-ground-blend': 0.4 }
        : { 'sky-color': '#cddcf0', 'horizon-color': '#eef3fa', 'fog-color': '#e9edf3', 'sky-horizon-blend': 0.6, 'horizon-fog-blend': 0.7, 'fog-ground-blend': 0.35 },
    )
  } else if (map.getTerrain()) {
    map.setTerrain(null)
  }
}

/** Ruang terbuka hijau dan perairan peta dasar diberi warna alam (WARNA_ALAM): air bawaan diwarnai biru,
 *  RTH digambar ulang hijau di bawah citra satelit (jadi ikut tersembunyi saat citra tampil). */
function warnaiAlam(map: PetaGL, tema: Tema): void {
  for (const l of map.getStyle().layers ?? []) {
    if (!('source-layer' in l) || l.source !== SRC_DASAR) continue
    if (l['source-layer'] === 'water' && l.type === 'fill') map.setPaintProperty(l.id, 'fill-color', WARNA_ALAM.air[tema])
    if (l['source-layer'] === 'waterway' && l.type === 'line') map.setPaintProperty(l.id, 'line-color', WARNA_ALAM.air[tema])
  }
  if (!map.getSource(SRC_DASAR)) return
  const dibawah = map.getLayer(L_SATELIT) ? L_SATELIT : undefined
  const lapis: [string, string, string[], string, number][] = [
    [L_RTH_LAHAN, 'landuse', [...WARNA_ALAM.kelasGunaLahan], WARNA_ALAM.rth[tema], 0.9],
    [L_RTH_TAMAN, 'park', [], WARNA_ALAM.rth[tema], 0.9],
    [L_RTH_RUMPUT, 'landcover', [...WARNA_ALAM.kelasRumput], WARNA_ALAM.rth[tema], 0.8],
    [L_RTH_HUTAN, 'landcover', [...WARNA_ALAM.kelasHutan], WARNA_ALAM.hutan[tema], 0.9],
  ]
  for (const [id, sumber, kelas, warna, opasitas] of lapis) {
    if (map.getLayer(id)) {
      map.setPaintProperty(id, 'fill-color', warna)
      continue
    }
    const filter: FilterSpecification | undefined = kelas.length ? ['in', ['get', 'class'], ['literal', kelas]] : undefined
    map.addLayer({ id, type: 'fill', source: SRC_DASAR, 'source-layer': sumber, ...(filter ? { filter } : {}), paint: { 'fill-color': warna, 'fill-opacity': opasitas } }, dibawah)
  }
}

/** Selaraskan lapis piksel dengan state: gambar ulang, pasang, atau cabut bila dataset tanpa grid. */
function terapkanGrid(map: PetaGL, s: Ringkas): void {
  const src = map.getSource(SRC_GRID) as ImageSource | undefined
  if (s.grid) {
    if (src) src.updateImage({ url: gambarGrid(s.grid, s.modePeta, s.tema, s.thresholds), coordinates: sudutGrid(s.grid) })
    else pasang(map, s)
  } else {
    if (map.getLayer(L_GRID)) map.removeLayer(L_GRID)
    if (src) map.removeSource(SRC_GRID)
  }
  map.setPaintProperty(L_ISI, 'fill-opacity', opasitasIsi(!!s.grid, s.tema === 'dark'))
  if (map.getLayer(L_ARSIR)) map.setLayoutProperty(L_ARSIR, 'visibility', s.grid ? 'none' : 'visible')
}

export default function MapView({ aktif }: { aktif: boolean }) {
  const wadah = useRef<HTMLDivElement>(null)
  const peta = useRef<PetaGL | null>(null)
  const penanda = useRef<Marker | null>(null)
  const labelKel = useRef<Marker | null>(null)
  // teks kisaran turun di label titik: diganti tahun berjalan selama simulasi
  const labelTurun = useRef<{ el: HTMLSpanElement; akhir: string; laju: number; sigma: number } | null>(null)
  const temaTerpasang = useRef<Tema>(useApp.getState().tema)
  const modeCadangan = useRef(false)
  // wilayah yang terakhir dipaskan ke layar: peta dipaskan ulang saat pindah wilayah
  const wilayahPas = useRef<string | null>(null)
  const terbangTerakhir = useRef('')
  const [gayaKe, setGayaKe] = useState(0)
  const [cadangan, setCadangan] = useState(false)

  const tema = useApp((s) => s.tema)
  const kawasan = useApp((s) => s.kawasan)
  const grid = useApp((s) => s.grid)
  const versiData = useApp((s) => s.versiData)
  const modePeta = useApp((s) => s.modePeta)
  const thresholds = useApp((s) => s.thresholds)
  const tigaD = useApp((s) => s.tigaD)
  const satelit = useApp((s) => s.satelit)
  const tenor = useApp((s) => s.tenor)
  const selection = useApp((s) => s.selection)
  const konteks = useApp((s) => s.konteks)
  const lapisKonteks = useApp((s) => s.lapisKonteks)
  const wilayah = useApp((s) => s.wilayah)
  const lapisAir = useApp((s) => s.lapisAir)
  const garisAir = useApp((s) => s.garisAir)
  const ukur = useApp((s) => s.ukur)
  const bentukRumah = useApp((s) => s.bentukRumah)
  const fokusPeta = useApp((s) => s.fokusPeta)
  const mengukur = !!ukur

  // ---------- inisialisasi (sekali) ----------
  useEffect(() => {
    if (!wadah.current) return
    const awal = useApp.getState()
    let gayaDimuat = false
    const map = new PetaGL({
      container: wadah.current,
      style: MAP.styles[awal.tema],
      center: MAP.center,
      zoom: MAP.zoom,
      pitch: awal.tigaD ? MAP.pitch : 0,
      bearing: MAP.bearing,
      minZoom: MAP.minZoom,
      maxZoom: MAP.maxZoom,
      maxPitch: 70,
      maxBounds: MAP.maxBounds,
      attributionControl: { compact: true },
      pixelRatio: rasioPikselPeta(),
      // supaya kanvas bisa disalin ke PDF
      canvasContextAttributes: { preserveDrawingBuffer: true },
    })
    peta.current = map
    // Di ponsel atribusi ringkas dimulai tertutup (tombol i) supaya tidak menutupi peta; isinya tetap
    // bisa dibuka kapan saja. MapLibre membukanya di awal dan baru menutup setelah peta digeser.
    map.once('load', () => {
      if (!layarKecil()) return
      const atribusi = wadah.current?.querySelector('.maplibregl-ctrl-attrib')
      atribusi?.classList.remove('maplibregl-compact-show')
      atribusi?.removeAttribute('open')
    })
    // kait debug, hanya saat pengembangan
    if (import.meta.env.DEV) (window as unknown as { __peta?: PetaGL }).__peta = map

    // hiasan 3D: satu lapis untuk peta ini (dipasang di pasang(), juga setelah gaya peta diganti)
    lapisDekor = new LapisDekor({
      tinggiMentah: (lng, lat) => tinggiMentah(map, lng, lat),
      gelap: () => useApp.getState().tema === 'dark',
      bergerak: () => !kurangGerak(),
      selangMs: () => (perangkatHemat() ? DEKOR_3D.mobil.selangHematMs : DEKOR_3D.mobil.selangMs),
    })
    dekorPusat = null
    map.on('moveend', () => {
      aturDekor(map)
      // ubin bangunan baru bisa termuat setelah peta bergeser
      if (rawanAktif) isiRawan(map)
    })
    // DEM nyata termuat bertahap: tinggi pohon dan lampu dibaca ulang
    map.on('sourcedata', (e) => {
      if (e.sourceId !== SRC_DEM_3D || !e.tile) return
      window.clearTimeout(pewaktuSampel)
      pewaktuSampel = window.setTimeout(() => lapisDekor?.sampelUlang(), 400)
    })

    const pakaiCadangan = () => {
      if (gayaDimuat || modeCadangan.current) return
      modeCadangan.current = true
      setCadangan(true)
      map.setStyle(gayaCadangan(useApp.getState().tema))
    }
    let batasWaktu = window.setTimeout(pakaiCadangan, 12000)
    map.on('error', () => {
      if (!gayaDimuat) pakaiCadangan()
    })

    // Peta dasar sempat tidak termuat (sinyal putus, Wi-Fi ramai): dicoba lagi tiap 20 detik dan saat sinyal
    // kembali, tanpa muat ulang halaman. Gaya asli baru dipasang setelah filenya terbukti bisa diunduh;
    // bila tetap gagal, peta kembali ke gaya cadangan lewat jalur yang sama seperti saat pertama dibuka.
    let mencobaPulih = false
    const cobaPulih = async () => {
      if (!modeCadangan.current || mencobaPulih || !navigator.onLine) return
      mencobaPulih = true
      try {
        const url = MAP.styles[useApp.getState().tema]
        const res = await fetch(url)
        if (!res.ok || !modeCadangan.current || peta.current !== map) return
        modeCadangan.current = false
        gayaDimuat = false
        setCadangan(false)
        window.clearTimeout(batasWaktu)
        batasWaktu = window.setTimeout(pakaiCadangan, 12000)
        map.setStyle(url)
      } catch {
        // masih belum tersambung: dicoba lagi di putaran berikutnya
      } finally {
        mencobaPulih = false
      }
    }
    const pewaktuPulih = window.setInterval(() => void cobaPulih(), 20_000)
    window.addEventListener('online', cobaPulih)

    map.on('style.load', () => {
      gayaDimuat = true
      window.clearTimeout(batasWaktu)
      pasang(map, useApp.getState())
      setGayaKe((n) => n + 1)
    })

    // tooltip saat kursor di atas wilayah: nilai piksel (ada grid) atau rata-rata kelurahan
    const popup = new Popup({ closeButton: false, closeOnClick: false, offset: 14, maxWidth: '240px' })
    let idSorot: string | null = null
    let kunciSorot = ''
    const lepas = () => {
      if (idSorot !== null && map.getSource(SRC)) map.setFeatureState({ source: SRC, id: idSorot }, { hover: false })
      idSorot = null
      kunciSorot = ''
      popup.remove()
      map.getCanvas().style.cursor = ''
    }
    map.on('mousemove', L_ISI, (e: MapLayerMouseEvent) => {
      const f = e.features?.[0]
      if (!f) return
      const p = f.properties as { id: string; nama: string; kecamatan: string; laju: number; memadai: boolean }
      const st = useApp.getState()
      // saat mengukur rumah, tooltip menutupi atap yang sedang digambar
      if (st.ukur) {
        if (idSorot !== null || kunciSorot) lepas()
        map.getCanvas().style.cursor = 'crosshair'
        return
      }
      const piksel = st.grid ? nilaiDi(st.grid, [e.lngLat.lng, e.lngLat.lat]) : null
      if (idSorot !== p.id) {
        if (idSorot !== null) map.setFeatureState({ source: SRC, id: idSorot }, { hover: false })
        idSorot = p.id
        map.setFeatureState({ source: SRC, id: idSorot }, { hover: true })
      }
      const lapis = st.lapisKonteks
      const kelas = lapis ? konteksDi(st.konteks[lapis], [e.lngLat.lng, e.lngLat.lat]) : null
      const kunci = `${p.id}|${piksel ? (piksel.status === 'luar' ? 'luar' : piksel.indeks) : ''}|${lapis ?? ''}|${kelas?.nama ?? ''}`
      if (kunci !== kunciSorot) {
        kunciSorot = kunci
        let nilai: string
        if (piksel) {
          nilai =
            piksel.status === 'ada'
              ? `${fmt(Math.max(0, piksel.laju), 1)} cm/tahun di piksel ini, kategori ${LABEL_KATEGORI[klasifikasi(piksel.laju, true, st.thresholds)].toLowerCase()}`
              : 'Tidak ada data satelit di piksel ini'
        } else {
          const kat = klasifikasi(p.memadai ? p.laju : null, p.memadai, st.thresholds)
          nilai = p.memadai ? `${fmt(p.laju, 1)} cm/tahun, kategori ${LABEL_KATEGORI[kat].toLowerCase()}` : 'Data tidak memadai'
        }
        // nama berasal dari data: selalu lewat textContent
        const el = document.createElement('div')
        const a = document.createElement('div')
        a.style.fontWeight = '700'
        a.textContent = `Kelurahan ${p.nama}`
        const b = document.createElement('div')
        b.style.opacity = '0.7'
        b.textContent = `Kecamatan ${p.kecamatan}`
        const c = document.createElement('div')
        c.style.marginTop = '4px'
        c.textContent = nilai
        el.append(a, b, c)
        if (lapis && kelas) {
          const d = document.createElement('div')
          d.style.cssText = 'margin-top:4px;display:flex;align-items:center;gap:6px'
          const kotak = document.createElement('span')
          kotak.style.cssText = `width:10px;height:10px;border-radius:3px;flex-shrink:0;background:${kelas.warna}`
          const t = document.createElement('span')
          t.textContent = `${LABEL_LAPIS[lapis]}: ${kelas.nama}`
          d.append(kotak, t)
          el.append(d)
        }
        popup.setDOMContent(el)
      }
      popup.setLngLat(e.lngLat).addTo(map)
      map.getCanvas().style.cursor = 'pointer'
    })
    map.on('mouseleave', L_ISI, lepas)

    map.on('click', (e) => {
      const st = useApp.getState()
      const p: Position = [e.lngLat.lng, e.lngLat.lat]
      // mode ukur: ketukan pertama mencoba bentuk bangunan peta dasar, sisanya menambah sudut
      if (st.ukur) {
        const u = st.ukur
        if (!u.manual && (!u.titik.length || u.dariBangunan)) {
          const b = bangunanDi(map, e.point, p)
          if (b) {
            st.setTitikUkur(b, true)
            return
          }
          if (u.dariBangunan) {
            st.setTitikUkur([p])
            return
          }
        }
        st.setTitikUkur([...u.titik, p])
        return
      }
      // klik di wilayah lain: pindah wilayah dulu, lalu pilih titiknya
      const w = wilayahDiTitik(p)
      if (w && w.id !== st.wilayah) void st.pilihWilayah(w.id).then(() => useApp.getState().pilihTitik(p, 'peta'))
      else st.pilihTitik(p, 'peta')
    })

    // jembatan untuk kontrol dan PDF
    jembatanPeta.zoom = (d) => map.easeTo({ zoom: map.getZoom() + d, duration: 300 })
    jembatanPeta.aturUlang = () => {
      const s = useApp.getState()
      const kotak = mergeBBox(s.kawasan.map((k) => k.bbox))
      if (kotak) pasKotak(map, kotak, s.tigaD ? MAP.pitch : 0, 900)
    }
    jembatanPeta.ambilGambar = () => {
      try {
        const src = map.getCanvas()
        const dpr = src.width / Math.max(1, src.clientWidth)
        const sel = useApp.getState().selection
        // potong 720x500 px di sekitar titik terpilih (atau tengah kanvas)
        const pusat = sel ? map.project(sel.lngLat) : { x: src.clientWidth / 2, y: src.clientHeight / 2 }
        const lebar = Math.min(720, src.clientWidth)
        const tinggi = Math.min(500, src.clientHeight)
        const x = Math.max(0, Math.min(src.clientWidth - lebar, pusat.x - lebar / 2))
        const y = Math.max(0, Math.min(src.clientHeight - tinggi, pusat.y - tinggi / 2))
        const c = document.createElement('canvas')
        c.width = lebar * 1.5
        c.height = tinggi * 1.5
        c.getContext('2d')!.drawImage(src, x * dpr, y * dpr, lebar * dpr, tinggi * dpr, 0, 0, c.width, c.height)
        // JPEG supaya PDF tetap ringan (PNG peta bisa lebih dari 1 MB)
        return c.toDataURL('image/jpeg', 0.86)
      } catch {
        return null
      }
    }

    return () => {
      window.clearTimeout(batasWaktu)
      window.clearInterval(pewaktuPulih)
      window.removeEventListener('online', cobaPulih)
      jembatanPeta.zoom = null
      jembatanPeta.aturUlang = null
      jembatanPeta.ambilGambar = null
      penanda.current?.remove()
      penanda.current = null
      labelKel.current?.remove()
      labelKel.current = null
      popup.remove()
      batalDekor?.()
      batalDekor = null
      window.clearTimeout(pewaktuSampel)
      map.remove()
      lapisDekor = null
      peta.current = null
    }
  }, [])

  // ---------- ganti tema -> ganti gaya peta dasar ----------
  useEffect(() => {
    const map = peta.current
    if (!map || temaTerpasang.current === tema) return
    temaTerpasang.current = tema
    map.setStyle(modeCadangan.current ? gayaCadangan(tema) : MAP.styles[tema])
  }, [tema])

  // ---------- data kelurahan ----------
  useEffect(() => {
    const map = peta.current
    const src = map?.getSource(SRC) as GeoJSONSource | undefined
    if (!map || !src) return
    src.setData(geojsonPeta(kawasan))
    const w = useApp.getState().wilayah
    // data kosong (gagal muat) tetap memindah kamera ke kotak wilayah, supaya peta tidak tertinggal di wilayah lama
    const gagal = !kawasan.length && useApp.getState().status === 'gagal'
    if (wilayahPas.current !== w && (kawasan.length || gagal)) {
      const pertama = wilayahPas.current === null
      wilayahPas.current = w
      const kotak = kawasan.length ? mergeBBox(kawasan.map((k) => k.bbox)) : (wilayahById(w)?.bbox ?? null)
      if (kotak && !useApp.getState().selection) {
        pasKotak(map, kotak, tigaD ? MAP.pitch : 0, pertama ? 0 : 1600)
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [versiData, gayaKe])

  // ---------- pindah wilayah: kamera langsung ke wilayah baru, tanpa menunggu datanya ----------
  // Kotak wilayah di wilayah.ts sama dengan batas datanya, jadi efek data di atas tidak memaskan
  // ulang. Pemasangan pertama (wilayahPas masih null) tetap diurus efek data.
  useEffect(() => {
    const map = peta.current
    if (!map || wilayahPas.current === null || wilayahPas.current === wilayah) return
    const kotak = wilayahById(wilayah)?.bbox
    if (!kotak) return
    wilayahPas.current = wilayah
    // titik terpilih yang tetap berlaku di wilayah baru: kamera tetap di titik itu
    if (useApp.getState().selection) return
    pasKotak(map, kotak, tigaD ? MAP.pitch : 0, 0)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wilayah])

  // ---------- warna (mode, ambang, tema) dan lapis piksel ----------
  useEffect(() => {
    const map = peta.current
    if (!map || !map.getLayer(L_ISI)) return
    map.setPaintProperty(L_ISI, 'fill-color', warnaIsi(modePeta, tema, thresholds))
    if (map.getLayer(L_RAWAN)) map.setPaintProperty(L_RAWAN, 'fill-extrusion-color', warnaIsi(modePeta, tema, thresholds))
    terapkanGrid(map, useApp.getState())
  }, [grid, modePeta, thresholds, tema, gayaKe])

  // ---------- 2D / 3D ----------
  useEffect(() => {
    const map = peta.current
    if (!map || !map.getLayer(L_ISI)) return
    aturBangunanDasar(map, tigaD)
    terapkanMedan(map, tigaD, useApp.getState().tema === 'dark')
    // memilih lokasi menyalakan 3D bersamaan dengan terbang ke titik: kamera terbang itu yang berlaku
    map.easeTo({ pitch: tigaD ? MAP.pitch : 0, duration: 600 })
  }, [tigaD, gayaKe])

  // ---------- hiasan 3D: pohon, lampu jalan, mobil (tampilan 3D, bukan saat mengukur) ----------
  useEffect(() => {
    const map = peta.current
    if (map) aturDekor(map)
  }, [tigaD, mengukur, gayaKe])

  // ---------- citra satelit (dinyalakan pengguna, atau selama mengukur rumah) ----------
  useEffect(() => {
    const map = peta.current
    if (!map || !map.getLayer(L_ISI)) return
    terapkanSatelit(map, useApp.getState())
  }, [satelit, mengukur, lapisKonteks, lapisAir, gayaKe])

  // ---------- lapis konteks dan jaringan air ----------
  useEffect(() => {
    const map = peta.current
    if (!map) return
    const s = useApp.getState()
    terapkanKonteks(map, s)
    terapkanAir(map, s)
  }, [konteks, lapisKonteks, lapisAir, garisAir, grid, thresholds, tema, gayaKe])

  // ---------- "Lihat di peta" dari laporan: dekatkan ke titik supaya lapis di sekitarnya terbaca ----------
  useEffect(() => {
    const map = peta.current
    const pusat = useApp.getState().selection?.lngLat
    if (!map || !fokusPeta || !pusat) return
    map.flyTo({ center: pusat, zoom: 15.6, padding: bantalan(), duration: 1100 })
  }, [fokusPeta])

  // ---------- ukur luas rumah: bentuk yang digambar atau hasil terakhir ----------
  useEffect(() => {
    const map = peta.current
    const src = map?.getSource(SRC_UKUR) as GeoJSONSource | undefined
    if (!src) return
    src.setData((ukur ? geojsonUkur(ukur.titik, true) : bentukRumah ? geojsonUkur(bentukRumah, false) : KOSONG) as never)
  }, [ukur, bentukRumah, gayaKe])

  // ---------- masuk dan keluar mode ukur: perbesar ke atap, piksel ditipiskan ----------
  useEffect(() => {
    const map = peta.current
    if (!map || !map.getLayer(L_ISI)) return
    const s = useApp.getState()
    terapkanKonteks(map, s)
    terapkanAir(map, s)
    if (mengukur) {
      map.setMaxZoom(UKUR_ZOOM_MAKS)
      // ketuk dua kali dipakai untuk sudut yang berdekatan, bukan untuk memperbesar
      map.doubleClickZoom.disable()
      map.getCanvas().style.cursor = 'crosshair'
      const pusat = s.selection?.lngLat
      if (pusat) map.flyTo({ center: pusat, zoom: Math.max(map.getZoom(), UKUR_ZOOM), pitch: 0, padding: bantalan(), duration: 1200 })
    } else {
      map.setMaxZoom(MAP.maxZoom)
      map.doubleClickZoom.enable()
      map.getCanvas().style.cursor = ''
      if (s.tigaD) map.easeTo({ pitch: MAP.pitch, duration: 600 })
    }
  }, [mengukur, gayaKe])

  // ---------- lokasi terpilih: sorotan kelurahan, blok piksel, penanda, kamera ----------
  useEffect(() => {
    const map = peta.current
    if (!map || !map.getLayer(L_PILIH)) return
    // kelurahan yang memuat titik selalu disorot; dengan grid, blok piksel ikut disorot di dalamnya
    const kel = kawasanById(selection?.kawasanId)
    const filter = ['==', ['get', 'id'], kel?.id ?? '__tidak_ada__'] as ['==', ['get', string], string]
    for (const l of [L_PILIH_HALO, L_PILIH_LUAR, L_PILIH]) if (map.getLayer(l)) map.setFilter(l, filter)
    ;(map.getSource(SRC_REDUP) as GeoJSONSource | undefined)?.setData(kel ? topengLuar(kel) : KOSONG)
    const kotak = grid && kel && selection ? batasBlok(grid, selection.lngLat) : null
    ;(map.getSource(SRC_BLOK) as GeoJSONSource | undefined)?.setData(kotak ? poligonKotak(kotak) : KOSONG)

    labelKel.current?.remove()
    labelKel.current = null
    labelTurun.current = null
    if (kel) {
      // nama dari data: lewat textContent. Animasi ada di elemen dalam, karena MapLibre
      // memosisikan elemen luar lewat transform.
      const el = document.createElement('div')
      const isi = document.createElement('div')
      isi.className = 'pa-label-kel'
      const kecil = document.createElement('small')
      kecil.textContent = 'Kel.'
      const nama = document.createElement('b')
      nama.textContent = kel.nama
      const baris = document.createElement('span')
      baris.className = 'pa-label-baris'
      baris.append(kecil, nama)
      const teks = document.createElement('span')
      teks.className = 'pa-label-teks'
      teks.append(baris)
      // kisaran turun di titik ini selama tenor terpilih (angka yang sama dengan laporan)
      const baca = bacaLokasi(selection!.lngLat, useApp.getState().kawasan, grid)
      if (baca) {
        const turun = document.createElement('span')
        turun.className = 'pa-label-turun'
        const d = baca.data
        turun.textContent =
          d.memadai && d.laju != null
            ? `Turun ${teksProyeksi(hitungProyeksi(d.laju, d.sigma ?? 0, tenor))} dalam ${tenor} th${baca.mode === 'kawasan' ? ' (rata-rata kel.)' : ''}`
            : 'Data tidak memadai di titik ini'
        teks.append(turun)
        // simulasi menulis tahun berjalan di sini, lalu mengembalikan teks akhir
        if (d.memadai && d.laju != null) labelTurun.current = { el: turun, akhir: turun.textContent, laju: d.laju, sigma: d.sigma ?? 0 }
      }
      isi.append(teks)
      el.append(isi)
      // di atas titik terpilih (bukan di tepi batas): selalu terlihat, juga saat peta miring 3D
      labelKel.current = new Marker({ element: el, anchor: 'bottom', offset: [0, -30] }).setLngLat(selection!.lngLat).addTo(map)
    }

    if (!selection) {
      penanda.current?.remove()
      penanda.current = null
      terbangTerakhir.current = ''
      return
    }
    if (!penanda.current) {
      const el = document.createElement('div')
      el.className = 'pa-marker'
      penanda.current = new Marker({ element: el }).setLngLat(selection.lngLat).addTo(map)
    } else {
      penanda.current.setLngLat(selection.lngLat)
    }
    const kunci = selection.lngLat.join(',')
    if (terbangTerakhir.current !== kunci) {
      terbangTerakhir.current = kunci
      const pusat: Position = selection.lngLat
      // 3D (bawaan saat memilih lokasi): langsung miring dan diputar dari utara, cukup dekat untuk
      // bangunan di sekitar titik. Arah putar pengguna sendiri dipertahankan.
      const b = map.getBearing()
      const belumDiputar = Math.abs(b) < 1 || Math.abs(b - MAP.bearing) < 1
      const zoom = tigaD && grid ? Math.max(map.getZoom(), KAMERA_PILIH.zoom) : Math.max(map.getZoom(), grid ? 14.6 : 13.7)
      map.flyTo({
        center: pusat,
        zoom,
        pitch: tigaD ? KAMERA_PILIH.pitch : 0,
        bearing: tigaD && belumDiputar ? KAMERA_PILIH.bearing : b,
        padding: bantalan(true),
        duration: kurangGerak() ? 0 : 1700,
      })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selection, grid, tenor, gayaKe])

  // ---------- simulasi turun tanah di sekitar titik: permukaan mulus turun tahun demi tahun ----------
  const ulangSimulasi = useApp((s) => s.ulangSimulasi)
  const bangunanRawan = useApp((s) => s.bangunanRawan)
  const simKini = useRef<{ kunci: string; ulang: number; batal: (() => void) | null }>({ kunci: '', ulang: 0, batal: null })
  useEffect(() => {
    const map = peta.current
    const st = simKini.current
    st.batal?.()
    st.batal = null
    if (!map || !map.getSource(SRC_SIM_DEM)) return
    const sel = selection
    if (!sel || !grid || !tigaD || mengukur || bangunanRawan) {
      lepasSimulasi(map, tigaD)
      st.kunci = ''
      // label kembali ke angka akhir bila simulasi dihentikan di tengah jalan
      if (labelTurun.current) labelTurun.current.el.textContent = labelTurun.current.akhir
      return
    }
    const kunci = sel.lngLat.join(',')
    // animasi untuk titik baru, 3D baru dinyalakan, atau tombol putar ulang; ganti tenor langsung keadaan akhir
    const animasi = (st.kunci !== kunci || st.ulang !== ulangSimulasi) && !kurangGerak()
    st.kunci = kunci
    st.ulang = ulangSimulasi
    pasangSimulasi(map, susunMedan(grid, sel.lngLat, tenor))
    if (!animasi) {
      aturTurun(map, 1)
      return
    }
    // datar selama kamera terbang, lalu turun setelah peta diam
    aturTurun(map, 0)
    st.batal = setelahDiam(map, () => {
      let tahunTerakhir = -1
      st.batal = jalankanSimulasi(map, (f) => {
        // penanda dan label ikut permukaan tanah
        penanda.current?.setLngLat(sel.lngLat)
        labelKel.current?.setLngLat(sel.lngLat)
        const lbl = labelTurun.current
        if (!lbl) return
        if (f >= 1) {
          lbl.el.textContent = lbl.akhir
          return
        }
        const y = Math.floor(f * tenor)
        if (y === tahunTerakhir) return
        tahunTerakhir = y
        lbl.el.textContent = `Tahun ke-${y}: turun ${y === 0 ? '0 cm' : teksProyeksi(hitungProyeksi(lbl.laju, lbl.sigma, y as Tenor))}`
      })
    })
  }, [selection, grid, tigaD, mengukur, tenor, gayaKe, ulangSimulasi, bangunanRawan])

  // ---------- bangunan rawan: bangunan di sekitar titik setinggi perkiraan turun selama tenor ----------
  const rawanKini = useRef<{ kunci: string; batal: (() => void) | null }>({ kunci: '', batal: null })
  useEffect(() => {
    const map = peta.current
    const st = rawanKini.current
    st.batal?.()
    st.batal = null
    if (!map || !map.getSource(SRC_RAWAN)) return
    const sel = selection
    const aktif = !!sel && !!grid && tigaD && !mengukur && bangunanRawan
    aturTampilRawan(map, aktif)
    if (!aktif || !sel) {
      st.kunci = ''
      return
    }
    ;(map.getSource(SRC_RAWAN_CINCIN) as GeoJSONSource | undefined)?.setData({
      type: 'Feature',
      properties: {},
      geometry: { type: 'LineString', coordinates: lingkaranSim(sel.lngLat, BANGUNAN_RAWAN.radiusM) },
    })
    // tumbuh dari tanah untuk titik baru atau saat mode dinyalakan; ganti tenor langsung tinggi akhir
    const kunci = sel.lngLat.join(',')
    const tumbuh = st.kunci !== kunci && !kurangGerak()
    st.kunci = kunci
    map.setPaintProperty(L_RAWAN, 'fill-extrusion-height', tinggiRawan(tumbuh ? 0 : 1))
    if (!tumbuh) isiRawan(map)
    // ubin bangunan di sekitar titik baru lengkap setelah kamera berhenti
    st.batal = setelahDiam(map, () => {
      isiRawan(map)
      st.batal = tumbuh ? tumbuhkanRawan(map) : null
    })
  }, [selection, grid, tigaD, mengukur, tenor, gayaKe, bangunanRawan])

  return (
    <div className="absolute inset-0" inert={!aktif}>
      {/* h-full, bukan absolute: CSS MapLibre memaksa position: relative pada kontainer */}
      <div ref={wadah} className="h-full w-full" aria-label={`Peta penurunan tanah ${wilayahById(wilayah)?.nama ?? ''}`} />
      {mengukur && aktif && <PanelUkur />}
      {cadangan && aktif && (
        <div className="pointer-events-none absolute inset-x-0 top-[calc(150px+var(--geser-atas))] z-10 flex justify-center px-4 lg:top-[92px]">
          <Notice className="pointer-events-auto max-w-[420px] shadow-pop">
            Peta dasar tidak termuat. Periksa koneksi internet. Data kawasan tetap tampil.
          </Notice>
        </div>
      )}
    </div>
  )
}
