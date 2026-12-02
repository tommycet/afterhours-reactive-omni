#!/usr/bin/env bash
set -euo pipefail

ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
cd "$ROOT"
CONFIG=${1:-config/deployments.20261123.json}
EVIDENCE_DIR=$(dirname "$CONFIG" | sed 's#^config#evidence/live#')/$(basename "$CONFIG" .json | sed 's#^deployments\.##')

if [[ -f .env ]]; then
  set -a
  source .env
  set +a
fi
: "${BASE_RPC:?BASE_RPC is required}"
: "${REACTIVE_RPC:?REACTIVE_RPC is required}"
: "${UNICHAIN_RPC:?UNICHAIN_RPC is required}"

ORIGIN=$(jq -r '.origin.session' "$CONFIG" | tr 'A-F' 'a-f')
COORDINATOR=$(jq -r '.reactive.coordinator' "$CONFIG" | tr 'A-F' 'a-f')
BOOK=$(jq -r '.destination.book' "$CONFIG" | tr 'A-F' 'a-f')
COLLATERAL=$(jq -r '.destination.collateral' "$CONFIG" | tr 'A-F' 'a-f')
CALLBACK_PROXY=$(jq -r '.destination.callbackProxy' "$CONFIG" | tr 'A-F' 'a-f')
REACTIVE_SYSTEM=$(printf '%s' "$REACTIVE_SYSTEM" | tr 'A-F' 'a-f')
COUNT=0
TEMP=$(mktemp)
trap 'rm -f "$TEMP"' EXIT

for FILE in "$EVIDENCE_DIR"/*.json; do
  if ! jq -e 'type == "object" and has("status") and has("transactionHash")' "$FILE" >/dev/null; then
    continue
  fi
  NAME=$(basename "$FILE")
  TO=$(jq -r '.to // "null"' "$FILE")
  if [[ "$TO" == "$ORIGIN" || "$NAME" == *base-receipt* ]]; then
    RPC=$BASE_RPC
  elif [[ "$TO" == "$COORDINATOR" || "$TO" == "$REACTIVE_SYSTEM" || "$NAME" == deployment-reactive.* ]]; then
    RPC=$REACTIVE_RPC
  elif [[ "$TO" == "$BOOK" || "$TO" == "$COLLATERAL" || "$TO" == "$CALLBACK_PROXY" || "$NAME" == deployment-destination-* || "$NAME" == deployment-collateral-* ]]; then
    RPC=$UNICHAIN_RPC
  elif [[ "$NAME" == deployment-origin.* ]]; then
    RPC=$BASE_RPC
  else
    printf 'Unrouted receipt: %s to=%s\n' "$NAME" "$TO" >&2
    exit 1
  fi

  TX=$(jq -r '.transactionHash' "$FILE")
  cast rpc eth_getTransactionReceipt "$TX" --rpc-url "$RPC" > "$TEMP"
  jq -e --arg tx "$TX" '.status == "0x1" and .transactionHash == $tx' "$TEMP" >/dev/null
  LOCAL_BLOCK=$(jq -r '.blockNumber' "$FILE")
  REMOTE_BLOCK=$(jq -r '.blockNumber' "$TEMP")
  if [[ "$LOCAL_BLOCK" == 0x* ]]; then
    LOCAL_BLOCK=$(cast to-dec "$LOCAL_BLOCK")
  fi
  REMOTE_BLOCK=$(cast to-dec "$REMOTE_BLOCK")
  [[ "$LOCAL_BLOCK" == "$REMOTE_BLOCK" ]]
  COUNT=$((COUNT + 1))
done

printf 'Independently verified successful receipts: %s\n' "$COUNT"
