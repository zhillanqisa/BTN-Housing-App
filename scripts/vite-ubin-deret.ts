/// <reference types="node" />
// Plugin Vite: potong file deret tiap wilayah menjadi ubin kecil (format di src/lib/ubinDeret.ts).
// - build: tulis <outDir>/data/<wilayah>-grid-deret/indeks.json dan <kolom>-<baris>.bin
// - server pengembangan: layani alamat yang sama langsung dari public/data, tanpa menulis file
// Sumber kebenaran tetap satu: public/data/*-grid-deret.bin. File penuh itu ikut terbit sebagai cadangan.
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { endianness } from 'node:os'
import { join, resolve } from 'node:path'
import type { Plugin } from 'vite'
import { folderUbin, potongDeret, UKURAN_UBIN, type IndeksUbin } from '../src/lib/ubinDeret.ts'

interface HasilUbin {
  folder: string
  indeks: IndeksUbin
  ubin: Map<string, Int16Array>
}

function bacaInt16(f: string): Int16Array {
  const b = readFileSync(f)
  return new Int16Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength))
}

const keBuffer = (a: Int16Array) => Buffer.from(a.buffer, a.byteOffset, a.byteLength)

/** Potong deret satu wilayah. null bila kepala tidak punya deret. Galat bila ukuran file tidak cocok. */
function potongWilayah(dirData: string, namaKepala: string): HasilUbin | null {
  // file biner dibaca dan ditulis apa adanya: urutan byte mesin harus little-endian seperti file sumber
  if (endianness() !== 'LE') throw new Error('Ubin deret: mesin build harus little-endian.')
  const k = JSON.parse(readFileSync(join(dirData, namaKepala), 'utf8')) as {
    nx: number
    ny: number
    nodata: number
    luar: number
    epoch: number[]
    berkas?: { laju?: string; deret?: string }
  }
  const { nx, ny, nodata, luar, epoch, berkas } = k
  if (!berkas?.deret || !berkas.laju || !Array.isArray(epoch)) return null
  const laju = bacaInt16(join(dirData, berkas.laju))
  const deret = bacaInt16(join(dirData, berkas.deret))
  const nE = epoch.length
  // urutan piksel valid sama dengan susunGrid di src/lib/grid.ts
  const posisi = new Int32Array(nx * ny).fill(-1)
  let nValid = 0
  for (let i = 0; i < nx * ny; i++) {
    const v = laju[i]
    if (v !== nodata && v !== luar) posisi[i] = nValid++
  }
  if (laju.length !== nx * ny || deret.length !== nValid * nE) throw new Error(`Ubin deret: ukuran ${berkas.deret} tidak cocok dengan ${berkas.laju}.`)
  const ubin = potongDeret(nx, ny, UKURAN_UBIN, nE, posisi, deret)
  return { folder: folderUbin(berkas.deret), indeks: { versi: 1, ukuran: UKURAN_UBIN, nx, ny, nE, nValid, jumlah: ubin.size }, ubin }
}

const kepalaGrid = (dirData: string) => readdirSync(dirData).filter((n) => n.endsWith('-grid.json'))

export default function ubinDeret(): Plugin {
  let publik = ''
  let keluar = ''
  let perintah: 'build' | 'serve' = 'serve'
  // server pengembangan: hasil potong disimpan sampai file kepalanya berubah
  const simpanan = new Map<string, { cap: number; hasil: HasilUbin }>()

  function cariDev(folder: string): HasilUbin | null {
    const dirData = join(publik, 'data')
    for (const f of kepalaGrid(dirData)) {
      const cap = statSync(join(dirData, f)).mtimeMs
      const lama = simpanan.get(f)
      const hasil = lama && lama.cap === cap ? lama.hasil : potongWilayah(dirData, f)
      if (!hasil) continue
      simpanan.set(f, { cap, hasil })
      if (hasil.folder === folder) return hasil
    }
    return null
  }

  return {
    name: 'subten-ubin-deret',
    configResolved(c) {
      publik = c.publicDir
      keluar = resolve(c.root, c.build.outDir)
      perintah = c.command
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const m = /\/data\/([\w.-]+)\/(indeks\.json|\d+-\d+\.bin)$/.exec((req.url ?? '').split('?')[0]!)
        if (!m) return next()
        const h = cariDev(m[1]!)
        if (!h) return next()
        if (m[2] === 'indeks.json') {
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify(h.indeks))
          return
        }
        const isi = h.ubin.get(m[2]!.replace(/\.bin$/, ''))
        if (!isi) {
          res.statusCode = 404
          res.end()
          return
        }
        res.setHeader('Content-Type', 'application/octet-stream')
        res.end(keBuffer(isi))
      })
    },
    closeBundle() {
      if (perintah !== 'build') return
      const dirData = join(publik, 'data')
      for (const f of kepalaGrid(dirData)) {
        const h = potongWilayah(dirData, f)
        if (!h) continue
        const dir = join(keluar, 'data', h.folder)
        mkdirSync(dir, { recursive: true })
        writeFileSync(join(dir, 'indeks.json'), JSON.stringify(h.indeks))
        for (const [kunci, isi] of h.ubin) writeFileSync(join(dir, `${kunci}.bin`), keBuffer(isi))
      }
    },
  }
}
