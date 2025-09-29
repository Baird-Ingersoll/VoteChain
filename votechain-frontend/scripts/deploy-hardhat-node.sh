#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR=$(cd "$(dirname "$0")"/.. && pwd)
HARDHAT_DIR="$ROOT_DIR/../votechain-hardhat"

pushd "$HARDHAT_DIR" >/dev/null
if ! pgrep -f "hardhat node" >/dev/null; then
  nohup npx hardhat node >/tmp/votechain-hardhat-node.log 2>&1 &
  sleep 2
fi
npx hardhat deploy --network localhost | cat
popd >/dev/null





