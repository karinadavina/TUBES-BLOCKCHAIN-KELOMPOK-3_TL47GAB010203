# Bukti pemeriksaan diagnostik

| ID | Aturan | Masukan | Keluaran aktual | Riwayat | Hasil |
| --- | --- | --- | --- | --- | --- |
| D01 | BR1 | Vendor 2 membaca alokasi Vendor 1 | [BR1] Vendor VND02 tidak berhak membaca alokasi milik VND01 | 2→2 | Sesuai |
| D02 | BR1 | Identitas vendor tanpa atribut vendorId membaca alokasi | [BR1] Identitas vendor tidak memiliki vendorId valid | 2→2 | Sesuai |
| D03 | BR2 | Vendor 1 menerima 601 dari 600 pcs dikirim | [BR2] qtyDiterima (601) melebihi qtyDikirim (600) | 2→2 | Sesuai |
| D04 | BR2 | Vendor 1 mencatat penggunaan 601 dari 600 pcs diterima | [BR2] qtyDigunakan (601) melebihi qtyDiterima (600) | 3→3 | Sesuai |
| D05 | BR3 | Konfirmasi penerimaan sebelum ada pengiriman | [BR3] confirmReceipt tidak dapat dijalankan pada status DIALOKASIKAN (diizinkan: DIKIRIM) | 1→1 | Sesuai |
| D06 | BR3 | Konfirmasi penerimaan untuk kedua kali | [BR3] confirmReceipt tidak dapat dijalankan pada status DITERIMA (diizinkan: DIKIRIM) | 3→3 | Sesuai |
| D07 | BR4 | Pengiriman tambahan 20 pcs tanpa permintaan | [BR4] pengiriman tambahan memerlukan permintaan tambahan yang valid | 4→4 | Sesuai |
| D08 | BR4 | Permintaan tambahan 40 pcs (batas 39 pcs) | [BR4] qty (40) melebihi kekurangan terhadap BOM (39) | 4→4 | Sesuai |
| D09 | BR4 | Permintaan tambahan 39 pcs (sesuai batas) | SAH | 4→5 | Sesuai |
| D10 | BR5 | Verifikasi 600 - 550 - 40 = 10 pcs | SAH; status SELISIH, selisih 10 pcs | 5→6 | Sesuai |
| D11 | BR6 | Pengembalian 51 pcs dari sisa 50 pcs | [BR6] Jumlah kembali harus positif dan tidak melebihi sisa belum dikembalikan | 6→6 | Sesuai |
| D12 | BR6 | Pengembalian 20 pcs (sebagian) | SAH; status tetap TERVERIFIKASI | 6→7 | Sesuai |
| D13 | BR7 | Pengiriman bernilai negatif (-5) | [BR7] qtyDikirim harus bilangan bulat tidak negatif | 1→1 | Sesuai |
| D14 | BR7 | Penerimaan desimal (1.5) | [BR7] qtyDiterima harus bilangan bulat tidak negatif | 2→2 | Sesuai |
| D15 | INTEGRITAS | Pembuatan ulang ID alokasi yang sudah ada | [INTEGRITAS] allocationId ALC-D6 sudah digunakan | 1→1 | Sesuai |
