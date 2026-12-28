import os
import re
from datetime import datetime, timezone

from dotenv import load_dotenv
from pymongo import DESCENDING, MongoClient

load_dotenv()  #reads the settings from the .env file

#Where MongoDB is running. Docker can give a different address later
MONGO_URL = os.getenv("MONGO_URL", "mongodb://localhost:27017")

#Give up after 3 seconds if MongoDB is not running
client = MongoClient(MONGO_URL, serverSelectionTimeoutMS=3000, tz_aware=True)

#Database "fairmula" -> collection "checks" (one document = one product check)
checks = client["fairmula"]["checks"]
#Collection "chats" (one document = one question to the agent and its answer)
chats = client["fairmula"]["chats"]


def save_check(check):
    #Add the date and time, then save. MongoDB creates a unique id
    document = {**check, "created_at": datetime.now(timezone.utc)}
    result = checks.insert_one(document)
    return str(result.inserted_id)


def save_chat(question, answer, tools_used):
    chats.insert_one({
        "question": question,
        "answer": answer,
        "tools_used": tools_used,
        "created_at": datetime.now(timezone.utc),
    })


def find_checks(product_name="", limit=5):
    #An empty name matches every product. Capital letters don't matter
    query = {}
    if product_name:
        query = {"product_name": {"$regex": re.escape(product_name), "$options": "i"}}

    #Newest first
    documents = list(checks.find(query).sort("created_at", DESCENDING).limit(limit))
    for document in documents:
        document["_id"] = str(document["_id"])
    return documents
    