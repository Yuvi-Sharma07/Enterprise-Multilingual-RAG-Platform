# syntax=docker/dockerfile:1
FROM python:3.10-slim

# Install system dependencies for OCR (Tesseract) and PDF processing
RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    tesseract-ocr \
    libtesseract-dev \
    poppler-utils \
    libgl1 \
    libglib2.0-0 \
    ffmpeg \
    git \
    && rm -rf /var/lib/apt/lists/*

# Set working directory
WORKDIR /workspace

# Install python dependencies.
# CPU-only PyTorch: the default Linux wheel bundles CUDA (3+ GB) that this app doesn't use.
# The pip cache mount lets an interrupted build resume without downloading everything again.
COPY requirements.txt /workspace/
RUN --mount=type=cache,target=/root/.cache/pip \
    pip install --upgrade pip && \
    pip install --default-timeout=300 --retries 10 torch --index-url https://download.pytorch.org/whl/cpu && \
    pip install --default-timeout=300 --retries 10 -r requirements.txt

# Copy backend codebase
COPY . /workspace/

# Expose port
EXPOSE 8000

# Default command to run FastAPI web app
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
