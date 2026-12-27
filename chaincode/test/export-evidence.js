'use strict';

// Menjalankan dua skenario demonstrasi dan menyimpan bukti ke folder evidence/
const fs = require('node:fs');
const path = require('node:path');
const { runDemo } = require('./scenarios');

const dir = path.join(__dirname, '..', 'evidence');

const tabel = (judul, rows) => {
  const cols = Object.keys(rows[0]);
  const baris = rows.map((r) => `| ${cols.map((c) => String(r[c]).replace(/\|/g, '/')).join(' | ')} |`);
  return [`### ${judul}`, '', `| ${cols.join(' | ')} |`,
    `| ${cols.map(() => '---').join(' | ')} |`, ...baris, ''].join('\n');
};

(async () => {
  fs.mkdirSync(dir, { recursive: true });
  const { A, B } = await runDemo();
  fs.writeFileSync(path.join(dir, 'demo-skenario.json'),
    JSON.stringify({ A, B }, null, 2));

  const md = [
    '# Bukti demonstrasi pengelolaan sisa material', '',
    tabel('Skenario A - ALC-HB-001 (VND01)', A.log.map(({ read, ...r }) => r)),
    tabel('Skenario B - ALC-KC-002 (VND02)', B.log.map(({ read, ...r }) => r)),
    tabel('Kondisi akhir alokasi (pcs)', [A.ringkasan, B.ringkasan]),
  ].join('\n');
  fs.writeFileSync(path.join(dir, 'demo-skenario.md'), md);
  console.log('Bukti demonstrasi disimpan di', dir);
  console.table([A.ringkasan, B.ringkasan]);
})();
