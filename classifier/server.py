"""PlantVillage leaf screening. Model by Rodayna Emad Mohamed, CC BY-SA 4.0."""
import io
import json
import os
import secrets
from threading import Lock

import numpy as np
import onnxruntime as ort
from fastapi import FastAPI, Header, HTTPException, UploadFile
from PIL import Image, ImageOps, UnidentifiedImageError
from starlette.concurrency import run_in_threadpool

MAX_BYTES = 5 * 1024 * 1024
Image.MAX_IMAGE_PIXELS = 20_000_000
MODEL_CARD = "https://huggingface.co/rodynaemad/plant-disease-dinov2-small"
TOKEN = os.environ["CLASSIFIER_TOKEN"]
if len(TOKEN) < 32:
    raise RuntimeError("CLASSIFIER_TOKEN must contain at least 32 characters")

with open("meta.json", encoding="utf-8") as metadata_file:
    meta = json.load(metadata_file)

centroids = np.fromfile("centroids.f32", dtype="<f4").reshape(len(meta["labels"]), meta["dim"])
settings = ort.SessionOptions()
settings.intra_op_num_threads = 1
settings.inter_op_num_threads = 1
model = ort.InferenceSession("model.onnx", settings, providers=["CPUExecutionProvider"])
inference_slot = Lock()
app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)


@app.get("/health")
def health():
    return {"ready": True}


def analyze(content: bytes):
    try:
        with Image.open(io.BytesIO(content)) as image:
            if image.format not in {"JPEG", "PNG", "WEBP"}:
                raise HTTPException(415, "Use a JPEG, PNG, or WebP image.")
            if image.width * image.height > Image.MAX_IMAGE_PIXELS:
                raise HTTPException(413, "Image resolution exceeds the limit.")
            leaf = ImageOps.fit(ImageOps.exif_transpose(image).convert("RGB"), (224, 224))
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError) as error:
        raise HTTPException(415, "Image could not be decoded.") from error

    pixels = np.asarray(leaf, dtype=np.float32) / 255.0
    pixels -= np.array([0.485, 0.456, 0.406], dtype=np.float32)
    pixels /= np.array([0.229, 0.224, 0.225], dtype=np.float32)
    logits, features = model.run(["logits", "features"], {"pixel_values": pixels.transpose(2, 0, 1)[None].copy()})
    scores = np.exp(logits[0] - logits[0].max())
    scores /= scores.sum()
    best = int(scores.argmax())
    vector = features[0]
    similarity = float(np.max(centroids @ vector) / max(float(np.linalg.norm(vector)), 1e-8))
    uncertain = similarity < meta["threshold"] or float(scores[best]) < 0.85
    return {"label": None if uncertain else meta["labels"][best], "model_card": MODEL_CARD}


@app.post("/predict")
async def predict(image: UploadFile, authorization: str = Header(default="")):
    if not secrets.compare_digest(authorization.encode(), ("Bearer " + TOKEN).encode()):
        raise HTTPException(401, "Unauthorized.")
    if not inference_slot.acquire(blocking=False):
        raise HTTPException(503, "Scanner is busy. Try again.")
    try:
        content = await image.read(MAX_BYTES + 1)
        if not content or len(content) > MAX_BYTES:
            raise HTTPException(413, "Image must be between 1 byte and 5 MB.")
        return await run_in_threadpool(analyze, content)
    finally:
        inference_slot.release()
