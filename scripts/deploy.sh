#!/usr/bin/env bash
# Menjalankan test network Fabric (2 organisasi + CA), membuat channel "damakara",
# dan men-deploy chaincode materialtrace dengan endorsement AND(Org1, Org2).
# Prasyarat: Docker, fabric-samples (v2.5.x) beserta binary dan image Docker.
set -euo pipefail

FABRIC_SAMPLES="${FABRIC_SAMPLES:-$HOME/fabric-samples}"
CC_PATH="$(cd "$(dirname "$0")/../chaincode" && pwd)"

cd "$FABRIC_SAMPLES/test-network"
./network.sh down
./network.sh up createChannel -c damakara -ca
./network.sh deployCC -c damakara -ccn materialtrace -ccp "$CC_PATH" \
  -ccl javascript -ccv 1.0 -ccs 1 \
  -ccep "AND('Org1MSP.peer','Org2MSP.peer')"
