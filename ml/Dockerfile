FROM python:3.13-slim
WORKDIR /app/ml
RUN apt-get update && apt-get install -y --no-install-recommends libgomp1 && rm -rf /var/lib/apt/lists/*
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY src/app.py src/predict.py ./src/
COPY fleetguard_ml ./fleetguard_ml
COPY artifacts ./artifacts
COPY knowledge ./knowledge
COPY experiments/results ./experiments/results
ENV ML_HOST=0.0.0.0
EXPOSE 5001
CMD ["python", "src/app.py"]
