// Laporan Ambles: satu halaman per lokasi.
// Status -> Riwayat -> Proyeksi Tenor -> Rencana Adaptasi -> Konteks -> Langkah berikutnya -> Sumber dan batasan.
// Bila dataset punya grid, angkanya dari blok piksel di sekitar titik; bila tidak, rata-rata kelurahan.
// Logika dan bagian isi di sini dipakai bersama panel desktop dan lembar ponsel (LaporanMobile).
import { useState, type ReactNode } from 'react'
import { ArrowSquareOut, Check, CircleNotch, DownloadSimple, LinkSimple, MapPin, Scales, X } from '@phosphor-icons/react'
import { ringkasanAdaptasi } from '../lib/adaptasi'
import { batasan, MAKS_BANDING, PRINSIP, RADIUS_PETA_AIR_M, TENORS } from '../lib/config'
import { fmt, fmtKoordinat, fmtPeriode } from '../lib/format'
import { deretGagalDi, deretMemuatDi, lebarBlokM } from '../lib/grid'
import { ruasDekat } from '../lib/jaringan'
import { adalahTingkatBahaya, JENIS_LAPIS, KODE_ALUVIUM, konteksDi, LABEL_LAPIS, lapisBahaya, lapisTataRuang, statFitur, type FiturKonteks, type JenisLapis, type LapisKonteks } from '../lib/konteks'
import { kunciTitik, LABEL_TITIK } from '../lib/lokasi'
import { polygonsOf } from '../lib/geo'
import { LANGKAH_PERSIL, penampang, RADIUS_PETA_MINI_M, SKALA_BAHAYA, SKALA_DAYA, SKALA_HUNIAN } from '../lib/penampang'
import { BHUMI, penjelasanBahaya, penjelasanGeologi, penjelasanPolaRuang, penjelasanSubzona, PERSIL_CATATAN, PERSIL_RINGKAS } from '../lib/penjelasan'
import { kalimatStatus, klasifikasi, langkahBerikutnya, teksLaju } from '../lib/risk'
import { navigasi } from '../lib/router'
import { jembatanPeta, useApp, useBacaan } from '../lib/store'
import type { Kategori, Position } from '../lib/types'
import { Button, IconButton, JudulBagian, KategoriBadge, Notice, Segmented } from '../ui/primitives'
import { SlotRiwayat } from './HistoryChart'
import { IsiRencanaAdaptasi, RingkasAdaptasi } from './RencanaAdaptasi'
import TenorVisual from './TenorVisual'
import { LangkahBernomor, PenampangTanah, StripSkala } from './VisualKonteks'

/** Semua yang dibutuhkan tampilan laporan untuk lokasi terpilih. null bila belum ada pilihan. */
export function useLaporan() {
  const selection = useApp((s) => s.selection)
  const bacaan = useBacaan(selection?.lngLat)
  const grid = useApp((s) => s.grid)
  const thresholds = useApp((s) => s.thresholds)
  const tenor = useApp((s) => s.tenor)
  const setTenor = useApp((s) => s.setTenor)
  const meta = useApp((s) => s.meta)
  const banding = useApp((s) => s.banding)
  const toggleBanding = useApp((s) => s.toggleBanding)
  const tutup = useApp((s) => s.tutupLaporan)
  const konteks = useApp((s) => s.konteks)
  const [sibuk, setSibuk] = useState(false)
  const [pesan, setPesan] = useState<string | null>(null)

  if (!selection) return null
  const k = bacaan?.data ?? null
  const kel = bacaan?.kelurahan ?? null
  const titik = bacaan?.mode === 'titik'
  const kategori = k ? klasifikasi(k.laju, k.memadai, thresholds) : null
  const adaData = !!k && k.memadai && k.laju != null
  const kunci = kunciTitik(selection.lngLat)
  const diBanding = banding.some((t) => kunciTitik(t.lngLat) === kunci)
  const lebarBlok = lebarBlokM(grid)
  // deret waktu grid dimuat belakangan: tampilkan kerangka, bukan "tidak tersedia"
  const memuatDeret = titik && adaData && !!grid && deretMemuatDi(grid, selection.lngLat)
  // ubin gagal diunduh (mis. luring): ajak cek koneksi, karena datanya ada di server
  const gagalDeret = titik && adaData && !!grid && deretGagalDi(grid, selection.lngLat)
  const periode = meta && meta.periode[0] && meta.periode[1] ? `${fmtPeriode(meta.periode[0])} sampai ${fmtPeriode(meta.periode[1])}` : null
  const judul = titik ? selection.label : k ? `Kelurahan ${k.nama}` : selection.label
  const subjudul = !kel ? 'Di luar wilayah uji' : titik ? `Kelurahan ${kel.nama}, Kecamatan ${kel.kecamatan}` : `Kecamatan ${kel.kecamatan}, ${meta?.wilayah ?? ''}`
  const rataKelurahan = kel ? (kel.memadai && kel.laju != null ? `${teksLaju(kel.laju, kel.sigma)} cm/tahun` : 'data tidak memadai') : ''

  const kabari = (teks: string) => {
    setPesan(teks)
    window.setTimeout(() => setPesan(null), 2600)
  }
  const unduh = async () => {
    if (!k || !kategori || !meta) return
    setSibuk(true)
    try {
      const { unduhLaporanPdf } = await import('../lib/pdf')
      const lajuTerukur = k.memadai && k.laju != null ? k.laju : null
      const konteksPdf = JENIS_LAPIS.flatMap((j) => {
        const lapis = konteks[j]
        const f = konteksDi(lapis, selection.lngLat)
        if (!lapis || !f) return []
        const sumber = `${lapis.meta.judul}${lapis.meta.skala ? `, skala ${lapis.meta.skala}` : ''}`
        // fitur di sekitar titik untuk peta mini, yang terbesar digambar dulu
        const [lon, lat] = selection.lngLat
        const dLat = RADIUS_PETA_MINI_M / 110540
        const dLon = RADIUS_PETA_MINI_M / (111320 * Math.cos((lat * Math.PI) / 180))
        const luas = (b: number[]) => (b[2]! - b[0]!) * (b[3]! - b[1]!)
        const peta = lapis.fitur
          .filter((ft) => ft.bbox[0] <= lon + dLon && ft.bbox[2] >= lon - dLon && ft.bbox[1] <= lat + dLat && ft.bbox[3] >= lat - dLat)
          .sort((p, q) => luas(q.bbox) - luas(p.bbox))
          // RDTR: legenda peta mini per zona, bukan per sub-zona
          .map((ft) => ({ nama: ft.zona ?? ft.nama, warna: ft.warna, cincin: polygonsOf(ft.geometry).map((pg) => pg[0]!) }))
        return [
          {
            jenis: j,
            sumber,
            kode: f.kode,
            nama: f.nama,
            zona: f.zona,
            fungsi: f.fungsi,
            batuan: f.batuan,
            sifat: f.sifat,
            bacaan: j === 'geologi' ? kalimatGeologi(f.kode, lajuTerukur) : null,
            warna: f.warna,
            peta,
          },
        ]
      })
      // Rencana Adaptasi dengan isian pengguna saat ini (tenor, tinggi sekali peninggian, luas, harga per m²)
      const adaptasi = ringkasanAdaptasi({
        kategori,
        laju: lajuTerukur,
        sigma: k.sigma,
        tenor,
        tinggiCm: useApp.getState().tinggiPeninggian,
        luasM2: useApp.getState().luasLantai,
        hargaM2: useApp.getState().hargaM2,
        luasDariPeta: !!useApp.getState().bentukRumah,
        tren: bacaan?.tren ?? null,
        air: bacaan?.air ?? null,
        fiturGeologi: konteksDi(konteks.geologi, selection.lngLat),
        lapisGeologi: konteks.geologi,
        namaWilayah: meta.wilayah,
        titik,
      })
      await unduhLaporanPdf({
        kawasan: k,
        kategori,
        tenor,
        thresholds,
        meta,
        label: selection.label,
        lngLat: selection.lngLat,
        gambarPeta: jembatanPeta.ambilGambar?.() ?? null,
        titik,
        lebarBlokM: lebarBlok,
        konteks: konteksPdf,
        adaptasi,
        airDekat: await airDiSekitar(bacaan?.air ?? null, selection.lngLat),
      })
    } catch {
      kabari('PDF gagal dibuat. Coba lagi.')
    } finally {
      setSibuk(false)
    }
  }
  const salin = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href)
      kabari('Tautan laporan tersalin.')
    } catch {
      kabari('Tidak bisa menyalin. Salin tautan dari bilah alamat.')
    }
  }
  const tambahBanding = () => {
    if (!k) return
    const label = !titik ? `Kelurahan ${k.nama}` : selection.label === LABEL_TITIK ? `Titik di ${k.nama}` : selection.label
    toggleBanding({ lngLat: selection.lngLat, label })
  }

  return {
    selection,
    bacaan,
    k,
    kel,
    titik,
    kategori,
    adaData,
    kunci,
    diBanding,
    lebarBlok,
    memuatDeret,
    gagalDeret,
    periode,
    judul,
    subjudul,
    rataKelurahan,
    meta,
    tenor,
    setTenor,
    banding,
    sibuk,
    pesan,
    kabari,
    unduh,
    salin,
    tambahBanding,
    tutup,
  }
}

export type Laporan = NonNullable<ReturnType<typeof useLaporan>>

/** Daftar periksa langkah berikutnya. judul=false: tanpa judul bagian (lembar ponsel punya judul sendiri). */
export function Langkah({ kategori, judul = true }: { kategori: Kategori; judul?: boolean }) {
  const { judul: teksJudul, butir } = langkahBerikutnya(kategori)
  const [centang, setCentang] = useState<Set<number>>(new Set())
  return (
    <div>
      {judul && <JudulBagian>Langkah berikutnya</JudulBagian>}
      <p className={judul ? 'mt-2 text-[15px] font-bold text-ink' : 'text-[14px] font-semibold text-ink'}>{teksJudul}</p>
      <ul className="mt-2 space-y-1">
        {butir.map((b, i) => (
          <li key={b}>
            <label className="flex cursor-pointer items-start gap-2.5 rounded-[12px] px-2 py-1.5 text-[13.5px] leading-snug text-ink hover:bg-surface-2">
              <input
                type="checkbox"
                checked={centang.has(i)}
                onChange={() =>
                  setCentang((s) => {
                    const n = new Set(s)
                    if (n.has(i)) n.delete(i)
                    else n.add(i)
                    return n
                  })
                }
                className="mt-0.5 size-4 shrink-0 accent-[var(--ink)]"
              />
              <span className={centang.has(i) ? 'text-ink-3 line-through' : undefined}>{b}</span>
            </label>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Bacaan geologi terhadap angka yang terukur: Aluvium (Qa) atau satuan batuan lain. */
/** Pipa air minum di sekitar titik untuk peta mini PDF. Garis dimuat dulu bila belum; null bila wilayah tanpa datanya. */
async function airDiSekitar(air: { lebarM: number } | null, lngLat: Position) {
  if (!air || !useApp.getState().grid?.kepala.berkas.airGaris) return null
  await useApp.getState().muatGarisAir()
  const garis = useApp.getState().garisAir
  if (!garis) return null
  return { ruas: ruasDekat(garis, lngLat, RADIUS_PETA_AIR_M), radiusM: RADIUS_PETA_AIR_M, lebarM: air.lebarM }
}

function kalimatGeologi(kode: string, laju: number | null): string | null {
  if (laju == null || !kode) return null
  if (kode === KODE_ALUVIUM) {
    return laju >= 2
      ? 'Sesuai pola umum: ambles cepat di pesisir utara Jawa terpusat di endapan aluvial seperti di sini.'
      : 'Endapan aluvial tidak selalu ambles cepat. Di sekitar titik ini satelit mencatat laju rendah, tetapi tetap tanyakan riwayat urukan dan jenis pondasi.'
  }
  return laju >= 2
    ? 'Tidak biasa untuk batuan padat seperti ini. Bisa karena tanah urukan atau gerakan lereng, jadi perlu dicek di lapangan.'
    : 'Sesuai pola umum: batuan padat seperti ini hampir tidak ambles.'
}

function Rincian({ judul, children }: { judul: string; children: ReactNode }) {
  return (
    <div className="mt-2.5">
      <div className="text-[10.5px] font-bold uppercase tracking-[0.07em] text-ink-3">{judul}</div>
      <div className="mt-0.5 text-[12.5px] leading-snug text-ink">{children}</div>
    </div>
  )
}

function BarisKonteks({ jenis, lapis, f, laju }: { jenis: JenisLapis; lapis: LapisKonteks; f: FiturKonteks; laju: number | null }) {
  const lapisKonteks = useApp((s) => s.lapisKonteks)
  const setLapisKonteks = useApp((s) => s.setLapisKonteks)
  const st = statFitur(lapis, f)
  const tampil = lapisKonteks === jenis
  const bacaan = jenis === 'geologi' ? kalimatGeologi(f.kode, laju) : null
  const ruang = lapisTataRuang(jenis)
  const pr = ruang ? penjelasanPolaRuang(f.kode, f.zona ?? f.nama) : null
  const subzona = ruang ? penjelasanSubzona(f.nama) : null
  const geo = jenis === 'geologi' ? penjelasanGeologi(f.kode) : null
  const tingkat = lapisBahaya(jenis) && adalahTingkatBahaya(f.kode) ? f.kode : null
  const bh = tingkat && lapisBahaya(jenis) ? penjelasanBahaya(jenis, tingkat) : null
  const beda = !!f.zona && f.zona !== f.nama
  const keterangan = ruang
    ? [beda ? `Zona ${f.zona}` : null, f.fungsi ?? (pr ? `Kawasan ${pr.golongan.toLowerCase()}` : null)].filter(Boolean).join(' · ')
    : geo
      ? geo.umur.split(',')[0]
      : bh
        ? 'Indeks bahaya BNPB'
        : ''
  return (
    <div className="rounded-[14px] bg-surface-2 p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11.5px] font-semibold text-ink-3">{LABEL_LAPIS[jenis]}</span>
        <button
          type="button"
          aria-pressed={tampil}
          onClick={() => setLapisKonteks(tampil ? null : jenis)}
          className="text-[11.5px] font-semibold text-ink underline underline-offset-2"
        >
          {tampil ? 'Sembunyikan di peta' : 'Tampilkan di peta'}
        </button>
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
        <span aria-hidden="true" className="size-3.5 shrink-0 rounded-[4px] ring-1 ring-black/10" style={{ background: f.warna }} />
        <span className="text-[14px] font-bold text-ink">{f.nama}</span>
        <span className="text-[12px] text-ink-3">{keterangan}</span>
      </div>

      {pr && <StripSkala judul="Status untuk rumah tinggal" opsi={SKALA_HUNIAN} aktif={pr.hunian} waspada={pr.hunian === 'tidak'} />}
      {geo && (
        <>
          <StripSkala judul="Kerentanan memadat" opsi={SKALA_DAYA} aktif={geo.daya} waspada={geo.daya === 'lunak'} />
          <PenampangTanah data={penampang(geo.daya, f.warna, f.nama)} />
        </>
      )}
      {tingkat && <StripSkala judul="Tingkat bahaya" opsi={SKALA_BAHAYA} aktif={tingkat} waspada={tingkat === 'tinggi'} />}

      {f.batuan && <p className="mt-2.5 text-[12.5px] leading-snug text-ink-2">{f.batuan}.</p>}
      {bacaan && <p className="mt-1 text-[12.5px] font-semibold leading-snug text-ink">{bacaan}</p>}
      {pr && (
        <>
          <Rincian judul="Artinya">
            {pr.arti}
            {subzona && ` ${subzona}`}
          </Rincian>
          <Rincian judul="Untuk membeli rumah">{pr.untukRumah}</Rincian>
          {pr.catatan && <Rincian judul="Kaitan dengan ambles">{pr.catatan}</Rincian>}
        </>
      )}
      {geo && (
        <>
          <Rincian judul="Kaitan dengan ambles">{geo.ambles}</Rincian>
          <Rincian judul="Untuk bangunan">{geo.bangunan}</Rincian>
          <Rincian judul="Tanyakan ke penjual">
            <ul className="mt-1 space-y-1">
              {geo.tanyakan.map((t) => (
                <li key={t} className="flex gap-2">
                  <span aria-hidden="true" className="mt-[3px] size-3.5 shrink-0 rounded-[4px] border-[1.5px] border-ink-3" />
                  <span>{t}</span>
                </li>
              ))}
            </ul>
          </Rincian>
        </>
      )}
      {bh && (
        <>
          <Rincian judul="Artinya">{bh.arti}</Rincian>
          <Rincian judul="Untuk membeli rumah">{bh.untukRumah}</Rincian>
          <Rincian judul="Kaitan dengan ambles">{bh.ambles}</Rincian>
        </>
      )}
      <p className="mt-2.5 text-[11.5px] leading-snug text-ink-3">
        {st?.median != null &&
          `Median laju ${beda ? `zona ${f.zona}` : 'kelas ini'} di seluruh wilayah ${fmt(Math.max(0, st.median), 1)} cm/tahun dari ${fmt(st.nPiksel)} piksel. `}
        {lapis.meta.jenis === 'perkiraan' ? 'Batasnya perkiraan dari bentuk lahan, bukan peta geologi resmi.' : `${lapis.meta.judul}${lapis.meta.skala ? `, skala ${lapis.meta.skala}` : ''}.`}
      </p>
    </div>
  )
}

/** Zona RDTR, pola ruang RTRW, dan geologi yang memuat titik. Kosong bila tidak ada lapis yang memuatnya. */
export function useBarisKonteks(lngLat: Position) {
  const konteks = useApp((s) => s.konteks)
  return JENIS_LAPIS.flatMap((j) => {
    const lapis = konteks[j]
    const f = konteksDi(lapis, lngLat)
    return lapis && f ? [{ j, lapis, f }] : []
  })
}

/** Batas persil: tautan ke BHUMI ATR/BPN dengan koordinat titik yang disalin. */
export function KartuPersil({ lngLat }: { lngLat: Position }) {
  const [tersalin, setTersalin] = useState(false)
  const koordinat = `${lngLat[1].toFixed(6)}, ${lngLat[0].toFixed(6)}`
  const salin = async () => {
    try {
      await navigator.clipboard.writeText(koordinat)
      setTersalin(true)
      window.setTimeout(() => setTersalin(false), 2200)
    } catch {
      /* papan klip tidak tersedia: koordinat tetap terlihat untuk disalin manual */
    }
  }
  return (
    <div className="rounded-[14px] bg-surface-2 p-3">
      <span className="text-[11.5px] font-semibold text-ink-3">Batas persil dan sertifikat</span>
      <p className="mt-1 text-[12.5px] leading-snug text-ink">{PERSIL_RINGKAS}</p>
      <LangkahBernomor langkah={LANGKAH_PERSIL} />
      <p className="mt-2.5 font-mono text-[11.5px] text-ink-2">{koordinat}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <a
          href={BHUMI.url}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => void salin()}
          className="inline-flex h-9 items-center gap-1.5 rounded-[12px] bg-ink px-3 text-[12.5px] font-semibold text-surface transition-opacity hover:opacity-90"
        >
          Buka {BHUMI.nama}
          <ArrowSquareOut size={14} aria-hidden="true" />
        </a>
        <button
          type="button"
          onClick={() => void salin()}
          className="inline-flex h-9 items-center gap-1.5 rounded-[12px] border border-line-2 bg-surface px-3 text-[12.5px] font-semibold text-ink hover:bg-surface-2"
        >
          {tersalin ? <Check size={14} weight="bold" aria-hidden="true" /> : null}
          {tersalin ? 'Koordinat tersalin' : 'Salin koordinat'}
        </button>
      </div>
      <p className="mt-2 text-[11.5px] leading-snug text-ink-3">{PERSIL_CATATAN}</p>
    </div>
  )
}

export function DaftarKonteks({ baris, laju, lngLat }: { baris: ReturnType<typeof useBarisKonteks>; laju: number | null; lngLat: Position }) {
  return (
    <>
      <div className="space-y-2">
        {baris.map(({ j, lapis, f }) => (
          <BarisKonteks key={j} jenis={j} lapis={lapis} f={f} laju={laju} />
        ))}
        <KartuPersil lngLat={lngLat} />
      </div>
      <p className="mt-2 text-[11.5px] leading-snug text-ink-3">
        Konteks membantu membaca angka, tetapi tidak mengubah kategori. Kategori tetap hanya dari laju yang terukur. Penjelasan tata ruang dan geologi adalah panduan umum: kepastian
        satu persil ada di KKPR, PBG, sertifikat, dan penyelidikan tanah.
      </p>
    </>
  )
}

/** Pola ruang, geologi, dan persil di titik terpilih. */
function KonteksLokasi({ lngLat, laju }: { lngLat: Position; laju: number | null }) {
  const baris = useBarisKonteks(lngLat)
  return (
    <div data-tur="lap-konteks" className="scroll-mt-3 border-t border-line pt-4">
      <JudulBagian>Konteks lokasi</JudulBagian>
      <div className="mt-2">
        <DaftarKonteks baris={baris} laju={laju} lngLat={lngLat} />
      </div>
    </div>
  )
}

/** Rincian sumber data, batasan, dan prinsip. */
export function IsiSumber({ L }: { L: Laporan }) {
  const { k, meta, periode, titik, bacaan, selection, lebarBlok } = L
  if (!k) return null
  return (
    <>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-[12.5px]">
        <dt className="text-ink-3">Data</dt>
        <dd>{meta?.judul ?? '-'}</dd>
        {periode && (
          <>
            <dt className="text-ink-3">Periode</dt>
            <dd>{periode}</dd>
          </>
        )}
        <dt className="text-ink-3">Piksel dipakai</dt>
        <dd className="tnum">{titik && bacaan ? `${fmt(k.nPiksel)} dari ${fmt(bacaan.nBlok)} di blok` : fmt(k.nPiksel)}</dd>
        {k.koherensi != null && (
          <>
            <dt className="text-ink-3">Koherensi</dt>
            <dd className="tnum">{fmt(k.koherensi, 2)}</dd>
          </>
        )}
        <dt className="text-ink-3">Titik</dt>
        <dd className="font-mono text-[11.5px]">{fmtKoordinat(selection.lngLat)}</dd>
      </dl>
      {meta?.metode && <p className="mt-2 leading-snug">{meta.metode}</p>}
      <ul className="mt-2 list-disc space-y-1 pl-4 leading-snug">
        {batasan(titik, lebarBlok).map((b) => (
          <li key={b}>{b}</li>
        ))}
      </ul>
      <p className="mt-2 font-semibold text-ink">{PRINSIP}</p>
      <button type="button" onClick={() => navigasi('metode')} className="mt-2 font-semibold text-ink underline underline-offset-2">
        Baca metode lengkap
      </button>
    </>
  )
}

/** Panel laporan di desktop (kolom kiri di atas peta). */
export default function ReportPanel() {
  const L = useLaporan()
  if (!L) return null
  const { selection, k, kel, titik, kategori, adaData, kunci, diBanding, lebarBlok, memuatDeret, gagalDeret, periode, judul, subjudul, rataKelurahan, meta, tenor, setTenor, banding, sibuk, pesan, unduh, salin, tambahBanding, tutup } = L

  return (
    <section className="glass pa-enter flex min-h-0 flex-1 flex-col overflow-hidden rounded-[22px]" aria-label="Laporan Ambles">
      <header className="flex items-start gap-3 px-5 pb-3 pt-5">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 text-[12px] font-medium text-ink-3">
            <MapPin size={14} aria-hidden="true" />
            Laporan Ambles
          </div>
          <h2 className="mt-1 truncate text-[22px] font-bold leading-tight tracking-tight text-ink">{judul}</h2>
          <p className="mt-0.5 text-[13px] text-ink-2">{subjudul}</p>
          {k && !titik && selection.label !== `Kelurahan ${k.nama}` && <p className="truncate text-[12.5px] text-ink-3">Lokasi dipilih: {selection.label}</p>}
        </div>
        <IconButton label="Tutup laporan" onClick={tutup}>
          <X size={18} />
        </IconButton>
      </header>

      <div className="scroll-thin min-h-0 flex-1 space-y-5 overflow-y-auto px-5 pb-5">
        {!k || !kel || !kategori ? (
          <div className="space-y-3">
            <p className="text-[14px] leading-relaxed text-ink">
              Titik ini berada di luar {meta?.wilayah ?? 'wilayah ini'}. Pilih titik di dalam batas wilayah, cari nama kelurahan, atau ganti wilayah di bilah atas.
            </p>
            <p className="font-mono text-[12px] text-ink-3">{fmtKoordinat(selection.lngLat)}</p>
          </div>
        ) : (
          <>
            {meta?.jenis === 'demo' && (
              <Notice nada="demo">
                <strong>Data demo ilustratif.</strong> Angka di bawah belum berasal dari pengukuran dan tidak untuk dasar keputusan.
              </Notice>
            )}

            <div data-tur="lap-status" className="scroll-mt-3">
              <JudulBagian kanan={<KategoriBadge kategori={kategori} />}>{titik ? 'Status di titik ini' : 'Status kawasan'}</JudulBagian>
              {adaData ? (
                <div className="mt-2 flex items-baseline gap-2">
                  <span className="text-[46px] font-bold leading-none tracking-tight text-ink">{fmt(Math.max(0, k.laju!), 1)}</span>
                  <span className="text-[14px] font-medium text-ink-2">± {fmt(k.sigma ?? 0, 1)} cm/tahun</span>
                </div>
              ) : (
                <p className="mt-2 text-[22px] font-bold leading-tight tracking-tight text-ink">Data tidak memadai</p>
              )}
              <p className="mt-2 text-[14px] leading-snug text-ink">{kalimatStatus(k.laju, k.sigma, kategori, titik)}</p>
              {titik && adaData && (
                <p className="mt-1.5 text-[12.5px] leading-snug text-ink-3">
                  Dari {k.nPiksel} piksel terukur di blok sekitar {lebarBlok} m di sekitar titik
                  {k.sebaran ? `, antarpiksel ${fmt(Math.max(0, k.sebaran[0]), 1)} sampai ${fmt(Math.max(0, k.sebaran[1]), 1)} cm/tahun` : ''}. Rata-rata Kelurahan {kel.nama}: {rataKelurahan}.
                </p>
              )}
              <RingkasAdaptasi
                L={L}
                className="mt-3"
                onLihat={() => document.querySelector('[data-tur="lap-adaptasi"]')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
              />
            </div>

            {adaData ? (
              <>
                <div data-tur="lap-riwayat" className="scroll-mt-3 border-t border-line pt-4">
                  <JudulBagian kanan={periode ? <span className="text-[12px] text-ink-3">{periode}</span> : undefined}>Riwayat</JudulBagian>
                  <div className="mt-2">
                    <SlotRiwayat memuat={memuatDeret} gagal={gagalDeret} deret={k.deret} />
                  </div>
                </div>

                <div data-tur="lap-proyeksi" className="scroll-mt-3 border-t border-line pt-4">
                  <JudulBagian
                    kanan={
                      <Segmented
                        label="Tenor KPR"
                        ukuran="sm"
                        nilai={tenor}
                        onUbah={setTenor}
                        opsi={TENORS.map((t) => ({ nilai: t, label: `${t} th` }))}
                      />
                    }
                  >
                    Proyeksi Tenor
                  </JudulBagian>
                  <div className="mt-3">
                    <TenorVisual laju={Math.max(0, k.laju!)} sigma={k.sigma ?? 0} tenor={tenor} />
                  </div>
                </div>
              </>
            ) : (
              <Notice>
                Riwayat dan proyeksi tidak ditampilkan karena data satelit {titik ? 'di sekitar titik ini' : 'di kawasan ini'} belum memadai.
                {titik && ` Sebagai konteks, rata-rata Kelurahan ${kel.nama}: ${rataKelurahan}. Itu rata-rata kawasan, bukan angka di titik ini.`}
              </Notice>
            )}

            <div data-tur="lap-adaptasi" className="scroll-mt-3 border-t border-line pt-4">
              <JudulBagian
                kanan={
                  adaData ? (
                    <Segmented label="Tenor KPR" ukuran="sm" nilai={tenor} onUbah={setTenor} opsi={TENORS.map((t) => ({ nilai: t, label: `${t} th` }))} />
                  ) : undefined
                }
              >
                Rencana Adaptasi
              </JudulBagian>
              <div className="mt-3">
                <IsiRencanaAdaptasi L={L} />
              </div>
            </div>

            <KonteksLokasi lngLat={selection.lngLat} laju={adaData ? k.laju : null} />

            <div className="border-t border-line pt-4">
              <Langkah key={`${kunci}-${kategori}`} kategori={kategori} />
            </div>

            <details className="border-t border-line pt-3 text-[13px] text-ink-2">
              <summary className="cursor-pointer select-none py-1 text-[13px] font-semibold text-ink-2 hover:text-ink">Sumber data dan batasan</summary>
              <div className="mt-2">
                <IsiSumber L={L} />
              </div>
            </details>
          </>
        )}
      </div>

      {k && (
        <footer className="border-t border-line px-4 py-3">
          <div data-tur="lap-aksi" className="flex items-center gap-2">
            <Button varian="accent" className="min-w-0 flex-1" onClick={unduh} disabled={sibuk} ikon={sibuk ? <CircleNotch size={17} className="animate-spin" /> : <DownloadSimple size={17} weight="bold" />}>
              {sibuk ? 'Menyiapkan PDF' : 'Unduh PDF'}
            </Button>
            {diBanding ? (
              <Button onClick={() => navigasi('bandingkan')} ikon={<Scales size={17} />}>
                Lihat banding
              </Button>
            ) : (
              <Button
                onClick={tambahBanding}
                disabled={banding.length >= MAKS_BANDING}
                title={banding.length >= MAKS_BANDING ? `Maksimal ${MAKS_BANDING} lokasi` : 'Tambah ke daftar banding'}
                ikon={<Scales size={17} />}
              >
                Bandingkan
              </Button>
            )}
            <IconButton label="Salin tautan laporan" varian="secondary" className="h-11 w-11" onClick={salin}>
              <LinkSimple size={18} />
            </IconButton>
          </div>
          <p className="mt-1.5 h-4 text-center text-[12px] text-ink-2" role="status">
            {pesan}
          </p>
        </footer>
      )}
    </section>
  )
}
