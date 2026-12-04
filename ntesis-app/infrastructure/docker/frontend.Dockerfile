# NTEIS Frontend Dockerfile — Multi-stage build
# Stage 1: Build
FROM node:24-alpine AS builder

WORKDIR /app

COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci

COPY frontend/ .
RUN npm run build

# Stage 2: Runtime with nginx
FROM nginx:1.27-alpine AS runtime

RUN apk upgrade --no-cache \
    && addgroup -g 999 -S nteis \
    && adduser -S -u 999 -G nteis nteis

# Copy built assets
COPY --from=builder /app/.next /usr/share/nginx/html

# Copy nginx config
COPY infrastructure/docker/nginx.conf /etc/nginx/conf.d/default.conf

RUN chown -R nteis:nteis /usr/share/nginx/html \
    && chown -R nteis:nteis /var/cache/nginx \
    && chown -R nteis:nteis /var/log/nginx \
    && chown -R nteis:nteis /etc/nginx/conf.d

USER nteis

HEALTHCHECK --interval=15s --timeout=5s --start-period=10s --retries=3 \
    CMD wget -q --spider http://127.0.0.1:80/ || exit 1

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
