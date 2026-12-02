import dotenv from 'dotenv';
import path from 'path';
import { embeddingProfile } from './embeddingProfile';

// Load .env file
dotenv.config({ path: path.resolve(process.cwd(), '.env') });

// Parse Redis host/port from REDIS_URL when individual vars aren't set
const redisUrl = process.env.REDIS_URL || 'redis://localhost:6379/0';
function parseRedisUrl(url: string): { host: string; port: number } {
  try {
    const parsed = new URL(url);
    return { host: parsed.hostname, port: parseInt(parsed.port || '6379', 10) };
  } catch {
    return { host: 'localhost', port: 6379 };
  }
}
const parsedRedis = parseRedisUrl(redisUrl);

// Cache versioning based on deployment state
const packageVersion = process.env.npm_package_version || '1.0.0';
const cacheVersion = process.env.GIT_SHA || packageVersion;

export const SOURCE_TTL: Record<string, number> = {
  pubmedextractor: 86400, // 24h
  arxivextractor: 21600, // 6h
  semanticscholarextractor: 43200 // 12h
};

const isTest = process.env.NODE_ENV === 'test';
const isProduction =
  process.env.NODE_ENV === 'production' ||
  process.env.ENVIRONMENT === 'production';

// Database URL configuration: Fail startup if missing outside tests
const databaseUrl = process.env.DATABASE_URL?.trim();
if (!isTest && !databaseUrl) {
  throw new Error('DATABASE_URL must be configured');
}

// API Key authentication: Require explicit key outside tests and reject placeholders in production
const apiKey = process.env.API_KEY?.trim();
const KNOWN_PLACEHOLDERS = new Set([
  'replace-with-a-random-secret',
  'default-secret-key-change-me',
  'your-api-key-here',
  'dev_api_key_placeholder',
  'change-me',
]);

function isPlaceholderSecret(key?: string): boolean {
  if (!key) return true;
  const lower = key.toLowerCase().trim();
  return KNOWN_PLACEHOLDERS.has(lower) || lower.includes('change-me') || lower.includes('replace-with');
}

if (!isTest && !apiKey) {
  throw new Error('API_KEY must be configured');
}

if (isProduction && isPlaceholderSecret(apiKey)) {
  throw new Error('A secure non-placeholder API_KEY is required in production environments.');
}

export const config = {
  cacheVersion,
  environment: process.env.ENVIRONMENT || 'development',
  logLevel: process.env.LOG_LEVEL || 'info',
  databaseUrl: databaseUrl || (isTest ? 'postgresql://postgres:postgres@localhost:5432/research_radar' : ''),
  // Backwards compatibility alias during property migration
  get postgresUrl(): string {
    return this.databaseUrl;
  },
  redisUrl,
  redisHost: process.env.REDIS_HOST || parsedRedis.host,
  redisPort: parseInt(process.env.REDIS_PORT || String(parsedRedis.port), 10),
  browserHeadless: process.env.BROWSER_HEADLESS !== 'false',
  browserTimeoutMs: parseInt(process.env.BROWSER_TIMEOUT_MS || '30000', 10),
  maxWorkers: parseInt(process.env.MAX_WORKERS || '5', 10),
  maxContexts: parseInt(process.env.MAX_CONTEXTS || '10', 10),
  apiKey: apiKey || (isTest ? 'test-api-key' : ''),
  titleSimThreshold: parseFloat(process.env.TITLE_SIM_THRESHOLD || '0.92'),
  sourceWeights: process.env.SOURCE_WEIGHTS ? JSON.parse(process.env.SOURCE_WEIGHTS) : { pubmed: 1.10, arxiv: 1.03 },
  embeddingProvider: embeddingProfile.provider,
  embeddingBaseUrl: process.env.EMBEDDING_BASE_URL || 'http://localhost:11434', // For LM Studio use http://localhost:1234/v1
  embeddingModel: embeddingProfile.model,
  embeddingDim: embeddingProfile.dimensions,
  embeddingProfileId: embeddingProfile.id,
  sessionDir: process.env.SESSION_DIR || './sessions',
  ollamaBaseUrl: process.env.OLLAMA_BASE_URL || 'http://localhost:11434',
  llmModel: process.env.LLM_MODEL || 'qwen3.5:4b',
  zaiApiKey: (process.env.ZAI_API_KEY || '').trim().replace(/^["']|["']$/g, ''),
  zaiBaseUrl: process.env.ZAI_BASE_URL || 'https://open.bigmodel.cn/api/paas/v4',
  zaiTextModel: process.env.ZAI_TEXT_MODEL || 'glm-4.7-flash',
  zaiVisionModel: process.env.ZAI_VISION_MODEL || 'glm-4.6v-flash',
};

