// Rencana Adaptasi Tenor di Laporan Ambles: jadwal peninggian (A1), tanda tren (A2), dan ikut menahan
// penurunan (A3). Di aplikasi (desktop dan ponsel) tampil RINGKAS dan bergambar: angka besar, garis waktu,
// isian biaya, peta mini jaringan air, dan tombol "Lihat di peta". Rinciannya (cara menghitung, kapan
// meninggikan, arti tren, penyebab, pertanyaan untuk pengembang) ada di PDF.
// Aturan per kategori: tinggi dan sedang lengkap; rendah ringkas tanpa jadwal; tidak memadai tanpa angka.
import {
  ArrowDownRight,
  ArrowUpRight,
  CaretRight,
  CircleNotch,
  DownloadSimple,
  Drop,
  Equals,
  HouseLine,
  MapTrifold,
  Minus,
  Mountains,
  Plus,
  Prohibit,
  Ruler,
  UsersThree,
} from '@phosphor-icons/react'
import { useEffect, useMemo, useState } from 'react'
import { kalimatRingkas } from '../lib/adaptasi'
import { kalimatAir, SARAN_SINGKAT } from '../lib/airtanah'
import { ADAPTASI_LUAS_BATAS, ADAPTASI_TINGGI_BATAS, RADIUS_PETA_AIR_M, WARNA_AIR } from '../lib/config'
import { fmt } from '../lib/format'
import { ruasDekat } from '../lib/jaringan'
import { konteksDi } from '../lib/konteks'
import { biayaAdaptasi, kalimatAdaptasi, rencanaAdaptasi, teksRupiah, type RencanaAdaptasi } from '../lib/risk'
import { useApp } from '../lib/store'
import { LABEL_ARAH, type ArahTren, type Tren } from '../lib/tren'
import type { Position } from '../lib/types'
import { cx, Skeleton } from '../ui/primitives'
import type { Laporan } from './ReportPanel'

/** Rencana adaptasi untuk laporan yang sedang dibuka. null bila data tidak memadai atau tanpa pilihan. */
export function useRencanaAdaptasi(L: Laporan | null) {
  const tinggi = useApp((s) => s.tinggiPeninggian)
  if (!L) return null
  const { k, kategori, adaData, tenor, bacaan } = L
  if (!k || !kategori || !adaData || kategori === 'tidak-memadai') return null
  const tren = bacaan?.tren ?? null
  return {
    r: rencanaAdaptasi(k.laju!, k.sigma ?? 0, tenor, tinggi, tren),
    tren,
    /** tinggi dan sedang: jadwal lengkap; rendah: ringkas */
    lengkap: kategori === 'tinggi' || kategori === 'sedang',
  }
}

/** Jarak antarpeninggian dalam kata pendek, mis. "±4 tahun". */
function jarakPendek(tahun: number): string {
  return tahun >= 1.5 ? `±${Math.round(tahun)} tahun` : 'tiap tahun'
}

/** Satu baris di bagian status: inti rencana dan tautan ke bagiannya. Hanya untuk tinggi dan sedang. */
export function RingkasAdaptasi({ L, onLihat, className }: { L: Laporan; onLihat?: () => void; className?: string }) {
  const ra = useRencanaAdaptasi(L)
  if (!ra || !ra.lengkap || !ra.r.kali || ra.r.selangTahun == null) return null
  const isi = (
    <>
      <HouseLine size={18} weight="duotone" className="shrink-0 text-accent" aria-hidden="true" />
      <span className="min-w-0 flex-1 text-left">
        Perlu ditinggikan sekitar <strong className="text-ink">{ra.r.kali} kali</strong> selama {L.tenor} tahun
        {ra.r.kali > 1 ? `, ${jarakPendek(ra.r.selangTahun)} sekali` : ''}
      </span>
    </>
  )
  const kelas = cx('flex w-full items-center gap-2 rounded-[12px] px-3 py-2 text-[13px] leading-snug text-ink-2', className)
  if (!onLihat) return <p className={kelas}>{isi}</p>
  return (
    <button type="button" onClick={onLihat} className={cx(kelas, 'bg-surface-2 transition-colors hover:bg-line')}>
      {isi}
      <span className="inline-flex shrink-0 items-center gap-0.5 text-[12.5px] font-semibold text-ink">
        Rencana <CaretRight size={13} weight="bold" aria-hidden="true" />
      </span>
    </button>
  )
}

function Angka({ nilai, label, sorot }: { nilai: string; label: string; sorot?: boolean }) {
  return (
    <div
      className={cx('rounded-[14px] px-2 py-2.5 text-center', !sorot && 'bg-surface-2')}
      style={sorot ? { background: 'color-mix(in srgb, var(--accent) 16%, var(--surface))' } : undefined}
    >
      <div className="tnum text-[19px] font-bold leading-tight tracking-tight text-ink">{nilai}</div>
      <div className="mt-0.5 text-[11.5px] leading-tight text-ink-2">{label}</div>
    </div>
  )
}

/** Rumah kecil di garis waktu, alasnya di y. */
function IkonRumah({ x, y }: { x: number; y: number }) {
  return (
    <g fill="var(--accent)">
      <path d={`M${x - 9},${y - 8} L${x},${y - 16} L${x + 9},${y - 8} Z`} />
      <rect x={x - 6.5} y={y - 8} width={13} height={8} rx={1} />
    </g>
  )
}

/** Garis waktu akad sampai lunas, dengan rumah di tiap peninggian dan tahunnya. */
function GarisWaktu({ r, tenor }: { r: RencanaAdaptasi; tenor: number }) {
  if (!r.kali || r.selangTahun == null) return null
  const x0 = 20
  const x1 = 300
  const yGaris = 44
  const xDi = (th: number) => x0 + (Math.min(th, tenor) / tenor) * (x1 - x0)
  const tahun = Array.from({ length: r.kali }, (_, i) => Math.min(Math.round((i + 1) * r.selangTahun!), tenor))
  // label tahun yang terlalu rapat dengan label sebelumnya dilewati supaya tetap terbaca
  let xLabelLalu = Number.NEGATIVE_INFINITY
  const label = tahun.map((th) => {
    const x = xDi(th)
    const tampil = x - xLabelLalu >= 28
    if (tampil) xLabelLalu = x
    return tampil
  })
  return (
    <svg viewBox="0 0 320 70" className="h-auto w-full" role="img" aria-label={`Jadwal kira-kira: rumah ditinggikan sekitar tahun ke-${tahun.join(', ')} dari ${tenor} tahun cicilan`}>
      <line x1={x0} x2={x1} y1={yGaris} y2={yGaris} stroke="var(--line-2)" strokeWidth={3} strokeLinecap="round" />
      <circle cx={x0} cy={yGaris} r={4.5} fill="var(--ink-3)" />
      <circle cx={x1} cy={yGaris} r={4.5} fill="var(--ink)" />
      <text x={x0 - 4} y={18} fontSize={11} fontWeight={600} fill="var(--ink-2)">
        Akad
      </text>
      <text x={x1 + 4} y={18} textAnchor="end" fontSize={11} fontWeight={600} fill="var(--ink-2)">
        Lunas
      </text>
      {tahun.map((th, i) => (
        <g key={i}>
          <IkonRumah x={xDi(th)} y={yGaris - 3} />
          {label[i] && (
            <text x={xDi(th)} y={64} textAnchor="middle" fontSize={10.5} fill="var(--ink-2)">
              th {th}
            </text>
          )}
        </g>
      ))}
    </svg>
  )
}

/** Isian tinggi sekali peninggian (asumsi, bisa diubah). */
function IsianTinggi() {
  const tinggi = useApp((s) => s.tinggiPeninggian)
  const setTinggi = useApp((s) => s.setTinggiPeninggian)
  const { min, max, step } = ADAPTASI_TINGGI_BATAS
  // baca nilai terbaru dari store, supaya klik beruntun tidak memakai nilai render sebelumnya
  const geser = (d: number) => setTinggi(useApp.getState().tinggiPeninggian + d)
  const tombol = 'grid size-8 place-items-center rounded-full bg-surface-2 text-ink transition-colors hover:bg-line-2 disabled:opacity-40'
  return (
    <div className="flex items-center justify-between gap-3 rounded-[14px] border border-line px-3 py-2">
      <div className="min-w-0">
        <div className="text-[13px] font-semibold text-ink">Sekali ditinggikan</div>
        <div className="text-[11.5px] text-ink-3">asumsi awal, bisa diubah</div>
      </div>
      <div className="flex items-center gap-1.5">
        <button type="button" className={tombol} onClick={() => geser(-step)} disabled={tinggi <= min} aria-label={`Kurangi ${step} cm`}>
          <Minus size={14} weight="bold" />
        </button>
        <span className="tnum w-[58px] text-center text-[15px] font-bold text-ink" aria-live="polite">
          {fmt(tinggi)} cm
        </span>
        <button type="button" className={tombol} onClick={() => geser(step)} disabled={tinggi >= max} aria-label={`Tambah ${step} cm`}>
          <Plus size={14} weight="bold" />
        </button>
      </div>
    </div>
  )
}

/** Perkiraan biaya (A1): luas lantai (ketik atau ukur di peta) dan harga per m² dari pengguna. Tanpa harga, tanpa rupiah. */
function PerkiraanBiaya({ r, tenor }: { r: RencanaAdaptasi; tenor: number }) {
  const luas = useApp((s) => s.luasLantai)
  const harga = useApp((s) => s.hargaM2)
  const dariPeta = useApp((s) => !!s.bentukRumah)
  const setLuas = useApp((s) => s.setLuasLantai)
  const setHarga = useApp((s) => s.setHargaM2)
  const mulaiUkur = useApp((s) => s.mulaiUkur)
  const biaya = biayaAdaptasi(r.kali, luas, harga, tenor)
  // teks luas dipegang lokal supaya bisa dikosongkan sejenak saat mengetik; ikut berubah bila luas diukur di peta
  const [teksLuas, setTeksLuas] = useState(String(luas))
  useEffect(() => {
    if (document.activeElement?.id !== 'isian-luas') setTeksLuas(String(luas))
  }, [luas])
  const isian = 'h-10 w-full rounded-[10px] border border-line-2 bg-surface px-3 text-[14px] font-semibold text-ink outline-none focus:border-ink'
  return (
    <div className="rounded-[14px] border border-line p-3">
      <p className="text-[14px] font-bold text-ink">Perkiraan biaya</p>
      {/* ajakan ukur dibuat menonjol: banyak orang tidak tahu luas lantai rumahnya, dan tidak sadar bisa mengukur di peta */}
      <button
        type="button"
        onClick={mulaiUkur}
        className="group mt-2 flex w-full items-center gap-3 rounded-[12px] border border-accent/35 bg-accent/10 p-2.5 text-left transition-colors hover:bg-accent/15 active:scale-[0.99]"
      >
        <span className="grid size-10 shrink-0 place-items-center rounded-[10px] bg-accent text-accent-ink">
          <Ruler size={20} weight="bold" aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[13px] font-bold leading-tight text-ink">
            {dariPeta ? `${fmt(luas)} m², diukur di peta` : 'Ukur luas rumah di peta'}
          </span>
          <span className="mt-0.5 block text-[11.5px] leading-snug text-ink-2">
            {dariPeta ? 'Luas lantai di bawah terisi dari bentuk yang digambar.' : 'Belum tahu luasnya? Ketuk atap rumah, luas terisi sendiri.'}
          </span>
        </span>
        <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-surface px-2.5 py-1.5 text-[12px] font-bold text-accent shadow-sm transition-transform group-hover:translate-x-0.5">
          {dariPeta ? 'Ukur ulang' : 'Ukur'}
          <CaretRight size={12} weight="bold" aria-hidden="true" />
        </span>
      </button>
      <div className="mt-2.5 grid grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] gap-2">
        <div>
          <label htmlFor="isian-luas" className="text-[12px] font-semibold text-ink-2">
            Luas lantai
          </label>
          <span className="relative mt-1 block">
            <input
              id="isian-luas"
              type="text"
              inputMode="numeric"
              value={teksLuas}
              onChange={(e) => {
                const t = e.target.value.replace(/\D/g, '').slice(0, 3)
                setTeksLuas(t)
                if (t) setLuas(Number(t))
              }}
              onBlur={() => setTeksLuas(String(useApp.getState().luasLantai))}
              aria-describedby="bantuan-luas"
              className={cx(isian, 'pr-9')}
            />
            <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[13px] text-ink-3">m²</span>
          </span>
          <span id="bantuan-luas" className="mt-1.5 block text-[11px] leading-snug text-ink-3">
            atau ketik sendiri, {ADAPTASI_LUAS_BATAS.min} sampai {ADAPTASI_LUAS_BATAS.max} m²
          </span>
        </div>
        <label className="block">
          <span className="text-[12px] font-semibold text-ink-2">Harga per m², sekali</span>
          <span className="relative mt-1 block">
            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[13px] text-ink-3">Rp</span>
            <input
              type="text"
              inputMode="numeric"
              placeholder="belum diisi"
              value={harga != null ? fmt(harga) : ''}
              onChange={(e) => {
                const t = e.target.value.replace(/\D/g, '').slice(0, 9)
                setHarga(t ? Number(t) : null)
              }}
              className={cx(isian, 'pl-9')}
            />
          </span>
          <span className="mt-1.5 block text-[11px] leading-snug text-ink-3">dari pengembang, kontraktor, atau HSPK</span>
        </label>
      </div>
      {biaya ? (
        <div className="mt-3 grid grid-cols-2 gap-2">
          <Angka nilai={teksRupiah(biaya.total)} label={`total ${biaya.kali} kali selama ${tenor} tahun`} />
          <Angka nilai={teksRupiah(biaya.perBulan)} label="per bulan, di samping cicilan" sorot />
        </div>
      ) : (
        <p className="mt-2.5 text-[12px] leading-snug text-ink-3">Isi harga per m² untuk melihat biayanya. SubTen tidak memberi angka bawaan.</p>
      )}
    </div>
  )
}

const IKON_ARAH: Record<ArahTren, typeof Equals> = { tetap: Equals, melambat: ArrowDownRight, mempercepat: ArrowUpRight }

/** A2 ringkas: arah tren dengan dua batang kecepatan (awal dan terbaru). Kalimat artinya di PDF. */
function TrenSingkat({ tren, memuat, gagal, titik, pakaiLajuAkhir }: { tren: Tren | null; memuat: boolean; gagal: boolean; titik: boolean; pakaiLajuAkhir: boolean }) {
  if (memuat) return <Skeleton className="h-[64px] w-full" />
  if (gagal) return <p className="text-[12.5px] text-ink-3">Arah tren menunggu riwayat titik ini termuat. Periksa koneksi internet.</p>
  if (!tren) return <p className="text-[12.5px] text-ink-3">Arah tren belum bisa dihitung {titik ? 'di titik ini' : 'di kawasan ini'}.</p>
  const Ikon = IKON_ARAH[tren.arah]
  const puncak = Math.max(tren.lajuAwal, tren.lajuAkhir, 0.1)
  const baris: [string, number, boolean][] = [
    [`${Math.floor(tren.periodeAwal[0])}–${Math.floor(tren.periodeAwal[1])}`, tren.lajuAwal, false],
    [`${Math.floor(tren.periodeAkhir[0])}–${Math.floor(tren.periodeAkhir[1])}`, tren.lajuAkhir, true],
  ]
  return (
    <div className="rounded-[14px] border border-line p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[13px] font-bold text-ink">Makin cepat?</span>
        <span className={cx('inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[12px] font-bold', tren.arah === 'mempercepat' ? 'bg-ink text-surface' : 'bg-surface-2 text-ink')}>
          <Ikon size={13} weight="bold" aria-hidden="true" />
          {LABEL_ARAH[tren.arah]}
        </span>
      </div>
      <div className="mt-2 space-y-1.5" aria-label="Kecepatan turun di awal dan di akhir periode">
        {baris.map(([label, v, baru]) => (
          <div key={label} className="grid grid-cols-[66px_minmax(0,1fr)_auto] items-center gap-2">
            <span className="tnum text-[11.5px] text-ink-3">{label}</span>
            <span className="h-2 overflow-hidden rounded-full bg-surface-2">
              <span className="block h-full rounded-full" style={{ width: `${(Math.max(0, v) / puncak) * 100}%`, background: baru ? 'var(--accent)' : 'var(--ink-3)' }} />
            </span>
            <span className="tnum text-[12px] font-semibold text-ink">{fmt(v, 1)} cm/th</span>
          </div>
        ))}
      </div>
      {pakaiLajuAkhir && <p className="mt-2 text-[12px] text-ink-2">Jadwal di atas memakai kecepatan terbaru.</p>}
    </div>
  )
}

/** Peta mini jaringan air minum di sekitar titik: pipa, jangkauan ±lebarM, dan titik. Skala 100 m. */
function PetaMiniAir({ lngLat, lebarM }: { lngLat: Position; lebarM: number }) {
  const garisAir = useApp((s) => s.garisAir)
  const R = RADIUS_PETA_AIR_M
  const [lon, lat] = lngLat
  const ruas = useMemo(() => ruasDekat(garisAir, [lon, lat], R), [garisAir, lon, lat, R])
  if (!garisAir) return <Skeleton className="aspect-square w-full rounded-[12px]" />
  const U = 200
  const px = (m: number) => (m / (2 * R)) * U
  const xy = ([e, n]: [number, number]) => `${px(e + R).toFixed(1)},${px(R - n).toFixed(1)}`
  const jalur = (jenis: 'transmisi' | 'distribusi') =>
    ruas
      .filter((r) => r.jenis === jenis)
      .map((r) => `M${r.titik.map(xy).join('L')}`)
      .join('')
  return (
    <svg viewBox={`0 0 ${U} ${U}`} className="aspect-square w-full rounded-[12px] bg-surface-2" role="img" aria-label={`Peta mini radius ${R} m: ${ruas.length ? 'pipa air minum di sekitar titik' : 'tidak ada pipa'}`}>
      <circle cx={U / 2} cy={U / 2} r={px(lebarM)} fill="var(--accent)" fillOpacity={0.1} stroke="var(--accent)" strokeDasharray="4 3" strokeWidth={1.2} />
      {(['distribusi', 'transmisi'] as const).map((j) => {
        const d = jalur(j)
        if (!d) return null
        const tebal = j === 'transmisi' ? 4 : 2.4
        return (
          <g key={j} fill="none" strokeLinecap="round" strokeLinejoin="round">
            <path d={d} stroke="var(--surface)" strokeWidth={tebal + 2.4} />
            <path d={d} stroke={WARNA_AIR[j]} strokeWidth={tebal} />
          </g>
        )
      })}
      <circle cx={U / 2} cy={U / 2} r={6.5} fill="var(--ink)" stroke="var(--surface)" strokeWidth={2.5} />
      <g fontSize={13} fill="var(--ink)" fontWeight={700}>
        <rect x={5} y={U - 34} width={px(100) + 12} height={28} rx={5} fill="var(--surface)" fillOpacity={0.92} />
        <line x1={11} x2={11 + px(100)} y1={U - 12} y2={U - 12} stroke="var(--ink)" strokeWidth={2.5} />
        <text x={11} y={U - 18}>
          100 m
        </text>
        <rect x={U - 24} y={5} width={20} height={34} rx={5} fill="var(--surface)" fillOpacity={0.92} />
        <path d={`M${U - 14},10 l-5,10 h10 z`} />
        <text x={U - 14} y={34} textAnchor="middle">
          U
        </text>
      </g>
    </svg>
  )
}

/** Tombol kecil untuk menampilkan satu lapis di peta besar. */
function TombolLihat({ onClick, label = 'Lihat di peta' }: { onClick: () => void; label?: string }) {
  return (
    <button type="button" onClick={onClick} className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-surface-2 px-3 text-[12px] font-semibold text-ink transition-colors hover:bg-line-2">
      <MapTrifold size={14} aria-hidden="true" /> {label}
    </button>
  )
}

const IKON_SARAN = [Prohibit, Drop, UsersThree]
const GAYA_AIR = { ada: 'bg-accent text-accent-ink', belum: 'bg-ink text-surface', kosong: 'bg-surface-2 text-ink-2' } as const
const LABEL_AIR = { ada: 'Ada pipa', belum: 'Belum ada pipa', kosong: 'Data belum terbuka' } as const

/** A3 bergambar: jaringan air di sekitar titik, jenis tanah, dan tiga langkah bersama warga. */
function IkutMenahan({ L }: { L: Laporan }) {
  const lapisGeologi = useApp((s) => s.konteks.geologi)
  const adaGaris = useApp((s) => !!s.grid?.kepala.berkas.airGaris)
  const muatGarisAir = useApp((s) => s.muatGarisAir)
  const tampilkan = useApp((s) => s.tampilkanDiPeta)
  const lngLat = L.selection.lngLat
  const fitur = konteksDi(lapisGeologi, lngLat)
  const air = L.bacaan?.air ?? null
  const status = kalimatAir(air).status
  useEffect(() => {
    if (adaGaris && air) void muatGarisAir()
  }, [adaGaris, air, muatGarisAir])
  return (
    <div className="space-y-2.5 border-t border-line pt-4">
      <div>
        <p className="text-[14px] font-bold text-ink">Ikut menahan penurunan</p>
        <p className="mt-0.5 text-[12.5px] leading-snug text-ink-3">Air tanah yang terus disedot membuat lapisan tanah memadat. Turunnya bisa diperlambat bersama.</p>
      </div>

      <div className="rounded-[14px] border border-line p-3">
        <div className="flex items-center justify-between gap-2">
          <p className="flex items-center gap-2 text-[13.5px] font-bold text-ink">
            <Drop size={17} weight="duotone" className="shrink-0" style={{ color: WARNA_AIR.distribusi }} aria-hidden="true" />
            Air minum perpipaan (PDAM)
          </p>
          <span className={cx('inline-flex shrink-0 rounded-full px-2.5 py-0.5 text-[11.5px] font-bold', GAYA_AIR[status])}>{LABEL_AIR[status]}</span>
        </div>
        {air ? (
          <div className="mt-2.5 grid grid-cols-[minmax(0,118px)_minmax(0,1fr)] items-center gap-3">
            {adaGaris ? <PetaMiniAir lngLat={lngLat} lebarM={air.lebarM} /> : <span />}
            <div className="min-w-0 space-y-2">
              <p className="text-[12.5px] leading-snug text-ink-2">
                {air.ada ? `Ada pipa dalam ±${fmt(air.lebarM)} m dari titik` : `Belum ada pipa dalam ±${fmt(air.lebarM)} m dari titik`}, menurut peta rencana RDTR.
              </p>
              <ul className="space-y-1 text-[11.5px] text-ink-2">
                <li className="flex items-center gap-1.5">
                  <span aria-hidden="true" className="h-1 w-4 rounded-full" style={{ background: WARNA_AIR.transmisi }} /> pipa utama
                </li>
                <li className="flex items-center gap-1.5">
                  <span aria-hidden="true" className="h-[2.5px] w-4 rounded-full" style={{ background: WARNA_AIR.distribusi }} /> pipa pembagi
                </li>
                <li className="flex items-center gap-1.5">
                  <span aria-hidden="true" className="size-2.5 rounded-full border border-dashed border-accent" /> jangkauan ±{fmt(air.lebarM)} m
                </li>
              </ul>
              <TombolLihat onClick={() => tampilkan('air')} label="Lihat jaringan di peta" />
            </div>
          </div>
        ) : (
          <p className="mt-1.5 text-[12.5px] leading-snug text-ink-2">Peta jaringan untuk wilayah ini belum terbuka. Tanyakan ke PDAM setempat.</p>
        )}
      </div>

      {fitur && (
        <div className="flex items-center justify-between gap-3 rounded-[14px] border border-line p-3">
          <p className="flex min-w-0 items-center gap-2 text-[13px] text-ink-2">
            <Mountains size={17} weight="duotone" className="shrink-0 text-accent" aria-hidden="true" />
            <span className="min-w-0">
              Tanah di titik ini: <strong className="text-ink">{fitur.nama}</strong>
            </span>
          </p>
          <TombolLihat onClick={() => tampilkan('geologi')} />
        </div>
      )}

      <div className="grid grid-cols-3 gap-2" aria-label="Yang bisa dilakukan bersama warga sekitar">
        {SARAN_SINGKAT.map((s, i) => {
          const Ikon = IKON_SARAN[i] ?? Drop
          return (
            <div key={s} className="flex flex-col items-center gap-1.5 rounded-[14px] bg-surface-2 px-2 py-3 text-center">
              <Ikon size={20} weight="duotone" className="text-accent" aria-hidden="true" />
              <span className="text-[11.5px] font-semibold leading-tight text-ink">{s}</span>
            </div>
          )
        })}
      </div>
    </div>
  )
}

/** Penutup: rincian ada di PDF. */
function RincianDiPdf({ L, lengkap }: { L: Laporan; lengkap: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-[14px] bg-surface-2 px-3 py-2.5">
      <p className="text-[12px] leading-snug text-ink-2">
        {lengkap ? 'Cara menghitung, kapan meninggikan, penyebab, dan pertanyaan untuk pengembang ada di PDF.' : 'Saran lengkap ada di PDF.'}
      </p>
      <button
        type="button"
        onClick={L.unduh}
        disabled={L.sibuk}
        className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-[10px] bg-surface px-3 text-[12.5px] font-bold text-ink ring-1 ring-line-2 transition-colors hover:bg-line disabled:opacity-50"
      >
        {L.sibuk ? <CircleNotch size={15} className="animate-spin" /> : <DownloadSimple size={15} weight="bold" />} PDF
      </button>
    </div>
  )
}

export function IsiRencanaAdaptasi({ L }: { L: Laporan }) {
  const ra = useRencanaAdaptasi(L)
  const { k, kategori, titik, tenor, memuatDeret, gagalDeret } = L
  if (!k || !kategori) return null
  const di = titik ? 'di titik ini' : 'di kawasan ini'

  if (!ra) {
    return (
      <div className="space-y-4">
        <p className="text-[14px] leading-snug text-ink">Data satelit {di} belum memadai, jadi rencana adaptasi tidak dihitung.</p>
        <IkutMenahan L={L} />
        <RincianDiPdf L={L} lengkap={false} />
      </div>
    )
  }
  const { r, tren, lengkap } = ra
  const tandaTren = <TrenSingkat tren={tren} memuat={memuatDeret} gagal={gagalDeret} titik={titik} pakaiLajuAkhir={lengkap && r.pakaiLajuAkhir} />

  if (!lengkap) {
    return (
      <div className="space-y-4">
        <p className="text-[14px] leading-snug text-ink">{kalimatRingkas(r, tenor, titik)}</p>
        {tandaTren}
        <IkutMenahan L={L} />
        <RincianDiPdf L={L} lengkap={false} />
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {r.kali > 0 && r.selangTahun != null ? (
        <>
          <div className="grid grid-cols-3 gap-2">
            <Angka nilai={`±${fmt(Math.round(r.turun))} cm`} label={`turun dalam ${tenor} tahun`} />
            <Angka nilai={`${r.kali} kali`} label="rumah ditinggikan" sorot />
            {r.kali === 1 ? (
              <Angka nilai={`tahun ke-${Math.max(1, Math.round(r.selangTahun))}`} label="kira-kira kapan" />
            ) : (
              <Angka nilai={jarakPendek(r.selangTahun)} label="sekali tinggikan" />
            )}
          </div>
          <GarisWaktu r={r} tenor={tenor} />
        </>
      ) : (
        <p className="text-[14px] leading-snug text-ink">{kalimatAdaptasi(r, titik)}</p>
      )}

      <IsianTinggi />
      {r.kali > 0 && <PerkiraanBiaya r={r} tenor={tenor} />}
      {tandaTren}
      <IkutMenahan L={L} />
      <RincianDiPdf L={L} lengkap />
    </div>
  )
}
