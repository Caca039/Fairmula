#Start from a small Linux with Python 3.11
FROM python:3.11-slim

#All the next steps happen in this folder
WORKDIR /app

#Show print() messages in the log immediately, and keep the embedding model in this folder
ENV PYTHONUNBUFFERED=1
ENV HF_HOME=/app/models

#Install the packages first. Docker remembers this slow step, so a change in the code doesn't repeat it
COPY requirements.txt .

#PyTorch comes from its own CPU list. The normal Linux version adds several GB for graphics cards.
#The version must be the same as in requirements.txt
RUN pip install --no-cache-dir torch==2.15.0 --index-url https://download.pytorch.org/whl/cpu
RUN pip install --no-cache-dir -r requirements.txt

#Download the embedding model now, so the app doesn't need to download it when it runs
RUN python -c "from sentence_transformers import SentenceTransformer; SentenceTransformer('sentence-transformers/all-MiniLM-L6-v2')"

#From here, use only the downloaded model and never look for it online
ENV HF_HUB_OFFLINE=1

#Copy the code, the price model and chroma_db last. .dockerignore says what stays out
COPY . .

EXPOSE 8000

#0.0.0.0 = also accept requests from outside the container
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]
