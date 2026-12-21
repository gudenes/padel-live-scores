FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 MODEL=/app/pose.onnx OMP_NUM_THREADS=2
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg libgomp1 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY motion.py extract.py server.py pose.onnx ./
RUN echo "76f7c25f0570846f325cb83c3edf8a13dfa6ce598098aea08da1387cb835c8fc  pose.onnx" | sha256sum -c - && chmod 444 pose.onnx && python -c "from extract import session; session('pose.onnx')"
USER 65534:65534
CMD ["python","server.py"]
