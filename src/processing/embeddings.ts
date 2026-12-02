import { EmbeddingProvider } from './EmbeddingProvider';
import { OllamaEmbeddingProvider } from './OllamaEmbeddingProvider';
import { config } from '../core/config';
import { embeddingProfile, TEST_EMBEDDING_PROFILE_ID } from '../core/embeddingProfile';

export interface EmbeddingResult {
  vector: number[];
  model: string;
  profileId: string;
  dimensions: number;
}

export class EmbeddingValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EmbeddingValidationError';
  }
}

export function validateEmbedding(
  result: EmbeddingResult,
  expectedProfileId: string = embeddingProfile.id
): void {
  const { vector, dimensions, profileId } = result;

  if (profileId !== expectedProfileId) {
    throw new EmbeddingValidationError(
      `Embedding profile mismatch: expected "${expectedProfileId}", got "${profileId}"`
    );
  }

  if (dimensions !== embeddingProfile.dimensions) {
    throw new EmbeddingValidationError(
      `Configured dimension mismatch: expected ${embeddingProfile.dimensions}, got ${dimensions}`
    );
  }

  if (!Array.isArray(vector)) {
    throw new EmbeddingValidationError('Embedding vector must be an array');
  }

  if (vector.length !== embeddingProfile.dimensions) {
    throw new EmbeddingValidationError(
      `Expected ${embeddingProfile.dimensions} dimensions, received ${vector.length}`
    );
  }

  if (!vector.every((v) => typeof v === 'number' && Number.isFinite(v))) {
    throw new EmbeddingValidationError('Embedding contains non-finite values (NaN or Infinity)');
  }

  const norm = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0));
  if (norm === 0) {
    throw new EmbeddingValidationError('Zero-norm embedding is invalid for cosine search');
  }
}

export function createEmbeddingProvider(): EmbeddingProvider {
  switch (config.embeddingProvider) {
    case 'ollama':
      return new OllamaEmbeddingProvider();
    default:
      throw new Error(
        `Unsupported embedding provider: ${(config as any).embeddingProvider}`
      );
  }
}

// Support dependency injection for testing
let activeProvider: EmbeddingProvider | null = null;

export function setEmbeddingProvider(provider: EmbeddingProvider | null): void {
  if (
    config.environment === 'production' &&
    provider &&
    provider.constructor.name === 'MockEmbeddingProvider'
  ) {
    throw new Error('FATAL: Mock embeddings cannot be injected in production environments.');
  }
  activeProvider = provider;
}

export function getActiveEmbeddingProvider(): EmbeddingProvider {
  if (!activeProvider) {
    activeProvider = createEmbeddingProvider();
  }
  return activeProvider;
}

export function getActiveProfileId(): string {
  const provider = getActiveEmbeddingProvider();
  if (provider.constructor.name === 'MockEmbeddingProvider') {
    return TEST_EMBEDDING_PROFILE_ID;
  }
  return embeddingProfile.id;
}

/**
 * Single validated embedding boundary between model inference and application code.
 */
export async function generateValidatedEmbedding(text: string): Promise<EmbeddingResult> {
  const provider = getActiveEmbeddingProvider();
  const profileId = getActiveProfileId();
  const vector = await provider.generate(text);

  const result: EmbeddingResult = {
    vector,
    model: embeddingProfile.model,
    profileId,
    dimensions: embeddingProfile.dimensions,
  };

  validateEmbedding(result, profileId);
  return result;
}

export const embeddingProvider: EmbeddingProvider = {
  async generate(text: string): Promise<number[]> {
    const validated = await generateValidatedEmbedding(text);
    return validated.vector;
  },
};
