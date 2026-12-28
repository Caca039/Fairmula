import logging
from dotenv import load_dotenv
from transformers.utils import logging as hf_logging
from haystack import Pipeline
from haystack.components.builders import ChatPromptBuilder
from haystack.components.generators.chat import FallbackChatGenerator
from haystack.dataclasses import ChatMessage
from haystack_integrations.components.embedders.sentence_transformers import (
    SentenceTransformersTextEmbedder,
)
from haystack_integrations.components.generators.google_genai import GoogleGenAIChatGenerator
from haystack_integrations.components.retrievers.chroma import ChromaEmbeddingRetriever
from haystack_integrations.document_stores.chroma import ChromaDocumentStore

load_dotenv()  #reads GOOGLE_API_KEY from the .env file
hf_logging.disable_progress_bar()
logging.getLogger("haystack").setLevel(logging.ERROR)

#Must be the same embedding model that was used to store the chunks
MODEL = "sentence-transformers/all-MiniLM-L6-v2"
TOP_K = 6

#Open the library that build_index.py saved
document_store = ChromaDocumentStore(
    collection_name="fairmula_rules",
    persist_path="chroma_db",
    distance_function="cosine",
)
document_store.count_documents()  #open the library now, so two searches can't open it at the same moment

#Search only: question -> embedding -> the closest chunks
retrieval = Pipeline()
retrieval.add_component("text_embedder", SentenceTransformersTextEmbedder(model=MODEL, progress_bar=False))
retrieval.add_component("retriever", ChromaEmbeddingRetriever(document_store=document_store, top_k=TOP_K))
retrieval.connect("text_embedder.embedding", "retriever.query_embedding")


def search_rules(question):
    result = retrieval.run({"text_embedder": {"text": question}})
    return result["retriever"]["documents"]


#The instructions for Gemini, followed by the retrieved rules and the question
template = [
    ChatMessage.from_system(
        "You are Fairmula, an assistant that explains Malaysian cosmetic advertising rules to skincare sellers. "
        "Answer using only the context. "
        "Start with one verdict: Allowed, Needs proof, Not allowed, or Unclear. "
        "Then explain why in one to three short sentences, and cite the file name and page. "
        "Compare the exact wording of the claim with the rules. "
        "If the claim is stronger than an ALLOWED claim, for example because it adds words such as "
        "'permanently', 'cures' or '100%', do not call it Allowed. "
        "Each rule starts with a product type. Use only rules that match the seller's product, "
        "or rules for \"Any cosmetic product\". For serums, creams and other skincare, use \"Skin product\". "
        "If the claim is not allowed, suggest safer wording based on an ALLOWED claim in the context. "
        "If no ALLOWED claim matches, say that no safer wording was found. "
        "If the answer is not in the context, say only \"I don't know\"."
    ),
    ChatMessage.from_user(
        """Context:
{% for doc in documents %}[{{ doc.meta.source }}, page {{ doc.meta.pages }}] {{ doc.content }}
{% endfor %}
Question: {{ question }}
Answer:"""
    ),
]

#If one model is busy or out of free quota, the next model is tried
GEMINI_MODELS = ["gemini-3.8-flash", "gemini-3.6-flash", "gemini-3.5-flash-lite"]
llm = FallbackChatGenerator(chat_generators=[
    GoogleGenAIChatGenerator(model=m, generation_kwargs={"temperature": 0}, timeout=60)
    for m in GEMINI_MODELS
])

#Full RAG: question -> closest chunks -> prompt -> Gemini
rag = Pipeline()
rag.add_component("text_embedder", SentenceTransformersTextEmbedder(model=MODEL, progress_bar=False))
rag.add_component("retriever", ChromaEmbeddingRetriever(document_store=document_store, top_k=TOP_K))
rag.add_component("prompt_builder", ChatPromptBuilder(template=template, required_variables=["documents", "question"]))
rag.add_component("llm", llm)
rag.connect("text_embedder.embedding", "retriever.query_embedding")
rag.connect("retriever.documents", "prompt_builder.documents")
rag.connect("prompt_builder.prompt", "llm.messages")


def ask_rules(question):
    result = rag.run(
        {"text_embedder": {"text": question}, "prompt_builder": {"question": question}},
        include_outputs_from={"retriever"},
    )
    answer = result["llm"]["replies"][0].text

    #List each source page once, in order of closeness
    sources = []
    for doc in result["retriever"]["documents"]:
        source = f"{doc.meta['source']}, page {doc.meta['pages']}"
        if source not in sources:
            sources.append(source)

    #No sources when the rules don't contain the answer
    if answer.strip().lower().startswith("i don"):
        answer = "I don't know. The regulations I have don't answer this question."
        sources = []
    return {"answer": answer, "sources": sources}