'use strict';

const { runDemo } = require('./scenarios');

function cetak(judul, hasil) {
  console.log(`\n=== ${judul} ===`);
  console.table(hasil.log.map(({ read, ...r }) => ({
    ...r, respons: r.respons.slice(0, 70),
  })));
  console.log('Ringkasan:');
  console.table([hasil.ringkasan]);
}

(async () => {
  const { A, B } = await runDemo();
  cetak('Skenario A - Pengembalian normal (ALC-HB-001, VND01)', A);
  cetak('Skenario B - Tambahan, koreksi, pengembalian bertahap (ALC-KC-002, VND02)', B);
})();
