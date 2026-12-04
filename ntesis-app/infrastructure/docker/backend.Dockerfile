# NTEIS Backend Dockerfile — Multi-stage build
# Stage 1: Build dependencies
FROM python:3.11-slim AS builder

WORKDIR /app

# Install build dependencies
RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    libpq-dev \
    curl \
    && rm -rf /var/lib/apt/lists/*

# Install Python dependencies into a virtual environment
ENV VIRTUAL_ENV=/opt/venv
RUN python -m venv $VIRTUAL_ENV
ENV PATH="$VIRTUAL_ENV/bin:$PATH"

COPY backend/requirements.txt .
RUN pip install --no-cache-dir --upgrade pip \
    && pip install --no-cache-dir -r requirements.txt

# Stage 2: Runtime
FROM python:3.11-slim AS runtime

WORKDIR /app

# Install runtime dependencies only
RUN apt-get update && apt-get dist-upgrade -y --no-install-recommends \
    && apt-get install -y --no-install-recommends \
    libpq5 \
    curl \
    && rm -rf /var/lib/apt/lists/* \
    /usr/local/lib/python*/ensurepip \
    /usr/local/lib/python*/site-packages/pip* \
    /usr/local/lib/python*/site-packages/setuptools* \
    /usr/local/lib/python*/site-packages/wheel* \
    /usr/local/bin/pip*

# Copy virtual environment from builder
COPY --from=builder /opt/venv /opt/venv
RUN rm -rf /opt/venv/lib/python*/site-packages/pip* \
    /opt/venv/lib/python*/site-packages/setuptools* \
    /opt/venv/lib/python*/site-packages/wheel* \
    /opt/venv/bin/pip*
ENV PATH="/opt/venv/bin:$PATH"

# Create non-root user
RUN groupadd -g 999 nteis && \
    useradd -r -u 999 -g nteis -s /sbin/nologin -c "NTEIS service user" nteis

# Copy application code
COPY backend/app /app/app
COPY backend/openapi.yaml /app/openapi.yaml

# Set ownership
RUN chown -R nteis:nteis /app

USER nteis

# Health check
HEALTHCHECK --interval=15s --timeout=5s --retries=5 \
    CMD curl -f http://localhost:8000/health || exit 1

EXPOSE 8000

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
