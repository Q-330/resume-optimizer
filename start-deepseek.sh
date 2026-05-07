#!/bin/bash
cd /c/Users/54853/WorkBuddy/2026-05-07-task-5
export DEEPEK_API_KEY="sk-c457c9ad86b5480b98945d1dd728ec96"
export DEEPEK_MODEL="deepseek-chat"
pkill -9 -f "node server.js" 2>/dev/null
sleep 1
node server.js > /tmp/resume.log 2>&1 &
echo "Server starting, PID: $!"
sleep 2
curl -s http://localhost:3000/api/health
echo ""
tail -5 /tmp/resume.log
