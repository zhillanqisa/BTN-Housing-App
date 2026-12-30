// Deret waktu grid dipotong per ubin UKURAN_UBIN x UKURAN_UBIN piksel, supaya aplikasi hanya mengunduh
// ubin di bawah blok titik yang sedang dibaca (lokasi contoh, titik terpilih, banding), bukan seluruh file
// deret (sekitar 1 MB per wilayah). Isinya angka yang sama persis dengan file deret penuh, hanya disusun ulang:
// tiap ubin memuat piksel valid di ubin itu, baris demi baris, masing-masing nE nilai Int16 little-endian.
// Ubin dibuat saat build dan dilayani server pengembangan oleh scripts/vite-ubin-deret.ts.

/** sisi ubin dalam piksel (16 x 80 m = 1,28 km) */
export const UKURAN_UBIN = 16

export interface IndeksUbin {
  versi: 1
  ukuran: number
  nx: number
  ny: number
  nE: number
  nValid: number
  /** jumlah ubin yang berisi piksel valid */
  jumlah: number
}

/** Folder ubin untuk satu file deret: 'semarang-grid-deret.bin' -> 'semarang-grid-deret'. */
export const folderUbin = (berkasDeret: string): string => berkasDeret.replace(/\.bin$/, '')

/** Nama file ubin (tanpa .bin) yang memuat piksel (kolom, baris). */
export const kunciUbin = (col: number, row: number, ukuran: number): string => `${Math.floor(col / ukuran)}-${Math.floor(row / ukuran)}`

/** Urutan tiap piksel valid di dalam ubinnya (sama dengan urutan isi file ubin); -1 untuk piksel tidak valid. */
export function urutanDalamUbin(nx: number, ny: number, ukuran: number, valid: (i: number) => boolean): Int32Array {
  const out = new Int32Array(nx * ny).fill(-1)
  for (let y0 = 0; y0 < ny; y0 += ukuran) {
    for (let x0 = 0; x0 < nx; x0 += ukuran) {
      let k = 0
      for (let r = y0; r < Math.min(ny, y0 + ukuran); r++) {
        for (let c = x0; c < Math.min(nx, x0 + ukuran); c++) {
          const i = r * nx + c
          if (valid(i)) out[i] = k++
        }
      }
    }
  }
  return out
}

/** Jumlah piksel valid di ubin yang memuat piksel (kolom, baris), dari urutanDalamUbin. */
export function isiUbin(lokal: Int32Array, nx: number, ny: number, ukuran: number, col: number, row: number): number {
  const x0 = Math.floor(col / ukuran) * ukuran
  const y0 = Math.floor(row / ukuran) * ukuran
  let n = 0
  for (let r = y0; r < Math.min(ny, y0 + ukuran); r++) {
    for (let c = x0; c < Math.min(nx, x0 + ukuran); c++) if (lokal[r * nx + c]! >= 0) n++
  }
  return n
}

/** Potong deret penuh menjadi ubin. posisi = urutan piksel di file deret penuh (-1 = tidak valid). */
export function potongDeret(nx: number, ny: number, ukuran: number, nE: number, posisi: Int32Array, deret: Int16Array): Map<string, Int16Array> {
  const out = new Map<string, Int16Array>()
  for (let y0 = 0; y0 < ny; y0 += ukuran) {
    for (let x0 = 0; x0 < nx; x0 += ukuran) {
      const urut: number[] = []
      for (let r = y0; r < Math.min(ny, y0 + ukuran); r++) {
        for (let c = x0; c < Math.min(nx, x0 + ukuran); c++) {
          const p = posisi[r * nx + c]!
          if (p >= 0) urut.push(p)
        }
      }
      if (!urut.length) continue
      const isi = new Int16Array(urut.length * nE)
      urut.forEach((p, k) => isi.set(deret.subarray(p * nE, p * nE + nE), k * nE))
      out.set(kunciUbin(x0, y0, ukuran), isi)
    }
  }
  return out
}

const bulatPositif = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v > 0

/** Periksa indeks ubin terhadap kepala grid yang sudah dimuat. null bila tidak cocok (aplikasi memakai file penuh). */
export function validasiIndeksUbin(raw: unknown, harap: { nx: number; ny: number; nE: number; nValid: number }): IndeksUbin | null {
  if (typeof raw !== 'object' || raw === null) return null
  const j = raw as Record<string, unknown>
  if (j.versi !== 1 || !bulatPositif(j.ukuran) || j.ukuran > 256 || !bulatPositif(j.jumlah)) return null
  if (j.nx !== harap.nx || j.ny !== harap.ny || j.nE !== harap.nE || j.nValid !== harap.nValid) return null
  return { versi: 1, ukuran: j.ukuran, nx: harap.nx, ny: harap.ny, nE: harap.nE, nValid: harap.nValid, jumlah: j.jumlah }
}
