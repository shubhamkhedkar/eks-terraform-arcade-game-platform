# syntax=docker/dockerfile:1
# Stage 1: lint, test (with the coverage gate) and assemble the static game.
FROM node:24-alpine@sha256:116b800c3754b440ee0aa3ed2f20f5bf3d99a554bfd9adeea09ea8017f6e85f5 AS build
WORKDIR /src
COPY game/package.json game/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY game/ ./
ARG GIT_COMMIT=unknown
RUN npm run lint && npm test && GIT_COMMIT="${GIT_COMMIT}" npm run build

# Stage 2: Alpine's own nginx build (tracks Alpine security fixes), run as an unprivileged UID.
FROM alpine:3.24@sha256:f59abe656b692d901e184be3445e084786602108599d2a51d229c0f5a48c71bf
ARG GIT_COMMIT=unknown
LABEL org.opencontainers.image.title="cloudhopper" \
      org.opencontainers.image.description="Cloudhopper browser platformer on hardened, non-root nginx" \
      org.opencontainers.image.source="https://github.com/shubhamkhedkar/eks-terraform-arcade-game-platform" \
      org.opencontainers.image.revision="${GIT_COMMIT}" \
      org.opencontainers.image.licenses="MIT"
RUN apk add --no-cache nginx=1.30.8-r0 \
 && rm -rf /etc/nginx/http.d/* /var/lib/nginx/html /usr/share/nginx/html \
 && mkdir -p /usr/share/nginx/html
COPY --chown=root:root --chmod=0644 docker/nginx/nginx.conf /etc/nginx/nginx.conf
COPY --chown=root:root --chmod=0644 docker/nginx/default.conf /etc/nginx/http.d/cloudhopper.conf
COPY --chown=root:root --chmod=0644 docker/nginx/snippets/ /etc/nginx/snippets/
COPY --from=build --chown=root:root /src/dist/ /usr/share/nginx/html/
# Arbitrary high UID with no home and no write access to anything outside /tmp.
USER 10101:10101
EXPOSE 8080
STOPSIGNAL SIGQUIT
HEALTHCHECK --interval=15s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:8080/healthz || exit 1
# -e overrides the compiled-in error log path so nothing is written before the config is read.
CMD ["nginx", "-e", "/dev/stderr", "-g", "daemon off;"]
