-- Phase 6: resume chunks get an embedding, for the interview's resume retrieval. One application has a few
-- dozen chunks at most and every search is for one application, so vectors are ranked in the service (hybrid
-- with BM25) and stored as plain arrays: no pgvector index is needed until search runs across applicants.
alter table resume_chunks add column embedding real[];
alter table resume_chunks add column embedding_model text;
