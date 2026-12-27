# Bukti demonstrasi pengelolaan sisa material

### Skenario A - ALC-HB-001 (VND01)

| no | aktor | fungsi | masukan | hasil | respons | status | riwayat |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Dama Kara | createAllocation | ALC-HB-001, ORD-001, VND01, HOOK_BAR, 639,  | SAH |  | DIALOKASIKAN | 1 |
| 2 | Dama Kara | recordShipment | ALC-HB-001, 600,  | SAH |  | DIKIRIM | 2 |
| 3 | Vendor 1 | confirmReceipt | ALC-HB-001, 600 | SAH |  | DITERIMA | 3 |
| 4 | Vendor 2 | queryAllocation | ALC-HB-001 | DITOLAK | [BR1] Vendor VND02 tidak berhak membaca alokasi milik VND01 | DITERIMA | 3 |
| 5 | Vendor 1 | recordUsage | ALC-HB-001, 550 | SAH |  | DIGUNAKAN | 4 |
| 6 | Vendor 1 | reportRemaining | ALC-HB-001, 50 | SAH |  | SISA_DILAPORKAN | 5 |
| 7 | Dama Kara | verifyReconciliation | ALC-HB-001 | SAH |  | TERVERIFIKASI | 6 |
| 8 | Dama Kara | recordReturn | ALC-HB-001, 51,  | DITOLAK | [BR6] Jumlah kembali harus positif dan tidak melebihi sisa belum dikembalikan | TERVERIFIKASI | 6 |
| 9 | Dama Kara | recordReturn | ALC-HB-001, 50,  | SAH |  | SELESAI | 7 |

### Skenario B - ALC-KC-002 (VND02)

| no | aktor | fungsi | masukan | hasil | respons | status | riwayat |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Dama Kara | createAllocation | ALC-KC-002, ORD-002, VND02, KANCING, 100,  | SAH |  | DIALOKASIKAN | 1 |
| 2 | Dama Kara | recordShipment | ALC-KC-002, 80,  | SAH |  | DIKIRIM | 2 |
| 3 | Vendor 2 | confirmReceipt | ALC-KC-002, 80 | SAH |  | DITERIMA | 3 |
| 4 | Vendor 2 | recordUsage | ALC-KC-002, 80 | SAH |  | DIGUNAKAN | 4 |
| 5 | Dama Kara | recordShipment | ALC-KC-002, 20,  | DITOLAK | [BR4] pengiriman tambahan memerlukan permintaan tambahan yang valid | DIGUNAKAN | 4 |
| 6 | Vendor 2 | requestAdditional | ALC-KC-002, 20, Stok kancing di vendor kurang | SAH |  | DIGUNAKAN | 5 |
| 7 | Dama Kara | recordShipment | ALC-KC-002, 20,  | SAH |  | DIKIRIM | 6 |
| 8 | Vendor 2 | confirmReceipt | ALC-KC-002, 100 | SAH |  | DITERIMA | 7 |
| 9 | Vendor 2 | recordUsage | ALC-KC-002, 90 | SAH |  | DIGUNAKAN | 8 |
| 10 | Vendor 2 | reportRemaining | ALC-KC-002, 8 | SAH |  | SISA_DILAPORKAN | 9 |
| 11 | Dama Kara | verifyReconciliation | ALC-KC-002 | SAH |  | SELISIH | 10 |
| 12 | Dama Kara | recordReturn | ALC-KC-002, 4,  | DITOLAK | [BR3] recordReturn tidak dapat dijalankan pada status SELISIH (diizinkan: TERVERIFIKASI) | SELISIH | 10 |
| 13 | Vendor 2 | reportRemaining | ALC-KC-002, 10 | SAH |  | SISA_DILAPORKAN | 11 |
| 14 | Dama Kara | verifyReconciliation | ALC-KC-002 | SAH |  | TERVERIFIKASI | 12 |
| 15 | Dama Kara | recordReturn | ALC-KC-002, 4,  | SAH |  | TERVERIFIKASI | 13 |
| 16 | Dama Kara | recordReturn | ALC-KC-002, 6,  | SAH |  | SELESAI | 14 |

### Kondisi akhir alokasi (pcs)

| idAlokasi | qtyBOM | qtyDikirim | qtyDiterima | qtyDigunakan | sisaTerverifikasi | qtyDikembalikan | selisihAkhir | kewajibanTersisa | statusAkhir | perubahanStateSah | percobaanDitolak | catatanRiwayat |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| ALC-HB-001 | 639 | 600 | 600 | 550 | 50 | 50 | 0 | 0 | SELESAI | 7 | 2 | 7 |
| ALC-KC-002 | 100 | 100 | 100 | 90 | 10 | 10 | 0 | 0 | SELESAI | 14 | 2 | 14 |
