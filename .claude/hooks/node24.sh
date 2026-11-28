#!/bin/bash
# Cloud containers put Node 22 first on PATH; this project needs Node 24
# (package.json engines). Put Node 24 first for every Bash command the session runs.
NODE24=/opt/node24/bin
if [ -n "$CLAUDE_ENV_FILE" ] && [ -x "$NODE24/node" ]; then
  echo "export PATH=\"$NODE24:\$PATH\"" >> "$CLAUDE_ENV_FILE"
fi
exit 0
