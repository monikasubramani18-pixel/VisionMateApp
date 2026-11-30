import base64
import cv2
import numpy as np
from fastapi import FastAPI, File, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from ultralytics import YOLO

app = FastAPI()
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

model = YOLO("yolov8n.pt")   # small, fast model

MIN_CONF = 0.5       # confidence filter
CLOSE_RATIO = 0.25   # box frame la 25% ku mela irundha "close"


class Frame(BaseModel):
    image: str   # base64 JPEG


def get_position(x_center, width):
    ratio = x_center / width
    if ratio < 0.33:
        return "left"
    if ratio > 0.66:
        return "right"
    return "center"


def run_detection(data: bytes):
    frame = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_COLOR)
    if frame is None:
        return {"objects": [], "error": "invalid image"}

    h, w = frame.shape[:2]
    results = model(frame, verbose=False)[0]

    objects = []
    for box in results.boxes:
        conf = float(box.conf[0])
        if conf < MIN_CONF:
            continue
        x1, y1, x2, y2 = box.xyxy[0].tolist()
        area_ratio = (x2 - x1) * (y2 - y1) / (w * h)
        objects.append({
            "label": model.names[int(box.cls[0])],
            "position": get_position((x1 + x2) / 2, w),
            "close": area_ratio > CLOSE_RATIO,
            "confidence": round(conf, 2),
            "area_ratio": round(area_ratio, 2),
        })

    objects.sort(key=lambda o: o["area_ratio"], reverse=True)   # biggest (nearest) first
    return {"objects": objects}


@app.get("/")
def health():
    return {"status": "VisionMate backend running"}


@app.post("/detect")
async def detect(file: UploadFile = File(...)):
    return run_detection(await file.read())


@app.post("/detect64")
async def detect64(frame: Frame):
    return run_detection(base64.b64decode(frame.image))