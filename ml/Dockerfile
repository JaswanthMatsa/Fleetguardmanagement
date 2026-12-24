FROM python:3.12-slim
WORKDIR /app
RUN pip install --no-cache-dir "fastapi>=0.110" "uvicorn>=0.28" "scikit-learn>=1.4" "numpy>=1.26" "pandas>=2.2" "joblib>=1.3" "pydantic>=2.6"
COPY src ./src
# Trains the synthetic baseline so the service starts with a model.
RUN mkdir -p models && python src/train.py
EXPOSE 5001
CMD ["python", "src/app.py"]
