// Panel ukur luas rumah di atas peta (isian luas lantai Rencana Adaptasi).
// Ketukan pertama di atap mengambil bentuk bangunan dari peta dasar (OpenStreetMap). Bila tidak ada,
// atau bentuknya tidak pas, pengguna mengetuk sudut-sudut rumah satu per satu.
import { ArrowCounterClockwise, Check, PencilSimple, Ruler, X } from '@phosphor-icons/react'
import { ADAPTASI_LUAS_BATAS } from '../lib/config'
import { fmt } from '../lib/format'
import { useApp } from '../lib/store'
import { berpotongan, luasM2, sisiM } from '../lib/ukur'
import { Button, cx } from '../ui/primitives'

export default function PanelUkur() {
  const ukur = useApp((s) => s.ukur)
  const setTitik = useApp((s) => s.setTitikUkur)
  const gambarSendiri = useApp((s) => s.gambarSendiri)
  const selesai = useApp((s) => s.selesaiUkur)
  if (!ukur) return null
  const { titik, dariBangunan, manual } = ukur
  const luas = luasM2(titik)
  const keliling = sisiM(titik).reduce((a, b) => a + b, 0)
  const silang = berpotongan(titik)
  const { min, max } = ADAPTASI_LUAS_BATAS
  const diLuarBatas = titik.length >= 3 && !silang && (luas < min || luas > max)
  const sah = titik.length >= 3 && !silang && !diLuarBatas

  let petunjuk: string
  if (!titik.length) {
    petunjuk = manual ? 'Ketuk sudut-sudut rumah satu per satu, berurutan mengelilingi atap.' : 'Ketuk atap rumah Anda. Bila bentuknya tidak muncul, ketuk sudut-sudut rumah satu per satu.'
  } else if (dariBangunan) {
    petunjuk = 'Bentuk diambil dari peta bangunan OpenStreetMap. Tidak pas? Pilih Gambar ulang.'
  } else if (titik.length < 3) {
    petunjuk = `Ketuk sudut berikutnya. Paling sedikit 3 sudut (baru ${titik.length}).`
  } else {
    petunjuk = 'Ketuk sudut berikutnya bila ada, atau pakai luas ini.'
  }

  const tombolKecil = 'inline-flex h-9 items-center gap-1.5 rounded-[10px] px-2.5 text-[12.5px] font-semibold text-ink-2 transition-colors hover:bg-surface-2 hover:text-ink disabled:opacity-40'
  return (
    <section
      role="dialog"
      aria-label="Ukur luas rumah"
      className="pa-enter absolute inset-x-3 top-[calc(76px+var(--geser-atas))] z-[35] rounded-[18px] border border-line bg-surface p-3 shadow-pop lg:inset-x-auto lg:left-[440px] lg:top-[88px] lg:w-[372px] lg:p-3.5"
    >
      <div className="flex items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-[11px] bg-surface-2 text-accent">
          <Ruler size={19} weight="duotone" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[14px] font-bold text-ink">Ukur luas rumah</p>
          <p className="mt-0.5 text-[12.5px] leading-snug text-ink-2" aria-live="polite">
            {petunjuk}
          </p>
        </div>
        <button type="button" onClick={() => selesai(false)} aria-label="Batal mengukur" className="grid size-8 shrink-0 place-items-center rounded-full bg-surface-2 text-ink-2 hover:bg-line-2">
          <X size={14} weight="bold" />
        </button>
      </div>

      <div className="mt-2.5 flex items-end justify-between gap-3 rounded-[14px] bg-surface-2 px-3 py-2.5">
        <div>
          <div className="tnum text-[26px] font-bold leading-none tracking-tight text-ink">{titik.length >= 3 && !silang ? `${fmt(Math.round(luas))} m²` : '-'}</div>
          <div className="mt-1 text-[11.5px] text-ink-3">{titik.length >= 3 ? `keliling ${fmt(keliling, 1)} m · ${titik.length} sudut` : 'luas lantai dasar, dilihat dari atas'}</div>
        </div>
        <Button varian="accent" ukuran="sm" disabled={!sah} onClick={() => selesai(true)} ikon={<Check size={15} weight="bold" />}>
          {sah ? `Pakai ${fmt(Math.round(luas))} m²` : 'Pakai luas'}
        </Button>
      </div>
      {(silang || diLuarBatas) && (
        <p role="alert" className="mt-2 text-[12px] font-semibold text-ink">
          {silang ? 'Garis tepinya saling silang. Urungkan sudut terakhir, lalu ketuk sudut berurutan.' : `Luas di luar ${min} sampai ${max} m². Periksa lagi bentuknya.`}
        </p>
      )}

      <div className="mt-2 flex flex-wrap items-center gap-1">
        <button type="button" className={tombolKecil} disabled={!titik.length || dariBangunan} onClick={() => setTitik(titik.slice(0, -1))}>
          <ArrowCounterClockwise size={15} aria-hidden="true" /> Urungkan
        </button>
        <button type="button" className={cx(tombolKecil, manual && !titik.length && 'bg-surface-2 text-ink')} onClick={gambarSendiri}>
          <PencilSimple size={15} aria-hidden="true" /> {titik.length ? 'Gambar ulang' : 'Gambar sendiri'}
        </button>
      </div>
      <p className="mt-1.5 hidden text-[11px] leading-snug text-ink-3 lg:block">Rumah bertingkat: yang ditinggikan lantai dasarnya, jadi luas atap dari atas sudah cukup.</p>
    </section>
  )
}
