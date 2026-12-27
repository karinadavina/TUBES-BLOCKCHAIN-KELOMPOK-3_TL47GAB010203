'use strict';

// Menjalankan 15 pemeriksaan diagnostik (D01-D15) dan menyimpan buktinya
const fs = require('node:fs');
const path = require('node:path');
const { runDiagnostics } = require('./scenarios');

const dir = path.join(__dirname, '..', 'evidence');

(async () => {
  fs.mkdirSync(dir, { recursive: true });
  const { hasil } = await runDiagnostics();
  fs.writeFileSync(path.join(dir, 'diagnostik.json'), JSON.stringify(hasil, null, 2));

  const baris = hasil.map((h) => `| ${h.id} | ${h.aturan} | ${h.masukan} | ${h.aktual.replace(/\|/g, '/')} | ${h.riwayatSebelum}→${h.riwayatSesudah} | ${h.sesuai ? 'Sesuai' : 'TIDAK SESUAI'} |`);
  const md = ['# Bukti pemeriksaan diagnostik', '',
    '| ID | Aturan | Masukan | Keluaran aktual | Riwayat | Hasil |',
    '| --- | --- | --- | --- | --- | --- |', ...baris, ''].join('\n');
  fs.writeFileSync(path.join(dir, 'diagnostik.md'), md);

  console.table(hasil.map((h) => ({
    id: h.id, aturan: h.aturan, riwayat: `${h.riwayatSebelum}→${h.riwayatSesudah}`,
    hasil: h.sesuai ? 'Sesuai' : 'TIDAK SESUAI', keluaran: h.aktual.slice(0, 60),
  })));
  const sesuai = hasil.filter((h) => h.sesuai).length;
  const ditolak = hasil.filter((h) => h.aktual.startsWith('[')).length;
  console.log(`${sesuai} dari ${hasil.length} pemeriksaan sesuai; ${ditolak} penolakan.`);
  if (sesuai !== hasil.length) process.exitCode = 1;
})();
