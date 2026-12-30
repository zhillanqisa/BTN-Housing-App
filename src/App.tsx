// Shell aplikasi: peta selalu terpasang di belakang; halaman lain menutupinya.
// Sinkron dua arah antara pilihan lokasi/tenor dan tautan (#/?ll=<lintang>,<bujur>&t=<tenor>&v=rawan).
// v=rawan = tampilan 3D "Bangunan rawan". Dashboard menyimpan wilayahnya (#/dashboard?w=<wilayah>).
// Tautan lama #/?k=<id kelurahan> tetap dibaca dan diarahkan ke pusat kelurahan itu.
import { lazy, Suspense, useEffect, useRef } from 'react'
import { ArrowClockwise, FileText, ListChecks, MagnifyingGlass } from '@phosphor-icons/react'
import LaporanMobile from './components/LaporanMobile'
import MapChrome from './components/MapChrome'
import MapView from './components/MapView'
import PenjagaPeta from './components/PenjagaPeta'
import NavBawah from './components/NavBawah'
import ReportPanel from './components/ReportPanel'
import SearchBox from './components/SearchBox'
import Sorotan from './components/Sorotan'
import TopBar from './components/TopBar'
import TurAplikasi from './components/TurAplikasi'
import { AjakanPasang } from './components/PasangAplikasi'
import { DEFAULT_TENOR, TENORS } from './lib/config'
import { useLayarKecil } from './lib/layar'
import { kunciTitik, LABEL_TITIK } from './lib/lokasi'
import { bacaRute, kunciRute, navigasi, useRute } from './lib/router'
import { adalahIdWilayah, DAFTAR_WILAYAH, wilayahById, wilayahDariTautan, wilayahDiTitik } from './lib/wilayah'
import { useApp } from './lib/store'
import type { Position, Tenor } from './lib/types'
import { Button, cx, Notice, Panel, Skeleton } from './ui/primitives'

const DashboardView = lazy(() => import('./views/DashboardView'))
const CompareView = lazy(() => import('./views/CompareView'))
const MethodView = lazy(() => import('./views/MethodView'))
const TentangView = lazy(() => import('./views/TentangView'))

function Intro() {
  const status = useApp((s) => s.status)
  const galat = useApp((s) => s.galat)
  const jenis = useApp((s) => s.meta?.jenis)
  const titik = useApp((s) => !!s.grid)
  const muatDemo = useApp((s) => s.muatDemo)
  const wilayah = useApp((s) => s.wilayah)
  const pilihWilayah = useApp((s) => s.pilihWilayah)
  return (
    <Panel className="pa-enter p-5">
      <h1 className="text-[27px] font-bold leading-[1.12] tracking-tight text-ink">Cek tanah sebelum KPR</h1>
      <p className="mt-2 text-[14px] leading-relaxed text-ink-2">
        Pilih lokasi rumah incaran di {wilayahById(wilayah)?.nama}. Lihat laju penurunan tanah {titik ? 'di sekitar titik itu' : 'kawasannya'} dan proyeksinya selama masa cicilan.
      </p>
      <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="Pilih wilayah">
        {DAFTAR_WILAYAH.map((w) => (
          <button
            key={w.id}
            type="button"
            aria-pressed={w.id === wilayah}
            onClick={() => void pilihWilayah(w.id)}
            className={cx(
              'h-8 rounded-full border px-3 text-[12.5px] font-semibold transition-colors',
              w.id === wilayah ? 'border-transparent bg-ink text-surface' : 'border-line-2 text-ink-2 hover:border-ink-3 hover:text-ink',
            )}
          >
            {w.singkat}
          </button>
        ))}
      </div>
      {status === 'memuat' && <Skeleton className="mt-4 h-24 w-full" />}
      {status === 'gagal' && (
        <div className="mt-4 space-y-2">
          <Notice>Data kawasan gagal dimuat. {galat}</Notice>
          <Button ukuran="sm" onClick={() => void muatDemo()} ikon={<ArrowClockwise size={16} />}>
            Muat ulang data
          </Button>
        </div>
      )}
      {status === 'siap' && (
        <ol className="mt-4 space-y-2.5 text-[13.5px] text-ink">
          <li className="flex items-center gap-3">
            <MagnifyingGlass size={18} className="shrink-0 text-ink-3" aria-hidden="true" />
            Cari alamat, atau klik titik mana pun di peta.
          </li>
          <li className="flex items-center gap-3">
            <FileText size={18} className="shrink-0 text-ink-3" aria-hidden="true" />
            Baca Laporan Ambles untuk {titik ? 'titik' : 'kawasan'} itu.
          </li>
          <li className="flex items-center gap-3">
            <ListChecks size={18} className="shrink-0 text-ink-3" aria-hidden="true" />
            Ikuti langkah berikutnya sebelum akad.
          </li>
        </ol>
      )}
      {jenis === 'demo' && (
        <Notice nada="demo" className="mt-4">
          <strong>Data demo ilustratif.</strong> Angka di peta belum berasal dari pengukuran.{' '}
          <button type="button" onClick={() => navigasi('metode')} className="font-semibold underline underline-offset-2">
            Selengkapnya
          </button>
        </Notice>
      )}
    </Panel>
  )
}

/** Di layar kecil Intro tidak tampil, jadi galat muat data perlu tempat sendiri. */
function StatusMobile() {
  const status = useApp((s) => s.status)
  const galat = useApp((s) => s.galat)
  const muatDemo = useApp((s) => s.muatDemo)
  const selection = useApp((s) => s.selection)
  if (status !== 'gagal' || selection) return null
  return (
    <div className="absolute inset-x-3 bottom-[calc(84px+env(safe-area-inset-bottom))] z-[12] lg:hidden">
      <Panel className="p-3">
        <Notice>Data kawasan gagal dimuat. {galat}</Notice>
        <Button ukuran="sm" className="mt-2" onClick={() => void muatDemo()} ikon={<ArrowClockwise size={16} />}>
          Muat ulang data
        </Button>
      </Panel>
    </div>
  )
}

function LapisanPeta() {
  const selection = useApp((s) => s.selection)
  const kecil = useLayarKecil()
  return (
    <>
      <div data-tur="cari" className="absolute inset-x-3 top-[calc(76px+var(--geser-atas))] z-[11] lg:inset-x-auto lg:left-4 lg:top-[88px] lg:w-[408px]">
        <SearchBox />
      </div>

      {selection ? (
        kecil ? (
          // ponsel: lembar bawah yang bisa diseret (intip, sedang, penuh)
          <LaporanMobile />
        ) : (
          <aside className="absolute bottom-4 left-4 top-[156px] z-10 flex w-[408px] flex-col">
            <ReportPanel />
          </aside>
        )
      ) : (
        <>
          <div className="absolute left-4 top-[156px] z-10 hidden w-[408px] lg:block">
            <Intro />
          </div>
          <Sorotan />
        </>
      )}
      <MapChrome />
      <StatusMobile />
    </>
  )
}

export default function App() {
  const rute = useRute()
  const halaman = rute.halaman
  const status = useApp((s) => s.status)
  const selection = useApp((s) => s.selection)
  const tenor = useApp((s) => s.tenor)
  const adaGrid = useApp((s) => !!s.grid)
  const wilayah = useApp((s) => s.wilayah)
  const bangunanRawan = useApp((s) => s.bangunanRawan)
  const sudahBaca = useRef(false)
  // kunciRute dari tautan terakhir yang sudah dibaca efek tautan -> state
  const ruteTerbaca = useRef<string | null>(null)

  useEffect(() => {
    // wilayah awal dari tautan: parameter w, atau wilayah yang memuat titik ll
    const p = bacaRute(window.location.hash).params
    const w = p.get('w')
    let id = adalahIdWilayah(w) ? w : null
    const ll = p.get('ll')?.split(',').map(Number)
    if (!id && ll && ll.length === 2 && ll.every(Number.isFinite)) id = wilayahDiTitik([ll[1]!, ll[0]!])?.id ?? null
    if (id) useApp.setState({ wilayah: id })
    void useApp.getState().muatDemo()
  }, [])

  // layar pembuka (index.html) ditutup begitu data pertama selesai dimuat, berhasil atau gagal
  useEffect(() => {
    if (status !== 'memuat') (window as Window & { __tutupPembuka?: () => void }).__tutupPembuka?.()
  }, [status])

  // tautan -> state
  useEffect(() => {
    if (status !== 'siap') return
    const s = useApp.getState()
    // Dashboard hanya membaca wilayah dari tautan, juga saat tautan ditempel tanpa memuat ulang halaman
    if (halaman === 'dashboard') {
      if (kunciRute(rute) === ruteTerbaca.current) return
      const w = wilayahDariTautan(rute, ruteTerbaca.current, s.wilayah)
      if (w) {
        void s.pilihWilayah(w)
        return
      }
      ruteTerbaca.current = kunciRute(rute)
      return
    }
    if (halaman !== 'peta') return
    // Efek ini juga jalan saat status kembali 'siap' sesudah pengguna memilih wilayah lain, sementara
    // tautan masih membawa w dan titik (ll/k) wilayah lama. Tautan yang sudah dibaca tidak dibaca
    // lagi: membacanya ulang menarik aplikasi kembali ke wilayah lama atau memilih ulang titik lama.
    if (kunciRute(rute) === ruteTerbaca.current) return
    // Tautan ke wilayah lain (ditempel saat aplikasi terbuka): pindah wilayah dulu, lalu efek ini
    // jalan lagi setelah data wilayah itu siap dan membaca titiknya.
    const w = wilayahDariTautan(rute, ruteTerbaca.current, s.wilayah)
    if (w) {
      void s.pilihWilayah(w)
      return
    }
    ruteTerbaca.current = kunciRute(rute)
    const k = rute.params.get('k')
    const ll = rute.params.get('ll')
    const bacaTenor = () => {
      const t = Number(rute.params.get('t'))
      if ((TENORS as number[]).includes(t)) s.setTenor(t as Tenor)
    }
    if (!sudahBaca.current) {
      sudahBaca.current = true
      bacaTenor()
    }
    // tampilan 3D dari tautan, hanya bersama titik yang dibaca dari tautan (bukan tautan tulisan aplikasi sendiri)
    const bacaTampilan = () => s.setBangunanRawan(rute.params.get('v') === 'rawan')
    if (k) {
      if (k !== s.selection?.kawasanId) {
        s.pilihKawasan(k, 'tautan')
        bacaTampilan()
      }
    } else if (ll) {
      const [lat, lon] = ll.split(',').map(Number)
      if (Number.isFinite(lat) && Number.isFinite(lon)) {
        const titik: Position = [lon!, lat!]
        // Juga berlaku untuk tautan yang ditempel saat aplikasi sudah terbuka. Bila titiknya sama
        // dengan pilihan sekarang, tautan itu tulisan aplikasi sendiri dan tidak perlu dibaca lagi.
        if (!s.selection || kunciTitik(s.selection.lngLat) !== kunciTitik(titik)) {
          // n = nama lokasi dari tautan; hanya ditampilkan sebagai teks
          const nama = rute.params.get('n')?.slice(0, 60)
          s.pilihTitik(titik, 'tautan', nama || undefined)
          bacaTenor()
          bacaTampilan()
        }
      }
    }
  }, [rute, status, halaman])

  // state -> tautan
  useEffect(() => {
    if (status !== 'siap') return
    // Tautan yang belum dibaca (mis. tombol Kembali ke titik di wilayah lain, yang sedang dimuat) jangan
    // ditimpa: efek tautan -> state membacanya setelah data wilayahnya siap.
    if (kunciRute(rute) !== ruteTerbaca.current) return
    const s = useApp.getState()
    // Dashboard: tautan yang dibagikan membuka wilayah yang sama
    if (halaman === 'dashboard') {
      navigasi('dashboard', { w: s.wilayah }, true)
      return
    }
    if (halaman !== 'peta' || !sudahBaca.current) return
    const sel = s.selection
    // dengan grid, laporan bergantung pada titiknya, jadi tautan menyimpan koordinat
    const pakaiTitik = !!sel && (adaGrid || !sel.kawasanId)
    navigasi(
      'peta',
      {
        w: s.wilayah,
        k: sel && !pakaiTitik ? sel.kawasanId : null,
        ll: sel && pakaiTitik ? `${sel.lngLat[1].toFixed(5)},${sel.lngLat[0].toFixed(5)}` : null,
        n: sel && pakaiTitik && sel.label !== LABEL_TITIK ? sel.label.slice(0, 60) : null,
        t: s.tenor !== DEFAULT_TENOR ? s.tenor : null,
        v: sel && s.bangunanRawan ? 'rawan' : null,
      },
      true,
    )
  }, [rute, selection, tenor, status, halaman, adaGrid, wilayah, bangunanRawan])

  return (
    <div className="relative h-dvh w-full overflow-hidden bg-bg text-ink">
      {/* peta gagal dibuat (mis. HP tanpa WebGL2): hanya area peta yang diganti keterangan */}
      <PenjagaPeta>
        <MapView aktif={halaman === 'peta'} />
      </PenjagaPeta>
      {halaman === 'peta' ? (
        <LapisanPeta />
      ) : (
        <main className="scroll-thin absolute inset-0 z-20 overflow-y-auto bg-bg pb-[calc(84px+env(safe-area-inset-bottom))] pt-[calc(88px+var(--geser-atas))] lg:pb-0">
          <Suspense
            fallback={
              <div className="mx-auto w-full max-w-[1240px] px-4 md:px-8">
                <Skeleton className="h-10 w-64" />
                <Skeleton className="mt-6 h-64 w-full" />
              </div>
            }
          >
            {/* key: filter kecamatan dan pilihan baris milik wilayah lama, jadi diatur ulang saat pindah wilayah */}
            {halaman === 'dashboard' ? (
              <DashboardView key={wilayah} />
            ) : halaman === 'bandingkan' ? (
              <CompareView />
            ) : halaman === 'tentang' ? (
              <TentangView />
            ) : (
              <MethodView />
            )}
          </Suspense>
        </main>
      )}
      <TopBar halaman={halaman} />
      <NavBawah halaman={halaman} />
      <AjakanPasang />
      <TurAplikasi />
    </div>
  )
}
