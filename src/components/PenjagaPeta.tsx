// Penjaga peta: bila peta gagal dibuat (mis. peramban atau HP lama tanpa WebGL2), hanya area peta yang diganti
// keterangan. Pencarian, lokasi contoh, laporan, Dashboard, dan halaman lain tetap jalan, bukan layar kosong.
import { Component, type ReactNode } from 'react'

export default class PenjagaPeta extends Component<{ children: ReactNode }, { gagal: boolean }> {
  state = { gagal: false }

  static getDerivedStateFromError() {
    return { gagal: true }
  }

  componentDidCatch(e: unknown) {
    console.warn('Peta tidak bisa ditampilkan di perangkat ini; bagian lain aplikasi tetap jalan.', e)
  }

  render() {
    if (!this.state.gagal) return this.props.children
    return (
      <div role="status" className="absolute inset-0 flex items-start justify-center bg-bg px-6 pt-[calc(150px+var(--geser-atas))] lg:items-center lg:pt-0">
        <div className="max-w-sm text-center">
          <p className="text-[15px] font-semibold text-ink">Peta tidak bisa ditampilkan di perangkat ini</p>
          <p className="mt-2 text-[13px] leading-relaxed text-ink-2">
            Biasanya karena peramban belum mendukung WebGL2 yang dipakai peta. Laporan tetap bisa dibuka: cari alamat atau kelurahan di kotak pencarian, atau pilih lokasi contoh.
            Untuk melihat peta, buka situs ini di Chrome atau Safari versi terbaru.
          </p>
        </div>
      </div>
    )
  }
}
