#!/bin/sh
# One container, two processes: the Python service on localhost, and the Node server on $PORT.
set -e
cd /app/backend

case "$DATABASE_URL" in
  postgres*)
    # An outside database such as Supabase: bring the tables up to date, and fill them only when empty.
    cp -r prisma-clients/postgresql/. node_modules/.prisma/client/
    node node_modules/prisma/build/index.js migrate deploy --schema prisma/postgresql/schema.prisma
    if [ "$SEED_DEMO" = "true" ]; then node dist/prisma/seed.js || echo "seed skipped"; fi
    ;;
  *)
    # The disk is wiped on every restart, so build the demo database afresh from the empty template in the image.
    export DATABASE_URL="file:/tmp/fleetguard.db"
    if [ ! -f /tmp/fleetguard.db ]; then
      cp prisma/empty.db /tmp/fleetguard.db
      node dist/prisma/seed.js
    fi
    ;;
esac

# Restart the Python service if it ever stops. Alerts do not depend on it.
(cd /app/ml && while true; do python3 src/app.py || true; echo "ml service stopped, restarting"; sleep 3; done) &

exec node --max-old-space-size=${NODE_HEAP_MB:-200} dist/src/server.js
