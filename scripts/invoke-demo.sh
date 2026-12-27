#!/usr/bin/env bash
# Menjalankan Skenario A (ALC-HB-001, VND01) pada test network, lalu mencoba
# transaksi yang harus ditolak (vendor lain membaca, pengembalian berlebih).
# Jalankan setelah deploy.sh dan register-vendors.sh.
set -uo pipefail

FABRIC_SAMPLES="${FABRIC_SAMPLES:-$HOME/fabric-samples}"
TN="$FABRIC_SAMPLES/test-network"
export PATH="$FABRIC_SAMPLES/bin:$PATH"
export FABRIC_CFG_PATH="$FABRIC_SAMPLES/config"
cd "$TN"

export CORE_PEER_TLS_ENABLED=true
ORG1="$PWD/organizations/peerOrganizations/org1.example.com"
ORG2="$PWD/organizations/peerOrganizations/org2.example.com"
P1="$ORG1/peers/peer0.org1.example.com/tls/ca.crt"
P2="$ORG2/peers/peer0.org2.example.com/tls/ca.crt"
ORDERER_CA="$PWD/organizations/ordererOrganizations/example.com/orderers/orderer.example.com/msp/tlscacerts/tlsca.example.com-cert.pem"

as_damakara() {
  export CORE_PEER_LOCALMSPID=Org1MSP
  export CORE_PEER_ADDRESS=localhost:7051
  export CORE_PEER_TLS_ROOTCERT_FILE=$P1
  export CORE_PEER_MSPCONFIGPATH=$ORG1/users/Admin@org1.example.com/msp
}
as_vendor() {
  export CORE_PEER_LOCALMSPID=Org2MSP
  export CORE_PEER_ADDRESS=localhost:9051
  export CORE_PEER_TLS_ROOTCERT_FILE=$P2
  export CORE_PEER_MSPCONFIGPATH=$ORG2/users/$1@org2.example.com/msp
}

args_json() { local a=""; for x in "$@"; do a+="\"$x\","; done; echo "[${a%,}]"; }

call() { # transaksi (diendorse peer Org1 dan Org2)
  local fn=$1; shift
  echo ">>> invoke $fn $*"
  peer chaincode invoke -o localhost:7050 --ordererTLSHostnameOverride orderer.example.com \
    --tls --cafile "$ORDERER_CA" -C damakara -n materialtrace \
    --peerAddresses localhost:7051 --tlsRootCertFiles "$P1" \
    --peerAddresses localhost:9051 --tlsRootCertFiles "$P2" \
    -c "{\"function\":\"$fn\",\"Args\":$(args_json "$@")}"
}
query() {
  echo ">>> query $1 $2"
  peer chaincode query -C damakara -n materialtrace -c "{\"function\":\"$1\",\"Args\":$(args_json "$2")}"
}

as_damakara
call createAllocation ALC-HB-001 ORD-001 VND01 HOOK_BAR 639 ""
call recordShipment ALC-HB-001 600 ""
as_vendor vendor01
call confirmReceipt ALC-HB-001 600
sleep 2
echo "--- vendor02 membaca alokasi VND01 (harus ditolak, BR1) ---"
as_vendor vendor02
query queryAllocation ALC-HB-001
as_vendor vendor01
call recordUsage ALC-HB-001 550
call reportRemaining ALC-HB-001 50
as_damakara
call verifyReconciliation ALC-HB-001
echo "--- pengembalian 51 dari sisa 50 (harus ditolak, BR6) ---"
call recordReturn ALC-HB-001 51 ""
call recordReturn ALC-HB-001 50 ""
sleep 2
query queryAllocation ALC-HB-001
query getHistory ALC-HB-001
