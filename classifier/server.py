"""PlantVillage leaf screening. Model by Rodayna Emad Mohamed, CC BY-SA 4.0."""
import io
import json
import logging
import os
import secrets
from threading import Lock

import numpy as np
import onnxruntime as ort
from ai_edge_litert.interpreter import Interpreter
from fastapi import FastAPI, Header, HTTPException, UploadFile
from PIL import Image, ImageOps, UnidentifiedImageError
from starlette.concurrency import run_in_threadpool

MAX_BYTES = 5 * 1024 * 1024
Image.MAX_IMAGE_PIXELS = 20_000_000
MODEL_CARD = "https://huggingface.co/rodynaemad/plant-disease-dinov2-small"
FRUIT_MODEL_CARD = "https://huggingface.co/mKartux/BanNano-model"
logger = logging.getLogger("uvicorn.error")
VEGETABLE_CLASSES = {2, 3, 4, 5, 6, 8, 10}
FRUIT_NAMES = (
    "Apple", "Banana", "Bell pepper", "Bitter gourd", "Capsicum", "Carrot",
    "Cucumber", "Mango", "Okra", "Orange", "Potato", "Strawberry", "Tomato",
)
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
fruit_model = Interpreter(model_path="fruit.tflite", num_threads=1)
fruit_model.allocate_tensors()
fruit_input = fruit_model.get_input_details()[0]["index"]
fruit_output = fruit_model.get_output_details()[0]["index"]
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
            rgb = ImageOps.exif_transpose(image).convert("RGB")
            leaf = ImageOps.fit(rgb, (224, 224))
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError) as error:
        raise HTTPException(415, "Image could not be decoded.") from error

    preview = np.asarray(rgb.convert("L").resize((128, 128)), dtype=np.float32)
    edges = np.abs(preview[1:-1, :-2] + preview[1:-1, 2:] + preview[:-2, 1:-1]
                   + preview[2:, 1:-1] - 4 * preview[1:-1, 1:-1])
    if min(rgb.size) < 96 or np.std(preview) < 3 or np.percentile(edges, 95) < 2:
        return {"label": None, "reason": "low_image_detail"}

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
    if not uncertain:
        return {"label": meta["labels"][best], "kind": "leaf", "model_card": MODEL_CARD}

    fruit_pixels = np.asarray(rgb.resize((224, 224), Image.Resampling.BILINEAR), dtype=np.float32)
    fruit_model.set_tensor(fruit_input, fruit_pixels[None])
    fruit_model.invoke()
    fruit_scores = fruit_model.get_tensor(fruit_output)[0]
    runner_up, best_fruit = np.argsort(fruit_scores)[-2:]
    score = float(fruit_scores[best_fruit])
    margin = score - float(fruit_scores[runner_up])
    logger.info("Fruit screening: top class=%d score=%.3f margin=%.3f", best_fruit, score, margin)
    if score < 0.60 or margin < 0.25:
        return {"label": None, "model_card": MODEL_CARD}

    produce_index = best_fruit % len(FRUIT_NAMES)
    kind = "vegetable" if produce_index in VEGETABLE_CLASSES else "fruit"
    condition = f"Possible {kind} spoilage" if best_fruit >= len(FRUIT_NAMES) else f"Fresh-looking {kind}"
    return {
        "label": f"{FRUIT_NAMES[produce_index]}___{condition}",
        "kind": kind,
        "model_card": FRUIT_MODEL_CARD,
    }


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
