export const embeddingProfile = {
  id: 'qwen3-embedding-0.6b-1024-v1',
  provider: 'ollama',
  model: 'qwen3-embedding:0.6b',
  dimensions: 1024,
  distance: 'cosine',
} as const;

export const TEST_EMBEDDING_PROFILE_ID = 'mock-test-1024-v1';

export type EmbeddingProfile = typeof embeddingProfile;
