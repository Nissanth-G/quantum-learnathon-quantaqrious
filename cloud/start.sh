#!/usr/bin/env bash
# Starts the cloud renderer in the background if it isn't already running.
# Called after the codespace is created, every time it starts, and every time you open it, so one of them always works.
cd "$(dirname "$0")"
if pgrep -f "node server.js" > /dev/null; then
  echo "Factory cloud renderer is already running on port 7860."
  exit 0
fi
nohup setsid node server.js > /tmp/factory-cloud.log 2>&1 < /dev/null &
sleep 1
echo "Factory cloud renderer starting on port 7860. Log: /tmp/factory-cloud.log"
