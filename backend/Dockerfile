FROM python:3.10-slim

# Install system dependencies for OCR (Tesseract) and PDF processing
RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    tesseract-ocr \
    libtesseract-dev \
    poppler-utils \
    libgl1-mesa-glx \
    libglib2.0-0 \
    ffmpeg \
    git \
    && rm -rf /var/lib/apt/lists/*

# Set working directory
WORKDIR /workspace

# Install python dependencies
COPY requirements.txt /workspace/
RUN pip install --no-cache-dir --upgrade pip && \
    pip install --no-cache-dir -r requirements.txt

# Copy backend codebase
COPY . /workspace/

# Expose port
EXPOSE 8000

# Default command to run FastAPI web app
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
