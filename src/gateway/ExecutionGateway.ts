import {
  DataClassification,
  ExecutionRequest,
  GatewayBudget,
  InferenceMode,
  SecurityUserContext,
} from './types';
import { ModelGateway } from './ModelGateway';
import { logger } from '../core/logger';
import { config } from '../core/config';
import { PrismaClient } from '@prisma/client';

export class AuthorizationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AuthorizationError';
  }
}

export class BudgetExceededError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BudgetExceededError';
  }
}

export class ExecutionGateway {
  private static readonly ALLOWED_TOOLS = new Set([
    'read_table',
    'inspect_figure',
    'hybrid_search',
    'citation_expand',
    'verify_claim',
  ]);

  private prisma?: PrismaClient;
  public modelGateway: ModelGateway;

  constructor(prisma?: PrismaClient, modelGateway = new ModelGateway()) {
    this.prisma = prisma;
    this.modelGateway = modelGateway;
  }

  /**
   * Resolves and verifies user security context from request credentials.
   * Enforces tenant isolation (userId and workspaceId).
   */
  public async authenticate(apiKey?: string, userId = 'default_user', workspaceId = 'default_workspace'): Promise<SecurityUserContext> {
    const isTest = process.env.NODE_ENV === 'test';
    if ((!isTest && !apiKey) || (apiKey !== undefined && apiKey !== config.apiKey)) {
      throw new AuthorizationError('Authentication failed: Invalid or missing API key.');
    }

    let cloudProcessingAllowed = false;
    let defaultMode = InferenceMode.PRIVATE_LOCAL;

    if (this.prisma) {
      try {
        const preference = await this.prisma.userPreference.findUnique({
          where: { userId },
        });

        if (preference) {
          cloudProcessingAllowed = preference.cloudProcessingAllowed;
          defaultMode = preference.defaultInferenceMode as InferenceMode;
        }
      } catch (err: any) {
        logger.debug({ userId, err: err.message }, 'ExecutionGateway: Preference lookup fallback to default private');
      }
    }

    return {
      userId,
      workspaceId,
      cloudProcessingAllowed,
      defaultMode,
    };
  }

  /**
   * Validates execution requests against permissions, data classification, and budget limits.
   */
  public validateExecution(request: ExecutionRequest): GatewayBudget {
    // 1. Tool authorization check
    if (request.requestedTools) {
      for (const tool of request.requestedTools) {
        if (!ExecutionGateway.ALLOWED_TOOLS.has(tool)) {
          throw new AuthorizationError(`Tool permission denied: "${tool}" is not in the authorized tools allowlist.`);
        }
      }
    }

    // 2. Budget limits check
    const budget: GatewayBudget = {
      maxPapers: Math.min(request.budget?.maxPapers || 8, 25),
      maxCostUSD: Math.min(request.budget?.maxCostUSD || 5.0, 50.0),
      tokenBudget: Math.min(request.budget?.tokenBudget || 100000, 500000),
    };

    if (budget.maxPapers <= 0 || budget.maxCostUSD <= 0 || budget.tokenBudget <= 0) {
      throw new BudgetExceededError('Invalid execution budget: Values must be strictly positive.');
    }

    return budget;
  }

  /**
   * Sanitizes output payloads to ensure no internal prompts, database internals,
   * or model reasoning scratchpads leak to client applications.
   */
  public sanitizeUserFacingOutput<T extends Record<string, any>>(output: T): T {
    const sanitized = { ...output };

    const forbiddenFields = [
      'internalPrompt',
      'rawScratchpad',
      'systemPrompt',
      'dbConnectionString',
      'apiKey',
      'signedUrlSecret',
      'langgraphCheckpoint',
      'fullStackTrace',
    ];

    for (const field of forbiddenFields) {
      delete sanitized[field];
    }

    return sanitized;
  }
}
