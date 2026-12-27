# damakara-material-trace

Chaincode Hyperledger Fabric untuk **pemantauan sisa aksesoris pada vendor produksi
CV Dama Karya Nusantara**. Tugas Besar Mata Kuliah Blockchain, Kelompok 3,
S1 Teknik Logistik, Telkom University (TL-47-GAB010203).

Anggota: Artiea Rasera Arumdapta, Ghasani Nur Sadrina Azzahra, Karina Davina Putri,
Anggi Natalia Simbolon.

## Ringkasan

Aset `AlokasiMaterial` mencatat siklus satu kombinasi pesanan, vendor, dan material
(kancing, resleting, label, stopper, hook and bar) dari alokasi sampai pengembalian sisa.
Chaincode memiliki 10 fungsi, 8 status, 9 event, dan 7 aturan bisnis (BR1 sampai BR7).

Status: `DIALOKASIKAN` → `DIKIRIM` → `DITERIMA` → `DIGUNAKAN` → `SISA_DILAPORKAN`
→ `TERVERIFIKASI` / `SELISIH` → `SELESAI`

| Fungsi | Pemanggil |
|---|---|
| createAllocation, recordShipment, verifyReconciliation, recordReturn | Dama Kara (Org1) |
| confirmReceipt, recordUsage, reportRemaining, requestAdditional | Vendor terkait (Org2, atribut `vendorId`) |
| queryAllocation, getHistory | Dama Kara, atau vendor untuk asetnya sendiri |

Aturan bisnis: BR1 hak akses, BR2 batas kuantitas, BR3 urutan status, BR4 permintaan
tambahan, BR5 rekonsiliasi, BR6 pengembalian, BR7 validasi masukan. Pelanggaran ditolak
dengan pesan berawalan kode aturan, misalnya `[BR2] ...`.

## Struktur

```
damakara-material-trace/
├── chaincode/
│   ├── index.js              titik masuk, mendaftarkan contract
│   ├── package.json
│   ├── lib/
│   │   ├── config.js         status, MSP, vendor, material, event
│   │   └── material-trace.js kelas MaterialTraceContract (10 fungsi)
│   ├── test/
│   │   ├── local-test.js         11 kelompok unit test
│   │   ├── local-demo.js         demonstrasi skenario A dan B
│   │   ├── export-evidence.js    simpan bukti demo ke evidence/
│   │   ├── diagnostic-evidence.js 15 pemeriksaan diagnostik (D01-D15)
│   │   ├── mock-stub.js          simulasi ledger/stub Fabric (in-memory)
│   │   └── scenarios.js          skenario bersama
│   └── evidence/             keluaran bukti pengujian lokal
├── scripts/
│   ├── deploy.sh             jalankan test network dan deploy chaincode
│   ├── register-vendors.sh   daftarkan vendor01..vendor10 dengan atribut vendorId
│   └── invoke-demo.sh        skenario A lewat peer CLI
├── .gitignore
└── README.md
```

## Prasyarat

- Node.js 18 atau lebih baru
- Untuk jaringan Fabric: Ubuntu 22.04 (native/WSL2/VM), Docker Engine + Compose v2,
  Hyperledger Fabric 2.5.x (binary dan image) dan repositori `fabric-samples`

## Pengujian lokal (tanpa jaringan)

```bash
cd chaincode
npm install
npm test                      # 11 kelompok unit test
node test/local-demo.js       # skenario A dan B
node test/export-evidence.js  # simpan bukti demo ke evidence/
node test/diagnostic-evidence.js   # 15 pemeriksaan diagnostik
```

Perintah unit test sesuai laporan: `node --test --test-reporter=tap test/local-test.js`.

Pengujian lokal memakai ledger tiruan (`mock-stub.js`). Hasilnya membuktikan logika
smart contract, bukan kinerja jaringan Fabric.

## Deploy pada test network Fabric

```bash
export FABRIC_SAMPLES=$HOME/fabric-samples   # sesuaikan lokasi
./scripts/deploy.sh              # network + channel damakara + chaincode materialtrace
./scripts/register-vendors.sh    # vendor01..vendor10 dengan atribut vendorId=VND01..VND10
./scripts/invoke-demo.sh         # skenario A lewat peer CLI
```

Endorsement policy: `AND('Org1MSP.peer','Org2MSP.peer')`. Identitas vendor wajib
memiliki atribut `vendorId` pada sertifikatnya; tanpa atribut, transaksi ditolak (BR1).

## Catatan

- `docHash` berisi SHA-256 (64 karakter heksadesimal) dari dokumen off-chain
  (BOM, surat jalan, foto bukti pengembalian). Dokumen aslinya tidak disimpan di ledger.
- Tidak ada fungsi hapus agar riwayat tetap utuh untuk audit.
- Waktu diambil dari timestamp transaksi, sehingga identik pada semua endorser.
- Data kuantitas pada pengujian merupakan ilustrasi berdasarkan data Bab I.
