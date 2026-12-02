FROM python:3.12-slim
WORKDIR /srv
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt && useradd -r -u 10001 app && mkdir -p /srv/datos && chown app /srv/datos
COPY alembic.ini .
COPY migraciones ./migraciones
COPY app ./app
COPY scripts ./scripts
USER app
EXPOSE 8000
# Aplica las migraciones pendientes y arranca la API
CMD ["sh", "-c", "alembic upgrade head && uvicorn app.main:app --host 0.0.0.0 --port 8000 --proxy-headers --forwarded-allow-ips='*' --workers 1"]
