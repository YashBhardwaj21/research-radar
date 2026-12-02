import { EmbeddingProvider } from './EmbeddingProvider';
import { config } from '../core/config';

export class MockEmbeddingProvider implements EmbeddingProvider {
  async generate(_text: string): Promise<number[]> {
    // Return a dummy vector matching configured embedding dimension (1024 by default)
    return Array(config.embeddingDim || 1024).fill(0.1);
  }
}
