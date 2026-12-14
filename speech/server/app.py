import os, io, secrets, threading, urllib.request, urllib.error
from fastapi.middleware.cors import CORSMiddleware
import numpy as np
import soundfile as sf
import torch
from fastapi import FastAPI, Header, HTTPException, Request
from transformers import Wav2Vec2ForCTC, Wav2Vec2Processor
app = FastAPI()
app.add_middleware(CORSMiddleware, allow_origins=['https://www.nahtive.com','https://nahtive.com'], allow_methods=['POST','GET'], allow_headers=['Authorization','Content-Type','apikey'])
MODEL = "facebook/wav2vec2-lv-60-espeak-cv-ft"
lock = threading.Lock()
processor = None
model = None

@app.get("/health")
def health():
    return {"ready": model is not None}

@app.post("/phonemes")
async def phonemes(request: Request, authorization: str = Header(default=""), apikey: str = Header(default="")):
    key = os.environ.get("SPEECH_SERVICE_KEY", "")
    if not authorization.startswith("Bearer "):
        raise HTTPException(401)
    if not key or not secrets.compare_digest(authorization, "Bearer " + key):
        from starlette.concurrency import run_in_threadpool
        def verify():
            req = urllib.request.Request("https://vhjnjajxfvpxvvdfxzmo.supabase.co/auth/v1/user", headers={"Authorization": authorization, "apikey": apikey})
            try:
                with urllib.request.urlopen(req, timeout=8) as response:
                    return response.status == 200
            except Exception:
                return False
        if not await run_in_threadpool(verify):
            raise HTTPException(401)
    data = bytearray()
    async for chunk in request.stream():
        data.extend(chunk)
        if len(data) > 600000:
            raise HTTPException(413)
    try:
        audio, rate = sf.read(io.BytesIO(data), dtype="float32")
    except Exception:
        raise HTTPException(400, "Invalid WAV")
    if rate != 16000 or audio.ndim != 1 or not 8000 <= len(audio) <= 240000 or not np.isfinite(audio).all():
        raise HTTPException(400, "Expected 0.5–15 seconds of mono 16 kHz audio")
    from starlette.concurrency import run_in_threadpool
    return await run_in_threadpool(infer, audio)

def infer(audio):
    global processor, model
    with lock:
        if model is None:
            processor = Wav2Vec2Processor.from_pretrained(MODEL)
            model = Wav2Vec2ForCTC.from_pretrained(MODEL).eval()
        inputs = processor(audio, sampling_rate=16000, return_tensors="pt")
        with torch.inference_mode():
            logits = model(**inputs).logits
        ids = logits.argmax(-1)
        return {"phonemes": processor.batch_decode(ids)[0], "model": MODEL}
