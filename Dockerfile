# Release images (DEP-01, D-116). Targets from one build:
#   api     NestJS runtime (non-root, production deps only)
#   migrate roles + forward migrations (db/tools/migrate.mjs); never packages db/seed or reset (guard.mjs)
#   web     Caddy serving the built SPA and proxying /api to the api container (same origin, ADR-P09)
#   seed    one-time synthetic seed of an online environment (DEP-03); only run by hand
# Build: docker build --target api -t sa-api .   (likewise --target migrate / --target web)

ARG NODE_IMAGE=node:22.23.2-bookworm-slim@sha256:48e4b67d85f87bd551df43704e24d252f56cc5f8e9718841aace50f19948f0f9
ARG CADDY_IMAGE=caddy:2.11.7-alpine@sha256:e70b164da81ef698b3ad19af799ea6086ce6d9e48ed4079eb9fe26f6fbf14ee5

# ---- full install + build -------------------------------------------------------------------
FROM ${NODE_IMAGE} AS build
ENV SCARF_ANALYTICS=false DO_NOT_TRACK=1
WORKDIR /repo
COPY package.json package-lock.json .npmrc ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
RUN npm ci --no-audit --no-fund
COPY tsconfig.base.json ./
COPY apps/api apps/api
COPY apps/web apps/web
RUN npm run build -w apps/api && npm run build -w apps/web

# ---- production dependencies of the api workspace only ---------------------------------------
FROM ${NODE_IMAGE} AS prod-deps
ENV SCARF_ANALYTICS=false DO_NOT_TRACK=1
WORKDIR /repo
COPY package.json package-lock.json .npmrc ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
RUN npm ci --omit=dev --no-audit --no-fund -w apps/api   && rm -rf node_modules/onnxruntime-node/bin/napi-v6/darwin node_modules/onnxruntime-node/bin/napi-v6/win32   && node -e "require('onnxruntime-node')"
# P1-2: only the linux binaries of onnxruntime-node stay (.npmrc skips the CUDA download).

# ---- local embedding model (P1-2): pinned revision + SHA-256 (ml/model-manifest.json), fetched at BUILD time only
FROM ${NODE_IMAGE} AS model
WORKDIR /repo
COPY ml/model-manifest.json ml/model-manifest.json
COPY scripts/ml/fetch-e5.mjs scripts/ml/fetch-e5.mjs
RUN node scripts/ml/fetch-e5.mjs /repo/models/e5-small

# ---- api runtime -------------------------------------------------------------------------------
FROM ${NODE_IMAGE} AS api
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000 FILE_STORAGE_DIR=/var/lib/smart-apartment/files E5_MODEL_DIR=/repo/models/e5-small
WORKDIR /repo
COPY --from=prod-deps /repo/node_modules node_modules
COPY --from=prod-deps /repo/package.json package.json
COPY --from=build /repo/apps/api/package.json apps/api/package.json
COPY --from=build /repo/apps/api/dist apps/api/dist
# The API never downloads a model at run time (D-022, ADR-P06): it reads these files or serves the fallback.
COPY --from=model /repo/models/e5-small models/e5-small
RUN mkdir -p /var/lib/smart-apartment/files && chown node:node /var/lib/smart-apartment/files
USER node
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=3s --start-period=20s --retries=5 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/v1/ready').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "apps/api/dist/main.js"]

# ---- migrate job -------------------------------------------------------------------------------
FROM ${NODE_IMAGE} AS migrate
ENV NODE_ENV=production
WORKDIR /repo
COPY --from=prod-deps /repo/node_modules node_modules
COPY --from=prod-deps /repo/package.json package.json
COPY db/tools/db-env.mjs db/tools/migrate.mjs db/tools/
COPY db/roles db/roles
COPY db/migrations db/migrations
USER node
CMD ["node", "db/tools/migrate.mjs"]

# ---- one-time synthetic seed of an online environment (DEP-03) --------------------------------
# Only the online entry points (online.mjs, demo-rich.mjs for the add-only rich demo data, demo-flagship.mjs for the incident-board scenario, kb-general.mjs for the general knowledge pack, and sim-next.mjs for the staging-only month of readings) and their data: the dev/CI seed.mjs, guard.mjs and db reset stay out.
FROM ${NODE_IMAGE} AS seed
ENV NODE_ENV=production
WORKDIR /repo
COPY --from=prod-deps /repo/node_modules node_modules
COPY --from=prod-deps /repo/package.json package.json
COPY db/seed/online.mjs db/seed/online-guard.mjs db/seed/insert.mjs db/seed/data.mjs db/seed/cfg-data.mjs db/seed/demo-data.mjs db/seed/demo-rich.mjs db/seed/demo-rich-data.mjs db/seed/sim.mjs db/seed/sim-a3.mjs db/seed/sim-next.mjs db/seed/sim-next-guard.mjs db/seed/demo-flagship.mjs db/seed/kb-general.mjs db/seed/kb-general-data.mjs db/seed/
# CSV of the simulated operating data (ml/sim/gen_ops.py, D-186): demo-rich reads it (SIM_CSV_DIR overrides the folder).
COPY ml/sim/out ml/sim/out
USER node
CMD ["node", "db/seed/online.mjs"]

# ---- web (static SPA + same-origin /api proxy) -------------------------------------------------
FROM ${CADDY_IMAGE} AS web
COPY ops/deploy/Caddyfile.app /etc/caddy/Caddyfile
COPY --from=build /repo/apps/web/dist /srv
EXPOSE 8080
