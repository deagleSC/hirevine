# LiveKit Cloud agent hosting builds this image (`lk agent create` / `lk agent deploy` from this folder).
FROM python:3.13-slim
RUN pip install --no-cache-dir "uv>=0.11,<0.12" && useradd --create-home --uid 10001 app
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy UV_PYTHON_DOWNLOADS=never PYTHONUNBUFFERED=1
WORKDIR /app
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev
COPY bridge.py agent.py ./
# Model files (Silero VAD, turn detector) baked into the image, so the first interview doesn't download them.
RUN uv run --no-sync python agent.py download-files
RUN chown -R app /app
USER app
CMD ["uv", "run", "--no-sync", "python", "agent.py", "start"]
