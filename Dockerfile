# The free Render service: backend and ML in one 512 MB instance.
#   docker build -t fleetguard . && docker run -p 5000:5000 -e JWT_SECRET=$(openssl rand -hex 32) fleetguard
FROM node:22-trixie-slim AS build
WORKDIR /app/backend
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
COPY backend/package*.json ./
RUN npm ci
COPY backend/ ./
# Prisma fixes the database type when it builds its client, so build both and let start.sh choose.
RUN mkdir -p prisma/postgresql prisma-clients \
 && sed 's/provider = "sqlite"/provider = "postgresql"/' prisma/schema.prisma > prisma/postgresql/schema.prisma \
 && cp -r prisma/migrations prisma/postgresql/migrations \
 && npx prisma generate --schema prisma/postgresql/schema.prisma && cp -r node_modules/.prisma/client prisma-clients/postgresql \
 && npx prisma generate && npm run build \
 && DATABASE_URL=file:/app/backend/prisma/empty.db npx prisma db push --skip-generate \
 && npm prune --omit=dev && npx prisma generate

FROM node:22-trixie-slim
RUN apt-get update && apt-get install -y --no-install-recommends openssl python3 python3-venv libgomp1 && rm -rf /var/lib/apt/lists/*
RUN python3 -m venv /venv
ENV PATH=/venv/bin:$PATH NODE_ENV=production OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 MALLOC_ARENA_MAX=2 PYTHONDONTWRITEBYTECODE=1
COPY ml/requirements.txt /tmp/requirements.txt
RUN pip install --no-cache-dir -r /tmp/requirements.txt
# start.sh picks the database client, and "prisma migrate" refuses to run unless it may write to its own folders.
# So the app user owns node_modules, while the code itself stays read-only for it.
COPY --from=build --chown=node:node /app/backend/node_modules /app/backend/node_modules
COPY --from=build /app/backend/dist /app/backend/dist
COPY --from=build /app/backend/prisma /app/backend/prisma
COPY --from=build /app/backend/prisma-clients /app/backend/prisma-clients
COPY backend/package.json /app/backend/
COPY ml/src/app.py ml/src/predict.py /app/ml/src/
COPY ml/fleetguard_ml /app/ml/fleetguard_ml
COPY ml/artifacts /app/ml/artifacts
COPY ml/knowledge /app/ml/knowledge
COPY ml/experiments/results /app/ml/experiments/results
COPY deploy/start.sh /app/start.sh
USER node
EXPOSE 5000
HEALTHCHECK --interval=30s --timeout=5s --start-period=120s CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||5000)+'/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
# Through sh, because the file is not marked executable when it was committed on Windows.
CMD ["sh", "/app/start.sh"]
