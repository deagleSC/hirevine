# One-off migration runner for docker compose: applies every service's migrations/*.sql.
FROM python:3.13-slim AS build
RUN pip install --no-cache-dir "uv>=0.11,<0.12"
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy UV_PYTHON_DOWNLOADS=never
WORKDIR /repo
COPY pyproject.toml uv.lock ./
COPY libs ./libs
COPY services ./services
RUN uv sync --frozen --no-dev --package hirevine-events

FROM python:3.13-slim
COPY --from=build /repo /repo
ENV PATH="/repo/.venv/bin:$PATH" HIREVINE_ROOT=/repo PYTHONUNBUFFERED=1
WORKDIR /repo
CMD ["hirevine-migrate"]
