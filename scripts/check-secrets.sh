#!/usr/bin/env bash
# scripts/check-secrets.sh — is any value from a local .env file in the Git history?
# Searches every commit of every branch, in plain form and in base64.
# Prints names and commits, never a value.
set -u
found=0
checked=0
for f in .env*; do
  [ -f "$f" ] || continue
  [ "$f" = ".env.example" ] && continue
  while IFS='=' read -r name value; do
    value=${value%$'\r'}
    [ -z "$name" ] && continue
    case "$name" in \#*) continue ;; esac
    [ -z "$value" ] && continue
    checked=$((checked + 1))
    b64=$(printf %s "$value" | base64 -w0)
    commits=$( { git log --all --format=%h -S"$value"
                 git log --all --format=%h -S"$b64"; } | sort -u | tr '\n' ' ')
    if [ -n "$commits" ]; then
      echo "FOUND $name from $f is in commit(s): $commits"
      found=1
    fi
  done < "$f"
done
if [ "$checked" -eq 0 ]; then
  echo "no values: no .env files with values in this folder"
  exit 2
fi
if [ "$found" -eq 0 ]; then
  echo "clean: $checked value(s) checked against every commit of every branch"
  exit 0
fi
exit 1
