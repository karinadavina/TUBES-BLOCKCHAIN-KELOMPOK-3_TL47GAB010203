#!/usr/bin/env bash
# Mendaftarkan identitas vendor01..vendor10 pada CA Org2 dengan atribut
# vendorId=VND01..VND10 (atribut dimasukkan ke sertifikat, :ecert).
# Jalankan setelah deploy.sh (network harus berjalan dengan opsi -ca).
set -euo pipefail

FABRIC_SAMPLES="${FABRIC_SAMPLES:-$HOME/fabric-samples}"
TN="$FABRIC_SAMPLES/test-network"
ORG2_DIR="$TN/organizations/peerOrganizations/org2.example.com"
CA_CERT="$TN/organizations/fabric-ca/org2/ca-cert.pem"

export PATH="$FABRIC_SAMPLES/bin:$PATH"
export FABRIC_CA_CLIENT_HOME="$ORG2_DIR"

for i in $(seq 1 10); do
  n=$(printf "%02d" "$i")
  name="vendor$n"
  fabric-ca-client register --caname ca-org2 --id.name "$name" \
    --id.secret "${name}pw" --id.type client \
    --id.attrs "vendorId=VND$n:ecert" --tls.certfiles "$CA_CERT"
  fabric-ca-client enroll -u "https://$name:${name}pw@localhost:8054" \
    --caname ca-org2 -M "$ORG2_DIR/users/$name@org2.example.com/msp" \
    --tls.certfiles "$CA_CERT"
  cp "$ORG2_DIR/msp/config.yaml" \
    "$ORG2_DIR/users/$name@org2.example.com/msp/config.yaml"
done
echo "Vendor01 sampai vendor10 terdaftar."
