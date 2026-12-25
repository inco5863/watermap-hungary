FROM node:22-slim AS web
WORKDIR /web
COPY frontend/package*.json ./
RUN npm ci
COPY frontend ./
RUN npm run build

FROM python:3.13-slim
RUN pip install --no-cache-dir uv && useradd app && mkdir /photos && chown app /photos
WORKDIR /srv/backend
COPY backend/pyproject.toml backend/uv.lock ./
RUN uv sync --frozen --no-dev --no-cache
COPY backend/app ./app
COPY --from=web /web/out /srv/frontend/out
ENV PATH=/srv/backend/.venv/bin:$PATH PHOTO_DIR=/photos
USER app
VOLUME /photos
EXPOSE 8000
# BEHIND_PROXY=1 decides which visitor address is trusted, so uvicorn must not rewrite it
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--no-proxy-headers", "--no-server-header"]
