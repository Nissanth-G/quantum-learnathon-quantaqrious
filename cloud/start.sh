#!/usr/bin/env bash
# Starts the cloud renderer in the background (used when the codespace starts).
cd "$(dirname "$0")"
pkill -f "node server.js" 2>/dev/null || true
setsid nohup node server.js > /tmp/factory-cloud.log 2>&1 < /dev/null &
echo "Factory cloud renderer starting on port 7860. Log: /tmp/factory-cloud.log"
