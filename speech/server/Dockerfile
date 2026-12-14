FROM python:3.11-slim
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends espeak-ng libespeak-ng1 && rm -rf /var/lib/apt/lists/*
RUN pip install --no-cache-dir torch==2.6.0 --index-url https://download.pytorch.org/whl/cpu
RUN pip install --no-cache-dir transformers==4.51.3 fastapi==0.115.12 uvicorn==0.34.2 soundfile==0.13.1 numpy==2.2.5 protobuf==5.29.5 phonemizer==3.3.0 sentencepiece==0.2.0
COPY app.py .
EXPOSE 7860
CMD ["uvicorn","app:app","--host","0.0.0.0","--port","7860"]
