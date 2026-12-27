'use strict';

// Status siklus hidup aset AlokasiMaterial (Bab IV, Tabel 4.2)
const STATUS = Object.freeze({
  DIALOKASIKAN: 'DIALOKASIKAN',
  DIKIRIM: 'DIKIRIM',
  DITERIMA: 'DITERIMA',
  DIGUNAKAN: 'DIGUNAKAN',
  SISA_DILAPORKAN: 'SISA_DILAPORKAN',
  TERVERIFIKASI: 'TERVERIFIKASI',
  SELISIH: 'SELISIH',
  SELESAI: 'SELESAI',
});

// Status permintaan tambahan material
const REQUEST_STATUS = Object.freeze({
  MENUNGGU: 'MENUNGGU',
  DIPENUHI: 'DIPENUHI',
});

// MSP yang dikenali. Org1 = Dama Kara, Org2 = vendor (test network Fabric Samples)
const MSP = Object.freeze({
  DAMA_KARA: ['Org1MSP', 'DamaKaraMSP'],
  VENDOR: ['Org2MSP', 'VendorMSP'],
});

const MATERIALS = Object.freeze(
  ['KANCING', 'RESLETING', 'LABEL', 'STOPPER', 'HOOK_BAR']);

// VND01 sampai VND10
const VENDORS = Object.freeze(
  Array.from({ length: 10 },
    (_, i) => `VND${String(i + 1).padStart(2, '0')}`));

// Sembilan event chaincode
const EVENTS = Object.freeze({
  CREATED: 'AllocationCreated',
  SHIPPED: 'MaterialShipped',
  RECEIVED: 'ReceiptConfirmed',
  USAGE: 'UsageRecorded',
  REMAINING: 'RemainingReported',
  REQUESTED: 'AdditionalRequested',
  VERIFIED: 'ReconciliationVerified',
  DISCREPANCY: 'DiscrepancyDetected',
  RETURNED: 'MaterialReturned',
});

module.exports = { STATUS, REQUEST_STATUS, MSP, MATERIALS, VENDORS, EVENTS };
