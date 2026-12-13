// Ringkasan lintas wilayah untuk Dashboard: satu baris angka per wilayah, dihitung dari file yang
// dibaca aplikasi (public/data/<wilayah>-kawasan.geojson dan <wilayah>-grid.*).
// Jalankan setelah pipeline/06_ekspor.py untuk wilayah mana pun: node scripts/ringkasan-wilayah.mjs
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const DATA = join(import.meta.dirname, '..', 'public', 'data')
const WILAYAH = ['semarang', 'jakarta', 'pekalongan', 'demak']
const AMBANG = [2, 4]
// Sama dengan PAROH_TRIWULAN dan TREN_AMBANG_CM di src/lib/config.ts (dicek tes src/lib/adaptasi.test.ts).
// Logika uji mundur sama dengan pantau-ambles-olah/analisis-juri.js.
const PAROH_TRIWULAN = 14
const AMBANG_TREN_CM = 1
const LAJU_TINGGI = 4
// Zona rumah tinggal di peta pola ruang: Perumahan (RDTR dan RTRW kota), atau Kawasan Permukiman (RTRW provinsi).
const KODE_HUNIAN = ['32103000', '32100000']

function persentil(urut, p) {
  if (!urut.length) return null
  const i = Math.min(urut.length - 1, Math.max(0, Math.round((p / 100) * (urut.length - 1))))
  return urut[i]
}

const bulat = (v, d = 1) => (v == null || !Number.isFinite(v) ? null : Number(v.toFixed(d)))

function median(v) {
  if (!v.length) return null
  const s = Float64Array.from(v).sort()
  const t = s.length >> 1
  return s.length % 2 ? s[t] : (s[t - 1] + s[t]) / 2
}

/** Garis lurus kuadrat terkecil pada t[dari..sampai). */
function garis(t, y, dari, sampai) {
  const n = sampai - dari
  let st = 0
  let sy = 0
  for (let i = dari; i < sampai; i++) {
    st += t[i]
    sy += y[i]
  }
  const mt = st / n
  const my = sy / n
  let atas = 0
  let bawah = 0
  for (let i = dari; i < sampai; i++) {
    atas += (t[i] - mt) * (y[i] - my)
    bawah += (t[i] - mt) ** 2
  }
  const b = atas / bawah
  return { a: my - b * mt, b }
}

/** Zona rumah tinggal dari metadata.statistik lapis pola ruang (RDTR lebih dulu, lalu RTRW). */
function zonaHunian(id, kmPiksel) {
  for (const lapis of ['rdtr', 'rtrw']) {
    const f = join(DATA, `${id}-konteks-${lapis}.geojson`)
    if (!existsSync(f)) continue
    const meta = JSON.parse(readFileSync(f, 'utf8')).metadata ?? {}
    const z = (meta.statistik ?? []).find((s) => KODE_HUNIAN.includes(s.kode) && s.nPiksel > 0 && typeof s.porsiTinggi === 'number')
    if (!z) continue
    // nTinggi = jumlah tepat piksel yang turun minimal 4 cm/tahun. Data lama tanpa nTinggi memakai porsiTinggi,
    // yang sudah dibulatkan dua desimal (di Semarang luasnya jadi kurang sekitar 0,5 km2).
    const nTinggi = typeof z.nTinggi === 'number' ? z.nTinggi : z.porsiTinggi * z.nPiksel
    return {
      nama: z.nama,
      lapis,
      sumber: meta.judul ?? null,
      skala: meta.skala ?? null,
      pikselTerukur: z.nPiksel,
      cakupan: bulat(z.cakupan, 2),
      // bagian piksel terukur di zona ini yang turun minimal 4 cm/tahun (ditulis pipeline/07_konteks.py)
      persenTinggi: bulat((100 * nTinggi) / z.nPiksel, 0),
      luasMin4Km2: bulat(nTinggi * kmPiksel),
    }
  }
  return null
}

/** Piksel yang turun minimal LAJU_TINGGI di dalam dan di luar jangkauan jaringan air minum (menurut RDTR). */
function airPerpipaan(g, laju, kmPiksel) {
  const nama = g.berkas.air
  if (!nama || !existsSync(join(DATA, nama))) return null
  const air = readFileSync(join(DATA, nama))
  if (air.length !== laju.length) return null
  let n = 0
  let dalam = 0
  for (let i = 0; i < laju.length; i++) {
    const v = laju[i]
    if (v === g.nodata || v === g.luar || v * g.skalaLaju < LAJU_TINGGI) continue
    n++
    if (air[i] === 1) dalam++
  }
  if (!n) return null
  return {
    tanpaMin4Km2: bulat((n - dalam) * kmPiksel),
    persenDalamJaringan: bulat((100 * dalam) / n, 0),
    sumber: g.air?.judul ?? null,
  }
}

/** Uji mundur untuk piksel yang turun minimal LAJU_TINGGI: garis dari paruh awal dipakai menebak epoch terakhir. */
function ujiMundur(g, laju, deret) {
  const E = g.epoch
  const nE = E.length
  const p = Math.min(PAROH_TRIWULAN, Math.floor(nE / 2))
  if (p < 4) return null
  const awal = []
  const akhir = []
  const galat = []
  const galatRel = []
  const turunSetelah = []
  let melambat = 0
  let tetap = 0
  let mempercepat = 0
  let lebihBesar = 0
  const y = new Float64Array(nE)
  let k = 0
  for (const v of laju) {
    if (v === g.nodata || v === g.luar) continue
    const o = k * nE
    k++
    if (v * g.skalaLaju < LAJU_TINGGI) continue
    for (let e = 0; e < nE; e++) y[e] = -deret[o + e] * g.skalaDeret // positif = turun (cm)
    const fA = garis(E, y, 0, p)
    const fB = garis(E, y, nE - p, nE)
    awal.push(fA.b)
    akhir.push(fB.b)
    const d = fB.b - fA.b
    if (d < -AMBANG_TREN_CM) melambat++
    else if (d > AMBANG_TREN_CM) mempercepat++
    else tetap++
    const tebak = fA.a + fA.b * E[nE - 1]
    const ukur = y[nE - 1]
    const turun = ukur - (fA.a + fA.b * E[p - 1])
    galat.push(tebak - ukur)
    turunSetelah.push(turun)
    if (turun > 1) galatRel.push(Math.abs(tebak - ukur) / turun)
    if (tebak > ukur) lebihBesar++
  }
  const n = awal.length
  if (!n) return null
  const persen = (x) => bulat((100 * x) / n, 0)
  return {
    pikselDiuji: n,
    persenTetap: persen(tetap),
    persenMelambat: persen(melambat),
    persenMempercepat: persen(mempercepat),
    lajuAwalMedian: bulat(median(awal), 2),
    lajuAkhirMedian: bulat(median(akhir), 2),
    galatMedianCm: bulat(median(galat)),
    galatAbsMedianCm: bulat(median(galat.map(Math.abs))),
    galatRelatifMedian: bulat(median(galatRel), 2),
    turunSetelahMedianCm: bulat(median(turunSetelah)),
    persenTebakanLebihBesar: persen(lebihBesar),
    periodeAwal: [E[0], E[p - 1]],
    periodeAkhir: [E[nE - p], E[nE - 1]],
  }
}

function ringkas(id) {
  const fKawasan = join(DATA, `${id}-kawasan.geojson`)
  if (!existsSync(fKawasan)) return null
  const kawasan = JSON.parse(readFileSync(fKawasan, 'utf8'))
  const meta = kawasan.metadata ?? {}
  if (meta.judul === 'Belum diolah') return { id, status: 'belum' }

  const fitur = kawasan.features.map((f) => f.properties)
  const memadai = fitur.filter((p) => p.memadai && typeof p.laju === 'number')
  const tercepat = [...memadai]
    .sort((a, b) => b.laju - a.laju)
    .slice(0, 3)
    .map((p) => ({ nama: p.nama, kecamatan: p.kecamatan, laju: bulat(p.laju) }))

  const hasil = {
    id,
    status: 'olahan',
    nama: meta.wilayah ?? id,
    periode: meta.periode ?? null,
    lulusGerbang: meta.proses?.validasi?.lulus ?? null,
    nKelurahan: fitur.length,
    nKelurahanMemadai: memadai.length,
    nKelurahanTinggi: memadai.filter((p) => p.laju >= 4).length,
    tercepat,
  }

  const fGrid = join(DATA, `${id}-grid.json`)
  if (existsSync(fGrid)) {
    const g = JSON.parse(readFileSync(fGrid, 'utf8'))
    const buf = readFileSync(join(DATA, g.berkas.laju))
    const laju = new Int16Array(buf.buffer, buf.byteOffset, buf.byteLength / 2)
    const nilai = []
    let dalam = 0
    for (const v of laju) {
      if (v === g.luar) continue
      dalam++
      if (v !== g.nodata) nilai.push(v * g.skalaLaju)
    }
    nilai.sort((a, b) => a - b)
    const kmPiksel = (g.ukuranSelM / 1000) ** 2
    hasil.piksel = {
      dalamWilayah: dalam,
      terukur: nilai.length,
      persenTerukur: bulat((100 * nilai.length) / Math.max(1, dalam), 0),
      median: bulat(persentil(nilai, 50), 2),
      p95: bulat(persentil(nilai, 95)),
      maks: bulat(nilai.at(-1) ?? null),
      // luas wilayah yang turun minimal sekian cm/tahun, dari jumlah piksel terukur
      luasKm2: Object.fromEntries(AMBANG.map((a) => [`min${a}`, bulat(nilai.filter((v) => v >= a).length * kmPiksel)])),
    }
    // Paparan & air tanah (kartu Dashboard): zona rumah tinggal yang turun cepat, uji mundur garis lurus, dan
    // blok ambles cepat tanpa jaringan air perpipaan (bila wilayah punya lapis air dari pipeline/07d_air_minum.py).
    const fDeret = join(DATA, g.berkas.deret)
    let uji = null
    if (existsSync(fDeret)) {
      const bd = readFileSync(fDeret)
      uji = ujiMundur(g, laju, new Int16Array(bd.buffer, bd.byteOffset, bd.byteLength / 2))
    }
    hasil.paparan = { zonaHunian: zonaHunian(id, kmPiksel), ujiMundur: uji, air: airPerpipaan(g, laju, kmPiksel) }
  }
  return hasil
}

const wilayah = WILAYAH.map(ringkas).filter(Boolean)
const keluar = { dibuat: new Date().toISOString().slice(0, 10), ambangCm: AMBANG, parohTriwulan: PAROH_TRIWULAN, ambangTrenCm: AMBANG_TREN_CM, wilayah }
writeFileSync(join(DATA, 'ringkasan-wilayah.json'), JSON.stringify(keluar, null, 1) + '\n')
for (const w of wilayah) {
  if (w.status !== 'olahan') console.log(`${w.id}: belum diolah`)
  else {
    console.log(`${w.id}: ${w.nKelurahan} kelurahan, ${w.nKelurahanTinggi} tinggi, terukur ${w.piksel?.persenTerukur}%, >=4 cm/th ${w.piksel?.luasKm2.min4} km2, maks ${w.piksel?.maks}`)
    const z = w.paparan?.zonaHunian
    const u = w.paparan?.ujiMundur
    if (z) console.log(`  ${z.nama} (${z.lapis}) >=4 cm/th: ${z.luasMin4Km2} km2 (${z.persenTinggi}% dari zona terukur)`)
    const a = w.paparan?.air
    if (a) console.log(`  air: ${a.persenDalamJaringan}% piksel >=4 cm/th dalam jangkauan jaringan, tanpa jaringan ${a.tanpaMin4Km2} km2`)
    if (u) console.log(`  uji mundur ${u.pikselDiuji} piksel: tetap ${u.persenTetap}%, melambat ${u.persenMelambat}%, makin cepat ${u.persenMempercepat}%, meleset median ${u.galatAbsMedianCm} cm dari ${u.turunSetelahMedianCm} cm (${Math.round(100 * u.galatRelatifMedian)}%), tebakan lebih besar ${u.persenTebakanLebihBesar}%`)
  }
}
