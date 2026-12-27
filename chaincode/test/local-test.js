'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { IDENTITIES } = require('./mock-stub');
const { newLedger, runDemo, DK, V1, V2, get } = require('./scenarios');

const sha = (c) => c.repeat(64);

// Menolak transaksi dengan kode aturan tertentu, memastikan state & riwayat tidak berubah
async function ditolak(ledger, kode, id, fn, ...args) {
  const sebelum = ledger.snapshot();
  await assert.rejects(() => ledger.submit(id, fn, ...args),
    new RegExp(`^Error: \\[${kode}\\]`));
  assert.equal(ledger.snapshot(), sebelum, `state berubah setelah ${fn} ditolak`);
}

async function dibaca_ditolak(ledger, kode, id, fn, ...args) {
  await assert.rejects(() => ledger.evaluate(id, fn, ...args),
    new RegExp(`^Error: \\[${kode}\\]`));
}

// Membuat alokasi dan memajukannya sampai tahap tertentu
async function siapkan(ledger, key, opsi = {}) {
  const {
    vendor = 1, vendorId = 'VND01', bom = 639, kirim = 600, terima = kirim,
    guna = 550, sisa = 50, sampai = 'SISA_DILAPORKAN',
    material = 'HOOK_BAR', order = `ORD-${key}`,
  } = opsi;
  const v = IDENTITIES.vendor(vendor);
  const tahap = ['DIALOKASIKAN', 'DIKIRIM', 'DITERIMA', 'DIGUNAKAN',
    'SISA_DILAPORKAN', 'TERVERIFIKASI'];
  const target = tahap.indexOf(sampai);
  await ledger.submit(DK, 'createAllocation', key, order, vendorId, material, bom, '');
  if (target >= 1) await ledger.submit(DK, 'recordShipment', key, kirim, '');
  if (target >= 2) await ledger.submit(v, 'confirmReceipt', key, terima);
  if (target >= 3) await ledger.submit(v, 'recordUsage', key, guna);
  if (target >= 4) await ledger.submit(v, 'reportRemaining', key, sisa);
  if (target >= 5) await ledger.submit(DK, 'verifyReconciliation', key);
  return v;
}

test('01 - Alur lengkap', async () => {
  const { ledger } = await runDemo();
  const a = await get(ledger, 'ALC-HB-001');
  assert.equal(a.status, 'SELESAI');
  assert.equal(a.qtyDikembalikan, 50);
  assert.equal(a.selisih, 0);
  const hist = JSON.parse(await ledger.evaluate(DK, 'getHistory', 'ALC-HB-001'));
  assert.deepEqual(hist.map((h) => h.value.status), [
    'DIALOKASIKAN', 'DIKIRIM', 'DITERIMA', 'DIGUNAKAN',
    'SISA_DILAPORKAN', 'TERVERIFIKASI', 'SELESAI']);
  const events = ledger.events.filter((e) => e.payload.includes('ALC-HB-001'));
  assert.equal(events.length, 7);
  assert.deepEqual(events.map((e) => e.name), [
    'AllocationCreated', 'MaterialShipped', 'ReceiptConfirmed', 'UsageRecorded',
    'RemainingReported', 'ReconciliationVerified', 'MaterialReturned']);
  // vendor pemilik dapat membaca alokasi dan riwayatnya sendiri
  const miliknya = JSON.parse(await ledger.evaluate(V1, 'queryAllocation', 'ALC-HB-001'));
  assert.equal(miliknya.allocationId, 'ALC-HB-001');
});

test('02 - BR1 hak akses', async () => {
  const l = newLedger();
  await siapkan(l, 'ALC-1', { sampai: 'DIKIRIM' });
  await ditolak(l, 'BR1', V2, 'confirmReceipt', 'ALC-1', 600); // vendor lain
  await ditolak(l, 'BR1', IDENTITIES.vendorTanpaAtribut, 'confirmReceipt', 'ALC-1', 600);
  await ditolak(l, 'BR1', IDENTITIES.luarJaringan, 'confirmReceipt', 'ALC-1', 600);
  await ditolak(l, 'BR1', V1, 'recordShipment', 'ALC-1', 10, ''); // vendor mengirim
  await ditolak(l, 'BR1', V1, 'createAllocation', 'ALC-X', 'ORD-X', 'VND01', 'LABEL', 10, '');
  await ditolak(l, 'BR1', DK, 'confirmReceipt', 'ALC-1', 600); // Dama Kara bukan vendor
  await dibaca_ditolak(l, 'BR1', V2, 'queryAllocation', 'ALC-1');
  await dibaca_ditolak(l, 'BR1', V2, 'getHistory', 'ALC-1');
  await dibaca_ditolak(l, 'BR1', IDENTITIES.vendorTanpaAtribut, 'queryAllocation', 'ALC-1');
});

test('03 - BR2 batas kuantitas', async () => {
  const l = newLedger();
  await l.submit(DK, 'createAllocation', 'ALC-2', 'ORD-2', 'VND01', 'HOOK_BAR', 639, '');
  await ditolak(l, 'BR2', DK, 'recordShipment', 'ALC-2', 640, '');
  await l.submit(DK, 'recordShipment', 'ALC-2', 600, '');
  await ditolak(l, 'BR2', V1, 'confirmReceipt', 'ALC-2', 601);
  await l.submit(V1, 'confirmReceipt', 'ALC-2', 600);
  await ditolak(l, 'BR2', V1, 'recordUsage', 'ALC-2', 601);
  await l.submit(V1, 'recordUsage', 'ALC-2', 550);
  await ditolak(l, 'BR2', V1, 'reportRemaining', 'ALC-2', 601);
});

test('04 - BR3 urutan status', async () => {
  const l = newLedger();
  await l.submit(DK, 'createAllocation', 'ALC-3', 'ORD-3', 'VND01', 'LABEL', 100, '');
  await ditolak(l, 'BR3', V1, 'confirmReceipt', 'ALC-3', 10); // sebelum pengiriman
  await l.submit(DK, 'recordShipment', 'ALC-3', 100, '');
  await ditolak(l, 'BR3', DK, 'recordShipment', 'ALC-3', 10, ''); // kirim saat DIKIRIM
  await l.submit(V1, 'confirmReceipt', 'ALC-3', 100);
  await ditolak(l, 'BR3', V1, 'confirmReceipt', 'ALC-3', 100); // konfirmasi ganda
  await ditolak(l, 'BR3', DK, 'recordReturn', 'ALC-3', 0, ''); // belum diizinkan
  await ditolak(l, 'BR3', DK, 'verifyReconciliation', 'ALC-3');
  await ditolak(l, 'BR3', V1, 'reportRemaining', 'ALC-3', 0);
});

test('05 - BR4 permintaan tambahan', async () => {
  const l = newLedger();
  await siapkan(l, 'ALC-4', { sampai: 'DIGUNAKAN' });
  await ditolak(l, 'BR4', DK, 'recordShipment', 'ALC-4', 20, ''); // tanpa permintaan
  await ditolak(l, 'BR4', V1, 'requestAdditional', 'ALC-4', 40, 'Stok kurang'); // melebihi 39
  await ditolak(l, 'BR4', V1, 'requestAdditional', 'ALC-4', 10, '   '); // alasan kosong
  await ditolak(l, 'BR7', V1, 'requestAdditional', 'ALC-4', 0, 'Stok kurang');
  await l.submit(V1, 'requestAdditional', 'ALC-4', 39, 'Stok kurang');
  const a = await get(l, 'ALC-4');
  assert.equal(a.status, 'DIGUNAKAN');
  assert.equal(a.additionalRequest.status, 'MENUNGGU');
  await ditolak(l, 'BR4', V1, 'requestAdditional', 'ALC-4', 5, 'Ganda'); // ganda
  await ditolak(l, 'BR4', DK, 'recordShipment', 'ALC-4', 40, ''); // melebihi permintaan
  // permintaan pada status yang tidak sesuai
  await siapkan(l, 'ALC-4B', { sampai: 'DITERIMA' });
  await ditolak(l, 'BR4', V1, 'requestAdditional', 'ALC-4B', 5, 'Stok kurang');
  // tambahan valid dipenuhi
  await l.submit(DK, 'recordShipment', 'ALC-4', 39, '');
  const b = await get(l, 'ALC-4');
  assert.equal(b.status, 'DIKIRIM');
  assert.equal(b.qtyDikirim, 639);
  assert.equal(b.additionalRequest.status, 'DIPENUHI');
});

test('06 - BR4 tambahan dalam dua kiriman', async () => {
  const l = newLedger();
  await siapkan(l, 'ALC-5', { sampai: 'DIGUNAKAN' });
  await l.submit(V1, 'requestAdditional', 'ALC-5', 39, 'Stok kurang');
  await l.submit(DK, 'recordShipment', 'ALC-5', 20, '');
  let a = await get(l, 'ALC-5');
  assert.equal(a.additionalRequest.status, 'MENUNGGU');
  assert.equal(a.qtyDikirim, 620);
  await l.submit(V1, 'confirmReceipt', 'ALC-5', 620);
  await l.submit(DK, 'recordShipment', 'ALC-5', 19, '');
  a = await get(l, 'ALC-5');
  assert.equal(a.additionalRequest.status, 'DIPENUHI');
  assert.equal(a.additionalRequest.qtyTerpenuhi, 39);
  assert.equal(a.qtyDikirim, 639);
});

test('07 - BR5 rekonsiliasi', async () => {
  const l = newLedger();
  await siapkan(l, 'ALC-6', { sisa: 40 });
  const hasil = JSON.parse(await l.submit(DK, 'verifyReconciliation', 'ALC-6'));
  assert.equal(hasil.status, 'SELISIH');
  assert.equal(hasil.selisih, 10);
  assert.equal(l.events.at(-1).name, 'DiscrepancyDetected');
  await ditolak(l, 'BR3', DK, 'recordReturn', 'ALC-6', 10, ''); // belum boleh ditutup
  await l.submit(V1, 'reportRemaining', 'ALC-6', 50); // koreksi
  const ok = JSON.parse(await l.submit(DK, 'verifyReconciliation', 'ALC-6'));
  assert.equal(ok.status, 'TERVERIFIKASI');
  assert.equal(ok.selisih, 0);
  assert.equal(l.events.at(-1).name, 'ReconciliationVerified');
});

test('08 - BR6 pengembalian', async () => {
  const l = newLedger();
  await siapkan(l, 'ALC-7', { sampai: 'TERVERIFIKASI' });
  await ditolak(l, 'BR6', DK, 'recordReturn', 'ALC-7', 51, '');
  await ditolak(l, 'BR6', DK, 'recordReturn', 'ALC-7', 0, '');
  await l.submit(DK, 'recordReturn', 'ALC-7', 20, '');
  assert.equal((await get(l, 'ALC-7')).status, 'TERVERIFIKASI'); // belum selesai
  await ditolak(l, 'BR6', DK, 'recordReturn', 'ALC-7', 31, '');
  await l.submit(DK, 'recordReturn', 'ALC-7', 30, sha('a'));
  const a = await get(l, 'ALC-7');
  assert.equal(a.status, 'SELESAI');
  assert.equal(a.qtyDikembalikan, 50);
  assert.equal(a.docHash, sha('a'));
});

test('09 - BR6 alokasi tanpa sisa', async () => {
  const l = newLedger();
  await siapkan(l, 'ALC-8', { bom: 100, kirim: 100, guna: 100, sisa: 0, sampai: 'TERVERIFIKASI' });
  assert.equal((await get(l, 'ALC-8')).status, 'TERVERIFIKASI');
  await l.submit(DK, 'recordReturn', 'ALC-8', 0, '');
  assert.equal((await get(l, 'ALC-8')).status, 'SELESAI');
});

test('10 - BR7 validasi masukan', async () => {
  const l = newLedger();
  const buat = (...a) => ['createAllocation', ...a];
  await ditolak(l, 'BR7', DK, ...buat('ALC-9', 'ORD-9', 'VND01', 'LABEL', -1, ''));
  await ditolak(l, 'BR7', DK, ...buat('ALC-9', 'ORD-9', 'VND01', 'LABEL', 0, ''));
  await ditolak(l, 'BR7', DK, ...buat('ALC-9', 'ORD-9', 'VND01', 'LABEL', '10.5', ''));
  await ditolak(l, 'BR7', DK, ...buat('ALC-9', 'ORD-9', 'VND01', 'LABEL', 'abc', ''));
  await ditolak(l, 'BR7', DK, ...buat('ALC-9', 'ORD-9', 'VND01', 'LABEL', '', ''));
  await ditolak(l, 'BR7', DK, ...buat('ALC 9!', 'ORD-9', 'VND01', 'LABEL', 10, ''));
  await ditolak(l, 'BR7', DK, ...buat('ALC-9', 'ORD-9', 'VND99', 'LABEL', 10, '')); // vendor
  await ditolak(l, 'BR7', DK, ...buat('ALC-9', 'ORD-9', 'VND01', 'ZIPPER', 10, '')); // material
  await ditolak(l, 'BR7', DK, ...buat('ALC-9', 'ORD-9', 'VND01', 'LABEL', 10, 'bukan-hash'));
  await l.submit(DK, ...buat('ALC-9', 'ORD-9', 'VND01', 'LABEL', 10, sha('B')));
  assert.equal((await get(l, 'ALC-9')).docHash, sha('b')); // dinormalisasi huruf kecil
  await ditolak(l, 'BR7', DK, 'recordShipment', 'ALC-9', -5, '');
  await l.submit(DK, 'recordShipment', 'ALC-9', 10, '');
  await ditolak(l, 'BR7', V1, 'confirmReceipt', 'ALC-9', '1.5');
  await ditolak(l, 'BR7', V1, 'confirmReceipt', 'ALC-9', '');
});

test('11 - Integritas ID dan kombinasi', async () => {
  const l = newLedger();
  await l.submit(DK, 'createAllocation', 'ALC-10', 'ORD-10', 'VND01', 'LABEL', 10, '');
  await ditolak(l, 'INTEGRITAS', DK, 'createAllocation', 'ALC-10', 'ORD-11', 'VND02', 'KANCING', 10, '');
  await ditolak(l, 'INTEGRITAS', DK, 'createAllocation', 'ALC-11', 'ORD-10', 'VND01', 'LABEL', 10, '');
  // vendor berbeda pada pesanan dan material yang sama diizinkan
  await l.submit(DK, 'createAllocation', 'ALC-11', 'ORD-10', 'VND02', 'LABEL', 10, '');
  assert.equal((await get(l, 'ALC-11')).vendorId, 'VND02');
});
