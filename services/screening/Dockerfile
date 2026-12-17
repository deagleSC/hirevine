# Same image locally (docker compose) and on AWS later. Build from the repo root:
#   docker build -f services/screening/Dockerfile -t hirevine-screening .
FROM python:3.13-slim AS build
RUN pip install --no-cache-dir "uv>=0.11,<0.12"
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy UV_PYTHON_DOWNLOADS=never
WORKDIR /repo
COPY pyproject.toml uv.lock ./
COPY libs ./libs
COPY services ./services
RUN uv sync --frozen --no-dev --package hirevine-screening

FROM python:3.13-slim
RUN useradd --create-home --uid 10001 app && mkdir -p /data/storage && chown app /data/storage
COPY --from=build /repo/.venv /repo/.venv
COPY --from=build /repo/libs /repo/libs
COPY --from=build --chown=app /repo/services/screening /repo/services/screening
ENV PATH="/repo/.venv/bin:$PATH" PYTHONUNBUFFERED=1 APP_ENV=local
WORKDIR /repo/services/screening
USER app
EXPOSE 8000
HEALTHCHECK --interval=10s --timeout=3s --retries=5 CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/healthz')"
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--proxy-headers", "--forwarded-allow-ips", "*"]
