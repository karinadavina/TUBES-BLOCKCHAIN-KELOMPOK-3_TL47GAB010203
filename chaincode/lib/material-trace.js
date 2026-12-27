'use strict';

const { Contract } = require('fabric-contract-api');
const {
  STATUS, REQUEST_STATUS, MSP, MATERIALS, VENDORS, EVENTS,
} = require('./config');

const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const HASH_PATTERN = /^[a-fA-F0-9]{64}$/; // SHA-256 heksadesimal

class MaterialTraceContract extends Contract {
  constructor() {
    super('MaterialTraceContract');
  }

  // ---------------------------------------------------------------
  // 1. createAllocation (Dama Kara)
  // ---------------------------------------------------------------
  async createAllocation(ctx, allocationId, orderId, vendorId, materialId,
    qtyBOM, docHash) {
    const caller = this._requireDamaKara(ctx);
    this._assertId(allocationId, 'allocationId');
    this._assertId(orderId, 'orderId');
    if (!VENDORS.includes(vendorId)) {
      this._fail('BR7', `vendorId ${vendorId} tidak terdaftar`);
    }
    if (!MATERIALS.includes(materialId)) {
      this._fail('BR7', `materialId ${materialId} tidak terdaftar`);
    }
    const bom = this._qty(qtyBOM, 'qtyBOM', { positive: true });
    const hash = this._assertHash(docHash);

    if (await this._exists(ctx, allocationId)) {
      this._fail('INTEGRITAS', `allocationId ${allocationId} sudah digunakan`);
    }
    const comboKey = this._comboKey(orderId, vendorId, materialId);
    if (await this._exists(ctx, comboKey)) {
      this._fail('INTEGRITAS',
        `kombinasi ${orderId}/${vendorId}/${materialId} sudah memiliki alokasi`);
    }

    const now = this._now(ctx);
    const asset = {
      docType: 'alokasiMaterial',
      allocationId,
      orderId,
      vendorId,
      materialId,
      status: STATUS.DIALOKASIKAN,
      qtyBOM: bom,
      qtyDikirim: 0,
      qtyDiterima: 0,
      qtyDigunakan: 0,
      qtySisa: 0,
      qtyDikembalikan: 0,
      selisih: 0,
      additionalRequest: null,
      docHash: hash,
      createdAt: now,
      createdBy: this._actor(caller),
    };
    await ctx.stub.putState(comboKey, Buffer.from(allocationId));
    return this._finish(ctx, asset, 'createAllocation', EVENTS.CREATED,
      { allocationId, vendorId, materialId, qtyBOM: bom });
  }

  // ---------------------------------------------------------------
  // 2. recordShipment (Dama Kara) - pengiriman awal atau tambahan
  // ---------------------------------------------------------------
  async recordShipment(ctx, allocationId, qtyDikirim, docHash) {
    this._requireDamaKara(ctx);
    const asset = await this._load(ctx, allocationId);
    this._assertStatus(asset,
      [STATUS.DIALOKASIKAN, STATUS.DITERIMA, STATUS.DIGUNAKAN],
      'recordShipment');
    const qty = this._qty(qtyDikirim, 'qtyDikirim', { positive: true });
    const hash = this._assertHash(docHash);

    let tambahan = false;
    if (asset.status === STATUS.DIALOKASIKAN) {
      // pengiriman awal
      if (qty > asset.qtyBOM) {
        this._fail('BR2',
          `qtyDikirim (${qty}) melebihi qtyBOM (${asset.qtyBOM})`);
      }
      asset.qtyDikirim = qty;
    } else {
      // pengiriman tambahan, hanya berdasarkan permintaan yang valid
      tambahan = true;
      const req = asset.additionalRequest;
      if (!req || req.status !== REQUEST_STATUS.MENUNGGU) {
        this._fail('BR4',
          'pengiriman tambahan memerlukan permintaan tambahan yang valid');
      }
      const sisaPermintaan = req.qty - req.qtyTerpenuhi;
      if (qty > sisaPermintaan) {
        this._fail('BR4',
          `qty (${qty}) melebihi sisa permintaan tambahan (${sisaPermintaan})`);
      }
      if (asset.qtyDikirim + qty > asset.qtyBOM) {
        this._fail('BR2', 'total pengiriman melebihi qtyBOM');
      }
      asset.qtyDikirim += qty;
      req.qtyTerpenuhi += qty;
      if (req.qtyTerpenuhi === req.qty) req.status = REQUEST_STATUS.DIPENUHI;
    }
    if (hash) asset.docHash = hash;
    asset.status = STATUS.DIKIRIM;
    return this._finish(ctx, asset, 'recordShipment', EVENTS.SHIPPED,
      { allocationId, qtyDikirim: asset.qtyDikirim, tambahan });
  }

  // ---------------------------------------------------------------
  // 3. confirmReceipt (Vendor) - kuantitas kumulatif
  // ---------------------------------------------------------------
  async confirmReceipt(ctx, allocationId, qtyDiterima) {
    const asset = await this._load(ctx, allocationId);
    this._requireOwnerVendor(ctx, asset); // BR1
    this._assertStatus(asset, [STATUS.DIKIRIM], 'confirmReceipt'); // BR3
    const qty = this._qty(qtyDiterima, 'qtyDiterima'); // BR7
    if (qty > asset.qtyDikirim) {
      this._fail('BR2',
        `qtyDiterima (${qty}) melebihi qtyDikirim (${asset.qtyDikirim})`);
    }
    if (qty < asset.qtyDiterima) {
      this._fail('BR2', 'qtyDiterima kumulatif tidak boleh berkurang');
    }
    asset.qtyDiterima = qty;
    asset.status = STATUS.DITERIMA;
    await this._save(ctx, asset, 'confirmReceipt');
    this._emit(ctx, EVENTS.RECEIVED, { allocationId, qtyDiterima: qty });
    return JSON.stringify(asset);
  }

  // ---------------------------------------------------------------
  // 4. recordUsage (Vendor) - kuantitas kumulatif
  // ---------------------------------------------------------------
  async recordUsage(ctx, allocationId, qtyDigunakan) {
    const asset = await this._load(ctx, allocationId);
    this._requireOwnerVendor(ctx, asset);
    this._assertStatus(asset, [STATUS.DITERIMA], 'recordUsage');
    const qty = this._qty(qtyDigunakan, 'qtyDigunakan');
    if (qty > asset.qtyDiterima) {
      this._fail('BR2',
        `qtyDigunakan (${qty}) melebihi qtyDiterima (${asset.qtyDiterima})`);
    }
    if (qty < asset.qtyDigunakan) {
      this._fail('BR2', 'qtyDigunakan kumulatif tidak boleh berkurang');
    }
    asset.qtyDigunakan = qty;
    asset.status = STATUS.DIGUNAKAN;
    return this._finish(ctx, asset, 'recordUsage', EVENTS.USAGE,
      { allocationId, qtyDigunakan: qty });
  }

  // ---------------------------------------------------------------
  // 5. reportRemaining (Vendor) - laporan awal atau revisi
  // ---------------------------------------------------------------
  async reportRemaining(ctx, allocationId, qtySisa) {
    const asset = await this._load(ctx, allocationId);
    this._requireOwnerVendor(ctx, asset);
    this._assertStatus(asset, [STATUS.DIGUNAKAN, STATUS.SELISIH],
      'reportRemaining');
    const qty = this._qty(qtySisa, 'qtySisa');
    if (qty > asset.qtyDiterima) {
      this._fail('BR2',
        `qtySisa (${qty}) melebihi qtyDiterima (${asset.qtyDiterima})`);
    }
    asset.qtySisa = qty;
    asset.status = STATUS.SISA_DILAPORKAN;
    return this._finish(ctx, asset, 'reportRemaining', EVENTS.REMAINING,
      { allocationId, qtySisa: qty });
  }

  // ---------------------------------------------------------------
  // 6. requestAdditional (Vendor)
  // ---------------------------------------------------------------
  async requestAdditional(ctx, allocationId, qty, alasan) {
    const asset = await this._load(ctx, allocationId);
    this._requireOwnerVendor(ctx, asset);
    this._assertStatus(asset, [STATUS.DIGUNAKAN], 'requestAdditional', 'BR4');
    const n = this._qty(qty, 'qty permintaan', { positive: true });
    if (typeof alasan !== 'string' || alasan.trim() === '') {
      this._fail('BR4', 'alasan permintaan tambahan wajib diisi');
    }
    const existing = asset.additionalRequest;
    if (existing && existing.status === REQUEST_STATUS.MENUNGGU) {
      this._fail('BR4', 'masih ada permintaan tambahan yang menunggu');
    }
    const kekurangan = asset.qtyBOM - asset.qtyDikirim;
    if (n > kekurangan) {
      this._fail('BR4',
        `qty (${n}) melebihi kekurangan terhadap BOM (${kekurangan})`);
    }
    asset.additionalRequest = {
      qty: n,
      alasan: alasan.trim(),
      status: REQUEST_STATUS.MENUNGGU,
      qtyTerpenuhi: 0,
      requestedAt: this._now(ctx),
    };
    // status aset tetap DIGUNAKAN
    return this._finish(ctx, asset, 'requestAdditional', EVENTS.REQUESTED,
      { allocationId, qty: n, alasan: alasan.trim() });
  }

  // ---------------------------------------------------------------
  // 7. verifyReconciliation (Dama Kara)
  // ---------------------------------------------------------------
  async verifyReconciliation(ctx, allocationId) {
    this._requireDamaKara(ctx);
    const asset = await this._load(ctx, allocationId);
    this._assertStatus(asset, [STATUS.SISA_DILAPORKAN],
      'verifyReconciliation');
    const selisih = asset.qtyDiterima - (asset.qtyDigunakan + asset.qtySisa);
    asset.selisih = selisih;
    asset.status = selisih === 0 ? STATUS.TERVERIFIKASI : STATUS.SELISIH; // BR5
    await this._save(ctx, asset, 'verifyReconciliation');
    // Transaksi yang melempar error ditolak dan tidak masuk ledger, sehingga
    // hasil SELISIH dicatat sebagai transaksi sukses agar menjadi bukti.
    this._emit(ctx, selisih === 0 ? EVENTS.VERIFIED : EVENTS.DISCREPANCY,
      { allocationId, selisih });
    return JSON.stringify(asset);
  }

  // ---------------------------------------------------------------
  // 8. recordReturn (Dama Kara) - boleh bertahap
  // ---------------------------------------------------------------
  async recordReturn(ctx, allocationId, qtyDikembalikan, docHash) {
    this._requireDamaKara(ctx);
    const a = await this._load(ctx, allocationId);
    this._assertStatus(a, [STATUS.TERVERIFIKASI], 'recordReturn');
    const q = this._qty(qtyDikembalikan, 'qtyDikembalikan');
    const hash = this._assertHash(docHash);
    const outstanding = a.qtySisa - a.qtyDikembalikan;
    if (q > outstanding || (q === 0 && outstanding > 0)) {
      this._fail('BR6',
        'Jumlah kembali harus positif dan tidak melebihi sisa belum dikembalikan');
    }
    a.qtyDikembalikan += q;
    if (hash) a.docHash = hash;
    if (a.qtyDikembalikan === a.qtySisa) {
      a.status = STATUS.SELESAI;
    }
    return this._finish(ctx, a, 'recordReturn', EVENTS.RETURNED,
      { allocationId, qtyDikembalikan: a.qtyDikembalikan, status: a.status });
  }

  // ---------------------------------------------------------------
  // 9. queryAllocation
  // ---------------------------------------------------------------
  async queryAllocation(ctx, allocationId) {
    const asset = await this._load(ctx, allocationId);
    this._requireReadAccess(ctx, asset);
    return JSON.stringify(asset);
  }

  // ---------------------------------------------------------------
  // 10. getHistory
  // ---------------------------------------------------------------
  async getHistory(ctx, allocationId) {
    const asset = await this._load(ctx, allocationId);
    this._requireReadAccess(ctx, asset);
    const iterator = await ctx.stub.getHistoryForKey(allocationId);
    const history = [];
    try {
      let res = await iterator.next();
      while (!res.done) {
        const item = res.value;
        history.push({
          txId: item.txId,
          timestamp: this._tsToIso(item.timestamp),
          isDelete: Boolean(item.isDelete),
          value: item.value && item.value.length
            ? JSON.parse(Buffer.from(item.value).toString('utf8'))
            : null,
        });
        res = await iterator.next();
      }
    } finally {
      await iterator.close();
    }
    return JSON.stringify(history);
  }

  // ===============================================================
  // Fungsi bantu
  // ===============================================================

  _caller(ctx) {
    const mspId = ctx.clientIdentity.getMSPID();
    if (MSP.DAMA_KARA.includes(mspId)) {
      return { role: 'DAMA_KARA', mspId, vendorId: null };
    }
    if (MSP.VENDOR.includes(mspId)) {
      const vendorId = ctx.clientIdentity.getAttributeValue('vendorId');
      if (!vendorId || !VENDORS.includes(vendorId)) {
        this._fail('BR1', 'Identitas vendor tidak memiliki vendorId valid');
      }
      return { role: 'VENDOR', mspId, vendorId };
    }
    return this._fail('BR1', `MSP ${mspId} tidak memiliki hak akses`);
  }

  _requireDamaKara(ctx) {
    const caller = this._caller(ctx);
    if (caller.role !== 'DAMA_KARA') {
      this._fail('BR1', 'Fungsi ini hanya dapat dijalankan oleh Dama Kara');
    }
    return caller;
  }

  _requireOwnerVendor(ctx, asset) {
    const caller = this._caller(ctx);
    if (caller.role !== 'VENDOR') {
      this._fail('BR1', 'Fungsi ini hanya dapat dijalankan oleh vendor');
    }
    if (caller.vendorId !== asset.vendorId) {
      this._fail('BR1',
        `Vendor ${caller.vendorId} tidak berhak atas alokasi milik ${asset.vendorId}`);
    }
    return caller;
  }

  _requireReadAccess(ctx, asset) {
    const caller = this._caller(ctx);
    if (caller.role === 'DAMA_KARA') return caller;
    if (caller.vendorId !== asset.vendorId) {
      this._fail('BR1',
        `Vendor ${caller.vendorId} tidak berhak membaca alokasi milik ${asset.vendorId}`);
    }
    return caller;
  }

  _actor(caller) {
    return caller.vendorId ? `${caller.mspId}/${caller.vendorId}` : caller.mspId;
  }

  async _exists(ctx, key) {
    const data = await ctx.stub.getState(key);
    return Boolean(data && data.length > 0);
  }

  async _load(ctx, allocationId) {
    this._assertId(allocationId, 'allocationId');
    const data = await ctx.stub.getState(allocationId);
    if (!data || data.length === 0) {
      this._fail('DATA', `Alokasi ${allocationId} tidak ditemukan`);
    }
    return JSON.parse(Buffer.from(data).toString('utf8'));
  }

  async _save(ctx, asset, action) {
    const caller = this._caller(ctx);
    asset.updatedAt = this._now(ctx);
    asset.updatedBy = this._actor(caller);
    asset.lastAction = action;
    await ctx.stub.putState(asset.allocationId,
      Buffer.from(JSON.stringify(asset)));
  }

  _emit(ctx, name, payload) {
    ctx.stub.setEvent(name, Buffer.from(JSON.stringify(payload)));
  }

  async _finish(ctx, asset, action, eventName, payload) {
    await this._save(ctx, asset, action);
    this._emit(ctx, eventName, payload);
    return JSON.stringify(asset);
  }

  _assertStatus(asset, allowed, fnName, code = 'BR3') {
    if (!allowed.includes(asset.status)) {
      this._fail(code,
        `${fnName} tidak dapat dijalankan pada status ${asset.status} ` +
        `(diizinkan: ${allowed.join(', ')})`);
    }
  }

  _qty(value, name, opts = {}) {
    if (value === undefined || value === null ||
      String(value).trim() === '') {
      this._fail('BR7', `${name} wajib diisi`);
    }
    const n = Number(value);
    if (!Number.isSafeInteger(n) || n < 0) {
      this._fail('BR7', `${name} harus bilangan bulat tidak negatif`);
    }
    if (opts.positive && n === 0) {
      this._fail('BR7', `${name} harus lebih besar dari 0`);
    }
    return n;
  }

  _assertId(value, name) {
    if (typeof value !== 'string' || !ID_PATTERN.test(value)) {
      this._fail('BR7',
        `${name} tidak valid (huruf, angka, "-" atau "_", maksimal 64 karakter)`);
    }
  }

  _assertHash(value) {
    if (value === undefined || value === null || value === '') return null;
    if (typeof value !== 'string' || !HASH_PATTERN.test(value)) {
      this._fail('BR7', 'docHash harus berupa SHA-256 heksadesimal 64 karakter');
    }
    return value.toLowerCase();
  }

  _comboKey(orderId, vendorId, materialId) {
    return `COMBO~${orderId}~${vendorId}~${materialId}`;
  }

  _tsToIso(ts) {
    const rawSeconds = ts && ts.seconds;
    const seconds = rawSeconds && typeof rawSeconds.toNumber === 'function'
      ? rawSeconds.toNumber()
      : Number(rawSeconds || 0);
    const nanos = Number((ts && ts.nanos) || 0);
    return new Date(seconds * 1000 + Math.floor(nanos / 1e6)).toISOString();
  }

  // Waktu diambil dari timestamp transaksi agar identik pada semua endorser
  _now(ctx) {
    return this._tsToIso(ctx.stub.getTxTimestamp());
  }

  _fail(code, message) {
    throw new Error(`[${code}] ${message}`);
  }
}

module.exports = MaterialTraceContract;
