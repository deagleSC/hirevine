# ADR 0012: Hybrid resume retrieval lives in the screening service

Status: accepted (December 2026). Amends v1's ADR 0010, which ranked excerpts by vectors only.

## Decision

Screening embeds each redacted resume chunk after analysis (`hirevine_ai.embeddings`; OpenRouter
`openai/text-embedding-3-small` by default, `EMBEDDING_PROVIDER` and `EMBEDDING_MODEL` to change it) and stores the
vector as a `real[]` column with the model's name. Interview asks screening for excerpts over internal HTTP
(`POST /internal/applications/{id}/resume-search`): screening ranks the application's chunks with BM25 and cosine
similarity fused by reciprocal rank (`hirevine_ai.retrieval.hybrid`), skips name and contact lines, and returns the
top excerpts with their line numbers. A chunk embedded by another model, or not yet, is embedded during the search
and stored. If the embedder fails or takes more than 4 seconds, the search answers by words only.

## Why

Resume text belongs to screening, so the search sits next to it and interview never stores a copy. Retrieval is
always within one application (tens of chunks), so an index (pgvector, HNSW) buys nothing, while a plain array
column keeps the schema portable. Keyword plus vector ranking was v1's follow-up #29; it also keeps the search
useful with no embedding key at all.

## Consequences

- Changing the embedding model needs no migration: chunks are re-embedded lazily on the next search.
- A search costs one embedding call for the queries (and any chunk not yet embedded), recorded as `embed` usage.
- Cross-candidate search, if it is ever wanted, would bring back an index.
