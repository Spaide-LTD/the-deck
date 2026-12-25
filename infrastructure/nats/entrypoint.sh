#!/bin/sh
set -eu

token_file=/run/secrets/nats-auth-token
if [ ! -r "$token_file" ]; then
  echo "NATS auth token secret is unavailable." >&2
  exit 1
fi

token="$(cat "$token_file")"
case "$token" in
  ""|*[!A-Za-z0-9._~-]*)
    echo "NATS auth token must contain only URL-safe characters." >&2
    exit 1
    ;;
esac

umask 077
printf 'port: 4222\nhttp: 8222\njetstream { store_dir: "/data" }\nauthorization { token: "%s" }\n' \
  "$token" > /tmp/nats.conf
exec nats-server --config /tmp/nats.conf
