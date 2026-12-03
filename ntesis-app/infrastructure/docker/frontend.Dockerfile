# NTEIS Frontend Dockerfile — Multi-stage build
# Stage 1: Build
FROM node:20-alpine AS builder

WORKDIR /app

COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci

COPY frontend/ .
RUN npm run build

# Stage 2: Runtime with nginx
FROM nginx:alpine AS runtime

# Copy built assets
COPY --from=builder /app/.next /usr/share/nginx/html

# Copy nginx config
COPY infrastructure/docker/nginx.conf /etc/nginx/conf.d/default.conf

# Create non-root user
RUN groupadd -g 999 nteis && \
    useradd -r -u 999 -g nteis -s /sbin/nologin -c "NTEIS frontend user" nteis

RUN chown -R nteis:nteis /usr/share/nginx/html \
    && chown -R nteis:nteis /var/cache/nginx \
    && chown -R nteis:nteis /var/log/nginx \
    && chown -R nteis:nteis /etc/nginx/conf.d

USER nteis

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
