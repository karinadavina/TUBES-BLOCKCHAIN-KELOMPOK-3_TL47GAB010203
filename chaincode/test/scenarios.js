'use strict';

const MaterialTraceContract = require('../lib/material-trace');
const { MockLedger, IDENTITIES } = require('./mock-stub');

const newLedger = () => new MockLedger(new MaterialTraceContract());
const DK = IDENTITIES.damaKara;
const V1 = IDENTITIES.vendor(1);
const V2 = IDENTITIES.vendor(2);

const get = async (ledger, key) =>
  JSON.parse(await ledger.evaluate(DK, 'queryAllocation', key));

// ------------------------------------------------------------------
// Demonstrasi pengelolaan sisa material (Bab VI, Skenario A dan B)
// ------------------------------------------------------------------
async function runScenario(ledger, key, steps) {
  const log = [];
  for (const s of steps) {
    let hasil = 'SAH';
    let respons = '';
    try {
      if (s.read) await ledger.evaluate(s.id, s.fn, ...s.args);
      else await ledger.submit(s.id, s.fn, ...s.args);
    } catch (e) {
      hasil = 'DITOLAK';
      respons = e.message;
    }
    const asset = await get(ledger, key);
    log.push({
      no: log.length + 1,
      aktor: s.aktor,
      fungsi: s.fn,
      read: Boolean(s.read),
      masukan: s.args.join(', '),
      hasil,
      respons,
      status: asset.status,
      riwayat: ledger.historyLength(key),
    });
  }
  const asset = await get(ledger, key);
  return {
    log,
    ringkasan: {
      idAlokasi: key,
      qtyBOM: asset.qtyBOM,
      qtyDikirim: asset.qtyDikirim,
      qtyDiterima: asset.qtyDiterima,
      qtyDigunakan: asset.qtyDigunakan,
      sisaTerverifikasi: asset.qtySisa,
      qtyDikembalikan: asset.qtyDikembalikan,
      selisihAkhir: asset.qtyDiterima - asset.qtyDigunakan - asset.qtySisa,
      kewajibanTersisa: asset.qtySisa - asset.qtyDikembalikan,
      statusAkhir: asset.status,
      perubahanStateSah: log.filter((l) => l.hasil === 'SAH' && !l.read).length,
      percobaanDitolak: log.filter((l) => l.hasil === 'DITOLAK').length,
      catatanRiwayat: ledger.historyLength(key),
    },
  };
}

async function runDemo() {
  const ledger = newLedger();
  const dk = (fn, ...args) => ({ aktor: 'Dama Kara', id: DK, fn, args });
  const v1 = (fn, ...args) => ({ aktor: 'Vendor 1', id: V1, fn, args });
  const v2 = (fn, ...args) => ({ aktor: 'Vendor 2', id: V2, fn, args });

  const A = 'ALC-HB-001';
  const skenarioA = await runScenario(ledger, A, [
    dk('createAllocation', A, 'ORD-001', 'VND01', 'HOOK_BAR', 639, ''),
    dk('recordShipment', A, 600, ''),
    v1('confirmReceipt', A, 600),
    { ...v2('queryAllocation', A), read: true }, // akses lintas vendor
    v1('recordUsage', A, 550),
    v1('reportRemaining', A, 50),
    dk('verifyReconciliation', A),
    dk('recordReturn', A, 51, ''), // melebihi sisa
    dk('recordReturn', A, 50, ''),
  ]);

  const B = 'ALC-KC-002';
  const skenarioB = await runScenario(ledger, B, [
    dk('createAllocation', B, 'ORD-002', 'VND02', 'KANCING', 100, ''),
    dk('recordShipment', B, 80, ''),
    v2('confirmReceipt', B, 80),
    v2('recordUsage', B, 80),
    dk('recordShipment', B, 20, ''), // tambahan tanpa permintaan
    v2('requestAdditional', B, 20, 'Stok kancing di vendor kurang'),
    dk('recordShipment', B, 20, ''),
    v2('confirmReceipt', B, 100),
    v2('recordUsage', B, 90),
    v2('reportRemaining', B, 8),
    dk('verifyReconciliation', B), // selisih 2 pcs
    dk('recordReturn', B, 4, ''), // saat SELISIH
    v2('reportRemaining', B, 10), // koreksi
    dk('verifyReconciliation', B),
    dk('recordReturn', B, 4, ''),
    dk('recordReturn', B, 6, ''),
  ]);

  return { ledger, A: skenarioA, B: skenarioB };
}

// ------------------------------------------------------------------
// Pemeriksaan diagnostik D01 - D15
// ------------------------------------------------------------------
async function runDiagnostics() {
  const ledger = newLedger();
  const hasil = [];
  const hist = (k) => ledger.historyLength(k);

  const setup = async (id, fn, ...args) => ledger.submit(id, fn, ...args);

  // uji(idUji, aturan, key, deskripsi, harapan, aksi)
  const uji = async (idUji, aturan, key, deskripsi, harapan, aksi) => {
    const sebelum = hist(key);
    let aktual = 'SAH';
    let respons = '';
    try { await aksi(); } catch (e) { aktual = 'DITOLAK'; respons = e.message; }
    const sesudah = hist(key);
    const sesuai = harapan === 'SAH'
      ? aktual === 'SAH'
      : aktual === 'DITOLAK' && respons.startsWith(`[${harapan}]`);
    hasil.push({
      id: idUji, aturan, masukan: deskripsi,
      harapan: harapan === 'SAH' ? 'SAH' : `DITOLAK [${harapan}]`,
      aktual: aktual === 'SAH' ? 'SAH' : respons,
      riwayatSebelum: sebelum, riwayatSesudah: sesudah,
      sesuai: sesuai && (aktual === 'DITOLAK' ? sebelum === sesudah
        : sesudah === sebelum + 1),
    });
  };

  // ---- BR1, BR2, BR3, BR4 pada alokasi ALC-D1 (vendor VND01)
  const X1 = 'ALC-D1';
  await setup(DK, 'createAllocation', X1, 'ORD-D1', 'VND01', 'HOOK_BAR', 639, '');
  await setup(DK, 'recordShipment', X1, 600, '');
  await uji('D01', 'BR1', X1, 'Vendor 2 membaca alokasi Vendor 1', 'BR1',
    () => ledger.evaluate(V2, 'queryAllocation', X1));
  await uji('D02', 'BR1', X1, 'Identitas vendor tanpa atribut vendorId membaca alokasi', 'BR1',
    () => ledger.evaluate(IDENTITIES.vendorTanpaAtribut, 'queryAllocation', X1));
  await uji('D03', 'BR2', X1, 'Vendor 1 menerima 601 dari 600 pcs dikirim', 'BR2',
    () => ledger.submit(V1, 'confirmReceipt', X1, 601));
  await setup(V1, 'confirmReceipt', X1, 600);
  await uji('D04', 'BR2', X1, 'Vendor 1 mencatat penggunaan 601 dari 600 pcs diterima', 'BR2',
    () => ledger.submit(V1, 'recordUsage', X1, 601));

  const X2 = 'ALC-D2';
  await setup(DK, 'createAllocation', X2, 'ORD-D2', 'VND01', 'LABEL', 100, '');
  await uji('D05', 'BR3', X2, 'Konfirmasi penerimaan sebelum ada pengiriman', 'BR3',
    () => ledger.submit(V1, 'confirmReceipt', X2, 10));
  await uji('D06', 'BR3', X1, 'Konfirmasi penerimaan untuk kedua kali', 'BR3',
    () => ledger.submit(V1, 'confirmReceipt', X1, 600));

  await setup(V1, 'recordUsage', X1, 550);
  await uji('D07', 'BR4', X1, 'Pengiriman tambahan 20 pcs tanpa permintaan', 'BR4',
    () => ledger.submit(DK, 'recordShipment', X1, 20, ''));
  await uji('D08', 'BR4', X1, 'Permintaan tambahan 40 pcs (batas 39 pcs)', 'BR4',
    () => ledger.submit(V1, 'requestAdditional', X1, 40, 'Stok kurang'));
  await uji('D09', 'BR4', X1, 'Permintaan tambahan 39 pcs (sesuai batas)', 'SAH',
    () => ledger.submit(V1, 'requestAdditional', X1, 39, 'Stok kurang'));

  // ---- BR5: rekonsiliasi dengan selisih 10 pcs
  const X3 = 'ALC-D3';
  await setup(DK, 'createAllocation', X3, 'ORD-D3', 'VND01', 'HOOK_BAR', 639, '');
  await setup(DK, 'recordShipment', X3, 600, '');
  await setup(V1, 'confirmReceipt', X3, 600);
  await setup(V1, 'recordUsage', X3, 550);
  await setup(V1, 'reportRemaining', X3, 40);
  await uji('D10', 'BR5', X3, 'Verifikasi 600 - 550 - 40 = 10 pcs', 'SAH',
    () => ledger.submit(DK, 'verifyReconciliation', X3));
  const a3 = await get(ledger, X3);
  const d10 = hasil[hasil.length - 1];
  d10.aktual = `SAH; status ${a3.status}, selisih ${a3.selisih} pcs`;
  d10.sesuai = d10.sesuai && a3.status === 'SELISIH' && a3.selisih === 10;

  // ---- BR6: pengembalian
  const X4 = 'ALC-D4';
  await setup(DK, 'createAllocation', X4, 'ORD-D4', 'VND01', 'RESLETING', 639, '');
  await setup(DK, 'recordShipment', X4, 600, '');
  await setup(V1, 'confirmReceipt', X4, 600);
  await setup(V1, 'recordUsage', X4, 550);
  await setup(V1, 'reportRemaining', X4, 50);
  await setup(DK, 'verifyReconciliation', X4);
  await uji('D11', 'BR6', X4, 'Pengembalian 51 pcs dari sisa 50 pcs', 'BR6',
    () => ledger.submit(DK, 'recordReturn', X4, 51, ''));
  await uji('D12', 'BR6', X4, 'Pengembalian 20 pcs (sebagian)', 'SAH',
    () => ledger.submit(DK, 'recordReturn', X4, 20, ''));
  const a4 = await get(ledger, X4);
  const d12 = hasil[hasil.length - 1];
  d12.aktual = `SAH; status tetap ${a4.status}`;
  d12.sesuai = d12.sesuai && a4.status === 'TERVERIFIKASI';

  // ---- BR7 dan integritas
  const X5 = 'ALC-D5';
  await setup(DK, 'createAllocation', X5, 'ORD-D5', 'VND02', 'STOPPER', 100, '');
  await uji('D13', 'BR7', X5, 'Pengiriman bernilai negatif (-5)', 'BR7',
    () => ledger.submit(DK, 'recordShipment', X5, -5, ''));
  await setup(DK, 'recordShipment', X5, 100, '');
  await uji('D14', 'BR7', X5, 'Penerimaan desimal (1.5)', 'BR7',
    () => ledger.submit(IDENTITIES.vendor(2), 'confirmReceipt', X5, '1.5'));
  const X6 = 'ALC-D6';
  await setup(DK, 'createAllocation', X6, 'ORD-D6', 'VND03', 'KANCING', 100, '');
  await uji('D15', 'INTEGRITAS', X6, 'Pembuatan ulang ID alokasi yang sudah ada', 'INTEGRITAS',
    () => ledger.submit(DK, 'createAllocation', X6, 'ORD-D7', 'VND03', 'LABEL', 50, ''));

  return { ledger, hasil };
}

module.exports = { newLedger, runDemo, runDiagnostics, DK, V1, V2, get };
