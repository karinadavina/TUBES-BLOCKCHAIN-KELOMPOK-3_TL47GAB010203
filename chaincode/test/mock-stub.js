'use strict';

// Simulasi ledger Fabric secara lokal (in-memory) untuk menguji chaincode
// tanpa jaringan. Transaksi yang melempar error tidak mengubah state.

class MockIdentity {
  constructor(name, mspId, attrs = {}) {
    this.name = name;
    this.mspId = mspId;
    this.attrs = attrs;
  }

  getMSPID() { return this.mspId; }

  getAttributeValue(key) {
    return Object.prototype.hasOwnProperty.call(this.attrs, key)
      ? this.attrs[key] : null;
  }

  getID() { return `x509::CN=${this.name}`; }
}

const vendorId = (n) => `VND${String(n).padStart(2, '0')}`;

const IDENTITIES = {
  damaKara: new MockIdentity('admin-damakara', 'Org1MSP'),
  vendor: (n) => new MockIdentity(`vendor${String(n).padStart(2, '0')}`,
    'Org2MSP', { vendorId: vendorId(n) }),
  vendorTanpaAtribut: new MockIdentity('vendor-tanpa-atribut', 'Org2MSP'),
  luarJaringan: new MockIdentity('org-lain', 'Org3MSP'),
};

class TxStub {
  constructor(ledger, txId, seconds) {
    this.ledger = ledger;
    this.txId = txId;
    this.seconds = seconds;
    this.writes = new Map();
    this.event = null;
  }

  async getState(key) {
    const v = this.writes.has(key) ? this.writes.get(key)
      : this.ledger.state.get(key);
    return v ? Buffer.from(v) : Buffer.alloc(0);
  }

  async putState(key, value) { this.writes.set(key, Buffer.from(value)); }

  getTxID() { return this.txId; }

  getTxTimestamp() {
    const s = this.seconds;
    return { seconds: { toNumber: () => s }, nanos: 0 };
  }

  setEvent(name, payload) {
    this.event = { name, payload: Buffer.from(payload).toString('utf8') };
  }

  async getHistoryForKey(key) {
    const items = [...(this.ledger.history.get(key) || [])];
    let i = 0;
    return {
      next: async () => (i < items.length
        ? { value: items[i++], done: false }
        : { value: undefined, done: true }),
      close: async () => {},
    };
  }
}

class MockLedger {
  constructor(contract) {
    this.contract = contract;
    this.state = new Map();
    this.history = new Map();
    this.events = [];
    this.txCount = 0;
    this.clock = Date.UTC(2026, 11, 1) / 1000;
  }

  async _run(identity, fn, args, commit) {
    if (typeof this.contract[fn] !== 'function' || fn.startsWith('_')) {
      throw new Error(`Fungsi ${fn} tidak ada pada chaincode`);
    }
    this.txCount += 1;
    this.clock += 60;
    const txId = `tx${String(this.txCount).padStart(4, '0')}`;
    const stub = new TxStub(this, txId, this.clock);
    const ctx = { stub, clientIdentity: identity };
    const out = await this.contract[fn](ctx, ...args.map((a) => String(a)));
    if (commit) {
      for (const [key, value] of stub.writes) {
        this.state.set(key, value);
        if (!this.history.has(key)) this.history.set(key, []);
        this.history.get(key).push({
          txId,
          timestamp: { seconds: { toNumber: () => stub.seconds }, nanos: 0 },
          isDelete: false,
          value,
        });
      }
      if (stub.event) this.events.push({ txId, ...stub.event });
    }
    return out;
  }

  submit(identity, fn, ...args) { return this._run(identity, fn, args, true); }

  evaluate(identity, fn, ...args) { return this._run(identity, fn, args, false); }

  historyLength(key) { return (this.history.get(key) || []).length; }

  snapshot() {
    const entries = [...this.state.entries()]
      .map(([k, v]) => [k, v.toString('utf8')]);
    let total = 0;
    for (const h of this.history.values()) total += h.length;
    return JSON.stringify({ entries, total, events: this.events.length });
  }
}

module.exports = { MockLedger, MockIdentity, IDENTITIES, vendorId };
