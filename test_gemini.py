import logging
from dotenv import load_dotenv
from haystack.components.generators.chat import FallbackChatGenerator
from haystack.dataclasses import ChatMessage
from haystack_integrations.components.generators.google_genai import GoogleGenAIChatGenerator

load_dotenv()  # reads GOOGLE_API_KEY from the .env file
logging.getLogger("haystack").setLevel(logging.ERROR)

GEMINI_MODELS = ["gemini-3.8-flash", "gemini-3.6-flash", "gemini-3.5-flash-lite"]
llm = FallbackChatGenerator(chat_generators=[
    GoogleGenAIChatGenerator(model=m, generation_kwargs={"temperature": 0}, timeout=60)
    for m in GEMINI_MODELS
])

reply = llm.run(messages=[ChatMessage.from_user("Say hello in one short sentence.")])
print(reply["replies"][0].text)