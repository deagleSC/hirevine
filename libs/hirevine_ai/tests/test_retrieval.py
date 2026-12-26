import pytest

from hirevine_ai.embedding_models import HashEmbeddings
from hirevine_ai.embeddings import FAKE_MODEL, EmbeddingSettings, embedder
from hirevine_ai.retrieval import bm25, cosine, hybrid, tokens
from hirevine_ai.usage import metering

DOCS = [
    "Built the payments ledger service in Python and PostgreSQL, handling 2M transactions a day",
    "Led a team of four engineers and ran weekly design reviews",
    "Deployed services on Kubernetes with Helm and Terraform on AWS",
    "Volunteer: taught coding to school students on weekends",
]


def test_tokens_drop_stop_words():
    assert tokens("The payments ledger and the API") == ["payments", "ledger", "api"]


def test_bm25_prefers_documents_sharing_rare_words():
    scores = bm25("kubernetes helm", DOCS)
    assert scores.index(max(scores)) == 2
    assert scores[3] == 0


def test_hash_embeddings_are_deterministic_and_normalised():
    e = HashEmbeddings()
    a, b = e.embed_query("payments ledger"), e.embed_query("payments ledger")
    assert a == b and abs(sum(x * x for x in a) - 1) < 1e-9
    assert cosine(e.embed_query("payments ledger service"), e.embed_query(DOCS[0])) > cosine(
        e.embed_query("payments ledger service"), e.embed_query(DOCS[3]))


def test_hybrid_fuses_and_falls_back_to_words_without_vectors():
    e = HashEmbeddings()
    vectors = [e.embed_query(d) for d in DOCS]
    vectors[2] = None  # embedded by another model: words only
    hits = hybrid("Kubernetes deployment", DOCS, vectors, e.embed_query("Kubernetes deployment"), k=2)
    assert hits[0].index == 2 and hits[0].semantic is None
    assert all(h.score > 0 for h in hits)
    assert hybrid("nothing matches here zzz", DOCS, k=3) == []


def test_fake_embedder_is_metered_and_refused_in_production():
    with metering() as meter:
        embedder(EmbeddingSettings(model_provider="fake", app_env="test")).embed_documents(["a b c", "d e f"])
    assert meter.items()[0]["task"] == "embed" and meter.items()[0]["model"] == FAKE_MODEL
    with pytest.raises(RuntimeError):
        embedder(EmbeddingSettings(model_provider="fake", app_env="production"))


def test_openrouter_embedder_needs_a_key():
    with pytest.raises(RuntimeError, match="OPENROUTER_API_KEY"):
        embedder(EmbeddingSettings(model_provider="openrouter", app_env="test"))
    e = embedder(EmbeddingSettings(model_provider="openrouter", openrouter_api_key="k", app_env="test"))
    assert e.model == "openai/text-embedding-3-small"
