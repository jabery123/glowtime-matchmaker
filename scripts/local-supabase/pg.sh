#!/bin/bash
# Local Postgres for the local Supabase stand-in (port 54329, trust auth, data under ./data).
B=${LOCALSB:-$HOME/localsb}/node_modules/@embedded-postgres/linux-arm64/native/bin
D=${LOCALSB:-$HOME/localsb}/data
case "$1" in
  init) rm -rf $D; $B/initdb -D $D -U postgres --auth=trust -E UTF8 --no-locale >/dev/null ;;
  start) $B/pg_ctl -D $D -o "-p 54329 -k /tmp -c listen_addresses=127.0.0.1" -w -l ${LOCALSB:-$HOME/localsb}/pg.log start >/dev/null && echo pg-up ;;
  stop) $B/pg_ctl -D $D -m fast -w stop >/dev/null; echo pg-down ;;
esac
