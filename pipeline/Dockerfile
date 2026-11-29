FROM python:3.12-slim
WORKDIR /app/pipeline
COPY pyproject.toml ./
COPY tourdates ./tourdates
RUN pip install --no-cache-dir ".[browser]" && python -m playwright install --with-deps chromium
ENTRYPOINT ["tourdates"]
