# Builds the Angular production bundle and serves it with Caddy.
# The Caddyfile is NOT baked in: code_be/deploy/docker-compose.yml mounts it at /etc/caddy/Caddyfile.
# Toolchain matches CI (.github/workflows/ci.yml): Node 24.20.0, npm 12.0.2.
# Base images are pinned by tag and multi-arch index digest; update both together.

FROM node:24.20.0-alpine@sha256:e67514e5d0f6c46656005e1b693b2ec9d52e80b641307de684d4a015ba7a4eaf AS build
WORKDIR /app
ENV NG_CLI_ANALYTICS=false
RUN npm install --global npm@12.0.2
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
# Default build configuration is production (angular.json); output goes to dist/hqscare-web/browser.
RUN npm run build

FROM caddy:2.11.9-alpine@sha256:003a97808e781aa9f7e75cc2f43d34d461099031faf5e20faefb9f61126836f0
COPY --from=build /app/dist/hqscare-web/browser /srv
