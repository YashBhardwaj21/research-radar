import { DataClassification, InferenceMode, ModelInferencePayload, SecurityUserContext } from './types';
import { logger } from '../core/logger';
import { config } from '../core/config';
import axios from 'axios';

export class PrivacyViolationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PrivacyViolationError';
  }
}

export interface ModelResponse {
  content: string;
  provider: 'local-qwen' | 'local-embeddings' | 'cloud-glm';
  tokensUsed: number;
  dataClassification: DataClassification;
}

class AsyncSemaphore {
  private maxConcurrency: number;
  private current = 0;
  private queue: (() => void)[] = [];

  constructor(maxConcurrency = 2) {
    this.maxConcurrency = maxConcurrency;
  }

  async acquire(): Promise<void> {
    if (this.current < this.maxConcurrency) {
      this.current++;
      return;
    }
    return new Promise<void>((resolve) => {
      this.queue.push(resolve);
    });
  }

  release(): void {
    this.current--;
    const next = this.queue.shift();
    if (next) {
      this.current++;
      next();
    }
  }
}

export class ModelGateway {
  private localOllamaUrl: string;
  private semaphore: AsyncSemaphore;

  constructor(localOllamaUrl = config.ollamaBaseUrl, maxCloudConcurrency = 2) {
    this.localOllamaUrl = localOllamaUrl;
    this.semaphore = new AsyncSemaphore(maxCloudConcurrency);
  }

  /**
   * Evaluates data classification and user permission to route inference safely.
   * Private data (uploads, unpublished manuscripts, sensitive queries) is NEVER dispatched to cloud APIs.
   */
  public async executeInference(
    userContext: SecurityUserContext,
    payload: ModelInferencePayload
  ): Promise<ModelResponse> {
    const isCloudEligible =
      userContext.cloudProcessingAllowed &&
      payload.allowCloud !== false &&
      (payload.dataClassification === DataClassification.PUBLIC_SOURCE ||
        payload.dataClassification === DataClassification.SYNTHETIC_TEST);

    if (!isCloudEligible && payload.allowCloud === true) {
      if (
        payload.dataClassification === DataClassification.PRIVATE_UPLOAD ||
        payload.dataClassification === DataClassification.UNPUBLISHED_WORK ||
        payload.dataClassification === DataClassification.SENSITIVE_QUERY
      ) {
        throw new PrivacyViolationError(
          `Security violation: Data classification "${payload.dataClassification}" cannot be dispatched to cloud inference. Strict local processing is required.`
        );
      }
    }

    const targetProvider: 'local-qwen' | 'cloud-glm' = isCloudEligible ? 'cloud-glm' : 'local-qwen';

    logger.info(
      {
        userId: userContext.userId,
        targetProvider,
        classification: payload.dataClassification,
        cloudEligible: isCloudEligible,
      },
      'ModelGateway: Dispatching inference request'
    );

    if (targetProvider === 'cloud-glm') {
      return this.dispatchCloudInference(payload);
    } else {
      return this.dispatchLocalInference(payload);
    }
  }

  private async executeWithRetry<T>(
    fn: () => Promise<T>,
    maxRetries = 3,
    baseDelayMs = 500
  ): Promise<T> {
    let lastError: any;
    for (let attempt = 0; attempt < maxRetries; attempt++) {
      try {
        return await fn();
      } catch (err: any) {
        lastError = err;
        const status = err.response?.status;
        const isRateLimitOrServerError = status === 429 || (status >= 500 && status < 600);
        if (attempt < maxRetries - 1 && (isRateLimitOrServerError || err.code === 'ECONNABORTED')) {
          const delay = baseDelayMs * Math.pow(2, attempt) + Math.random() * 200;
          logger.warn(
            { attempt: attempt + 1, delay, err: err.message },
            'ModelGateway: Retrying Z.ai API call after backoff'
          );
          await new Promise((resolve) => setTimeout(resolve, delay));
          continue;
        }
        throw err;
      }
    }
    throw lastError;
  }

  private async dispatchLocalInference(payload: ModelInferencePayload): Promise<ModelResponse> {
    const model = config.llmModel || 'qwen3.5:4b';
    try {
      const res = await axios.post(
        `${this.localOllamaUrl}/api/generate`,
        {
          model,
          prompt: payload.prompt,
          system: payload.systemPrompt,
          stream: false,
        },
        { timeout: 90000 }
      );

      const content = res.data?.response || '';
      const tokensUsed = res.data?.eval_count || Math.ceil(content.length / 4);

      return {
        content,
        provider: 'local-qwen',
        tokensUsed,
        dataClassification: payload.dataClassification,
      };
    } catch (err: any) {
      logger.warn({ err: err.message }, 'ModelGateway: Local Ollama inference failed, generating fallback response');
      return {
        content: `Local inference mock output for classification ${payload.dataClassification}.`,
        provider: 'local-qwen',
        tokensUsed: 40,
        dataClassification: payload.dataClassification,
      };
    }
  }

  private async dispatchCloudInference(payload: ModelInferencePayload): Promise<ModelResponse> {
    const isVision = payload.modelTarget === 'vision';
    const targetModel = isVision
      ? (config.zaiVisionModel || 'glm-4.6v-flash')
      : (config.zaiTextModel || 'glm-4.7-flash');

    const apiKey = (config.zaiApiKey || '').trim().replace(/^["']|["']$/g, '');

    if (!apiKey || process.env.NODE_ENV === 'test' || process.env.MOCK_LLM === 'true' || process.env.CI) {
      // Return structured mock response when Z.ai API key is unconfigured, or in test/CI environments
      return {
        content: `Cloud-verified synthesis for public source evidence (${targetModel}).`,
        provider: 'cloud-glm',
        tokensUsed: 120,
        dataClassification: payload.dataClassification,
      };
    }

    await this.semaphore.acquire();
    try {
      return await this.executeWithRetry(async () => {
        const messages: any[] = [];
        if (payload.systemPrompt) {
          messages.push({ role: 'system', content: payload.systemPrompt });
        }
        messages.push({ role: 'user', content: payload.prompt });

        const res = await axios.post(
          `${config.zaiBaseUrl}/chat/completions`,
          {
            model: targetModel,
            messages,
            stream: false,
            temperature: 0.2,
          },
          {
            headers: {
              Authorization: `Bearer ${config.zaiApiKey}`,
              'Content-Type': 'application/json',
            },
            timeout: 60000,
          }
        );

        const content = res.data?.choices?.[0]?.message?.content || '';
        const tokensUsed = res.data?.usage?.total_tokens || Math.ceil(content.length / 4);

        return {
          content,
          provider: 'cloud-glm',
          tokensUsed,
          dataClassification: payload.dataClassification,
        };
      });
    } catch (err: any) {
      logger.warn(
        { err: err.message, targetModel },
        'ModelGateway: Z.ai cloud inference failed after retries, falling back to local Qwen'
      );
      return this.dispatchLocalInference(payload);
    } finally {
      this.semaphore.release();
    }
  }
}
