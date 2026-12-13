// Kartu Dashboard "Paparan & air tanah" (Rencana Adaptasi Tenor, komponen B) untuk bank, pemda, dan PDAM:
// lahan rumah tinggal yang turun cepat, uji mundur perkiraan garis lurus, dan blok ambles cepat tanpa air
// perpipaan. Angka dari public/data/ringkasan-wilayah.json (scripts/ringkasan-wilayah.mjs).
import type { ReactNode } from 'react'
// kalimatUji dan useRingkasan ada di lib/ringkasan.ts supaya berkas ini hanya mengekspor komponen
import { fmt } from '../lib/format'
import { kalimatUji, useRingkasan, type BarisRingkasan, type UjiMundur, type ZonaHunian } from '../lib/ringkasan'
import { useApp } from '../lib/store'
import { wilayahById } from '../lib/wilayah'
import { Card, cx, JudulBagian, Skeleton } from '../ui/primitives'

function Blok({ judul, children }: { judul: string; children: ReactNode }) {
  return (
    <div className="border-t border-line pt-3">
      <div className="text-[11.5px] font-bold uppercase tracking-[0.06em] text-ink-3">{judul}</div>
      <div className="mt-1.5">{children}</div>
    </div>
  )
}

function Zona({ z }: { z: ZonaHunian }) {
  const luas = z.luasMin4Km2 ?? 0
  const persen = z.persenTinggi ?? 0
  return (
    <>
      <div className="flex items-baseline gap-1.5">
        <span className="tnum text-[26px] font-bold leading-none tracking-tight text-ink">{luas < 0.05 ? '≈ 0' : fmt(luas, 1)}</span>
        <span className="text-[12.5px] font-medium text-ink-3">km²</span>
      </div>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface-2" aria-hidden="true">
        <div className="h-full rounded-full bg-accent" style={{ width: `${Math.min(100, persen)}%` }} />
      </div>
      <p className="mt-1.5 text-[12.5px] leading-snug text-ink-2">
        {/* luas kecil yang persennya terbulatkan ke 0 ditulis "kurang dari 1%", bukan "0%" */}
        {persen === 0 && luas >= 0.05 ? 'Kurang dari 1%' : `${fmt(persen)}%`} dari zona {z.nama.toLowerCase()} yang terukur turun minimal 4 cm/tahun.
      </p>
    </>
  )
}

const WARNA_ARAH = { tetap: 'var(--ink-3)', melambat: 'var(--accent)', cepat: 'var(--ink)' }

function Uji({ u }: { u: UjiMundur }) {
  const bagian: [keyof typeof WARNA_ARAH, string, number][] = [
    ['tetap', 'laju tetap', u.persenTetap ?? 0],
    ['melambat', 'melambat', u.persenMelambat ?? 0],
    ['cepat', 'makin cepat', u.persenMempercepat ?? 0],
  ]
  return (
    <>
      <div className="flex h-2.5 overflow-hidden rounded-full bg-surface-2" role="img" aria-label={bagian.map(([, l, p]) => `${p}% ${l}`).join(', ')}>
        {bagian.map(([k, , p]) => (p > 0 ? <span key={k} style={{ width: `${p}%`, background: WARNA_ARAH[k] }} /> : null))}
      </div>
      <ul className="tnum mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[12px] text-ink-2">
        {bagian.map(([k, l, p]) => (
          <li key={k} className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="size-2 rounded-full" style={{ background: WARNA_ARAH[k] }} />
            {fmt(p)}% {l}
          </li>
        ))}
      </ul>
      <p className="mt-1.5 text-[12.5px] leading-snug text-ink-2">{kalimatUji(u)}</p>
    </>
  )
}

function KartuPaparan({ w, aktif }: { w: BarisRingkasan; aktif: boolean }) {
  const p = w.paparan!
  const nama = w.nama ?? wilayahById(w.id)?.nama ?? w.id
  return (
    // baris subgrid: judul dan ketiga blok sejajar antarkartu walau panjang teksnya berbeda
    <Card className={cx('row-span-4 grid grid-rows-subgrid p-4', aktif && 'border-ink')}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[15px] font-bold text-ink">{nama}</span>
        {aktif && <span className="rounded-full bg-ink px-2 py-0.5 text-[11px] font-semibold text-surface">Dibuka</span>}
      </div>
      <Blok judul="Zona rumah tinggal turun ≥ 4 cm/th">
        {p.zonaHunian ? <Zona z={p.zonaHunian} /> : <p className="text-[12.5px] text-ink-3">Peta pola ruang belum tersedia.</p>}
      </Blok>
      <Blok judul="Uji perkiraan garis lurus">{p.ujiMundur ? <Uji u={p.ujiMundur} /> : <p className="text-[12.5px] text-ink-3">Deret waktu belum tersedia.</p>}</Blok>
      <Blok judul="Ambles cepat tanpa air perpipaan">
        {p.air && p.air.tanpaMin4Km2 != null ? (
          <>
            <div className="flex items-baseline gap-1.5">
              <span className="tnum text-[22px] font-bold leading-none tracking-tight text-ink">{fmt(p.air.tanpaMin4Km2, 1)}</span>
              <span className="text-[12.5px] font-medium text-ink-3">km² menurut RDTR</span>
            </div>
            {p.air.persenDalamJaringan != null && (
              <p className="mt-1.5 text-[12.5px] leading-snug text-ink-2">{fmt(100 - p.air.persenDalamJaringan)}% blok ambles cepat belum terjangkau jaringan dalam ±120 m.</p>
            )}
          </>
        ) : (
          <p className="text-[12.5px] leading-snug text-ink-3">Data jaringan air belum tersedia terbuka.</p>
        )}
      </Blok>
    </Card>
  )
}

export default function PaparanAirTanah() {
  const data = useRingkasan()
  const wilayah = useApp((s) => s.wilayah)
  if (data === null) return null
  const baris = (data ?? []).filter((w) => w.status === 'olahan' && w.paparan)
  if (data && !baris.length) return null
  // zona hunian selain "Perumahan" (mis. Kawasan Permukiman RTRW provinsi) disebut di catatan
  const zonaLain = baris.flatMap((w) => {
    const z = w.paparan?.zonaHunian
    return z && z.nama !== 'Perumahan' ? [` ${w.nama ?? w.id} memakai ${z.nama} dari ${z.sumber ?? 'RTRW'}${z.skala ? `, skala ${z.skala}` : ''}.`] : []
  })

  return (
    <section aria-label="Paparan dan air tanah" className="mt-8">
      <JudulBagian>Paparan & air tanah</JudulBagian>
      <p className="mt-1 max-w-[72ch] text-[13.5px] leading-relaxed text-ink-2">
        Untuk bank, pemda, dan PDAM: berapa lahan rumah tinggal yang turun cepat, seberapa tepat perkiraan garis lurus bila diuji dengan data sendiri, dan di mana air perpipaan
        belum menjangkau.
      </p>
      {data === undefined ? (
        <Skeleton className="mt-3 h-64 w-full" />
      ) : (
        <div className="mt-3 grid gap-x-3 gap-y-3 sm:grid-cols-2 lg:grid-cols-4">
          {baris.map((w) => (
            <KartuPaparan key={w.id} w={w} aktif={w.id === wilayah} />
          ))}
        </div>
      )}
      <ul className="mt-3 max-w-[90ch] list-disc space-y-1 pl-5 text-[12.5px] leading-snug text-ink-3">
        <li>Hanya piksel yang terukur satelit yang dihitung, jadi luasnya batas bawah.</li>
        <li>
          Zona dari peta rencana pola ruang (RTRW atau RDTR), bukan guna lahan saat ini.
          {zonaLain.join('')}
        </li>
        <li>
          Uji perkiraan: untuk piksel yang turun minimal 4 cm/tahun, garis lurus dari 14 triwulan pertama ditarik sampai triwulan terakhir, lalu dibandingkan dengan ukuran
          satelit.
        </li>
        {baris.some((w) => w.paparan?.air) && (
          <li>
            Air perpipaan:{' '}
            {baris
              .filter((w) => w.paparan?.air)
              .map((w) => `${w.paparan!.air!.sumber ?? 'RDTR'}`)
              .join('; ')}
            . Peta rencana, jadi ruas di peta bisa belum dibangun. Blok dihitung tanpa jaringan bila tidak ada ruas dalam sekitar 120 m.
          </li>
        )}
        <li>Paparan portofolio BTN (jumlah agunan dan baki debet per kategori) dihitung saat pilot dengan data agunan BTN.</li>
      </ul>
    </section>
  )
}
