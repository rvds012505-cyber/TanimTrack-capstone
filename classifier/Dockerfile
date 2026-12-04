FROM python:3.11-slim
WORKDIR /app
RUN pip install --no-cache-dir onnxruntime==1.23.2 ai-edge-litert==2.4.1 numpy==2.2.6 Pillow==12.2.0 fastapi==0.135.1 uvicorn==0.41.0 python-multipart==0.0.22
ADD https://huggingface.co/rodynaemad/plant-disease-dinov2-small/resolve/06ebf5e308e100fd000d738c42b059ebb5f58a16/onnx/model_with_features.onnx model.onnx
ADD https://huggingface.co/spaces/rodynaemad/plant-disease-scanner/resolve/b26e704bd72c2fe05632ea6f7be680a2eca0d8f5/meta.json meta.json
ADD https://huggingface.co/spaces/rodynaemad/plant-disease-scanner/resolve/b26e704bd72c2fe05632ea6f7be680a2eca0d8f5/centroids.f32 centroids.f32
COPY server.py fruit.tflite ./
CMD ["sh", "-c", "exec uvicorn server:app --host 0.0.0.0 --port ${PORT:-8080}"]
