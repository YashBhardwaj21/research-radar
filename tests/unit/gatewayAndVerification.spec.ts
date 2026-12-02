import { test, expect } from '@playwright/test';
import { ExecutionGateway, AuthorizationError, BudgetExceededError } from '../../src/gateway/ExecutionGateway';
import { ModelGateway, PrivacyViolationError } from '../../src/gateway/ModelGateway';
import { DataClassification, InferenceMode, ClaimType, ProvenanceType, VerificationStatus } from '../../src/gateway/types';
import { ClaimVerifier } from '../../src/verification/ClaimVerifier';
import { HybridRetriever } from '../../src/retrieval/HybridRetriever';
import { StorageService } from '../../src/storage/StorageService';

test.describe('ExecutionGateway & ModelGateway Security Boundaries', () => {

  test('ExecutionGateway resolves default private mode and tenant context', async () => {
    const gateway = new ExecutionGateway();
    const context = await gateway.authenticate(undefined, 'user_alice', 'workspace_alpha');

    expect(context.userId).toBe('user_alice');
    expect(context.workspaceId).toBe('workspace_alpha');
    expect(context.cloudProcessingAllowed).toBe(false);
    expect(context.defaultMode).toBe(InferenceMode.PRIVATE_LOCAL);
  });

  test('ExecutionGateway rejects unauthorized tools', () => {
    const gateway = new ExecutionGateway();
    const context = {
      userId: 'user_alice',
      cloudProcessingAllowed: false,
      defaultMode: InferenceMode.PRIVATE_LOCAL,
    };

    expect(() => {
      gateway.validateExecution({
        userContext: context,
        objective: 'Test objective',
        dataClassification: DataClassification.PUBLIC_SOURCE,
        requestedTools: ['read_table', 'unauthorized_exec_shell'],
      });
    }).toThrow(AuthorizationError);
  });

  test('ExecutionGateway enforces budget caps and rejects non-positive budgets', () => {
    const gateway = new ExecutionGateway();
    const context = {
      userId: 'user_alice',
      cloudProcessingAllowed: false,
      defaultMode: InferenceMode.PRIVATE_LOCAL,
    };

    expect(() => {
      gateway.validateExecution({
        userContext: context,
        objective: 'Test objective',
        dataClassification: DataClassification.PUBLIC_SOURCE,
        budget: { maxPapers: -1 },
      });
    }).toThrow(BudgetExceededError);

    // Caps large budget to safe maximums
    const budget = gateway.validateExecution({
      userContext: context,
      objective: 'Test objective',
      dataClassification: DataClassification.PUBLIC_SOURCE,
      budget: { maxPapers: 100, maxCostUSD: 200, tokenBudget: 1000000 },
    });

    expect(budget.maxPapers).toBe(25);
    expect(budget.maxCostUSD).toBe(50.0);
    expect(budget.tokenBudget).toBe(500000);
  });

  test('ExecutionGateway sanitizes user-facing outputs by stripping internal prompts and secrets', () => {
    const gateway = new ExecutionGateway();
    const rawOutput = {
      reportId: 'rep_123',
      objective: 'Clean objective',
      internalPrompt: 'SYSTEM: You are an internal agent...',
      rawScratchpad: 'Step 1: thinking...',
      apiKey: 'secret-key-999',
      dbConnectionString: 'postgres://admin:pwd@localhost:5432',
      fullStackTrace: 'Error at line 42...',
    };

    const sanitized = gateway.sanitizeUserFacingOutput(rawOutput);

    expect(sanitized.reportId).toBe('rep_123');
    expect(sanitized.objective).toBe('Clean objective');
    expect((sanitized as any).internalPrompt).toBeUndefined();
    expect((sanitized as any).rawScratchpad).toBeUndefined();
    expect((sanitized as any).apiKey).toBeUndefined();
    expect((sanitized as any).dbConnectionString).toBeUndefined();
    expect((sanitized as any).fullStackTrace).toBeUndefined();
  });

  test('ModelGateway blocks private uploads from being sent to cloud inference', async () => {
    const modelGateway = new ModelGateway();
    const userContext = {
      userId: 'user_alice',
      cloudProcessingAllowed: true, // User enabled cloud, but data is private
      defaultMode: InferenceMode.CLOUD_ASSISTED,
    };

    await expect(
      modelGateway.executeInference(userContext, {
        prompt: 'Analyze private patient records',
        dataClassification: DataClassification.PRIVATE_UPLOAD,
        allowCloud: true,
      })
    ).rejects.toThrow(PrivacyViolationError);

    await expect(
      modelGateway.executeInference(userContext, {
        prompt: 'Review unpublished patent draft',
        dataClassification: DataClassification.UNPUBLISHED_WORK,
        allowCloud: true,
      })
    ).rejects.toThrow(PrivacyViolationError);
  });

  test('ModelGateway routes eligible public data to cloud when permitted, local otherwise', async () => {
    const modelGateway = new ModelGateway();

    // 1. Permitted public data -> Cloud
    const cloudUser = {
      userId: 'user_cloud',
      cloudProcessingAllowed: true,
      defaultMode: InferenceMode.CLOUD_ASSISTED,
    };

    const cloudRes = await modelGateway.executeInference(cloudUser, {
      prompt: 'Synthesize public open-access findings',
      dataClassification: DataClassification.PUBLIC_SOURCE,
      allowCloud: true,
    });
    expect(cloudRes.provider).toBe('cloud-glm');

    // 2. Default private user -> Local
    const privateUser = {
      userId: 'user_private',
      cloudProcessingAllowed: false,
      defaultMode: InferenceMode.PRIVATE_LOCAL,
    };

    const localRes = await modelGateway.executeInference(privateUser, {
      prompt: 'Synthesize public open-access findings in local mode',
      dataClassification: DataClassification.PUBLIC_SOURCE,
    });
    expect(localRes.provider).toBe('local-qwen');
  });
});

test.describe('Two-Tier Claim Verification & Grounding', () => {

  test('ClaimVerifier rejects claims referencing unknown paper IDs', async () => {
    const retriever = new HybridRetriever();
    const storage = new StorageService({ localStorageDir: './storage/test-verifier' });
    const verifier = new ClaimVerifier(retriever, storage);

    const validPaperSet = new Set(['paper_valid_1', 'paper_valid_2']);

    const candidate = {
      statement: 'Neural attention models improve lexical translation accuracy.',
      paperId: 'paper_fabricated_999',
      claimType: ClaimType.AUTHOR_REPORTED,
    };

    const check = await verifier.verifyEvidenceDeterministically(candidate, validPaperSet);
    expect(check.isValid).toBe(false);
    expect(check.notes).toContain('not part of the active research run');
  });

  test('ClaimVerifier rejects numerical claims missing provenance or overstating VLM approximations', async () => {
    const retriever = new HybridRetriever();
    const storage = new StorageService({ localStorageDir: './storage/test-verifier' });
    const verifier = new ClaimVerifier(retriever, storage);

    const validPaperSet = new Set(['paper_001']);

    // Missing provenance
    const check1 = await verifier.verifyEvidenceDeterministically(
      {
        statement: 'The model achieves 94.5% accuracy on ImageNet.',
        paperId: 'paper_001',
        isNumerical: true,
        claimType: ClaimType.AUTHOR_REPORTED,
      },
      validPaperSet
    );
    expect(check1.isValid).toBe(false);
    expect(check1.notes).toContain('Missing required provenanceType');

    // VLM approximation claiming exact measurement
    const check2 = await verifier.verifyEvidenceDeterministically(
      {
        statement: 'The chart demonstrates exact measurement of 42.1 ms latency.',
        paperId: 'paper_001',
        isNumerical: true,
        claimType: ClaimType.AUTHOR_REPORTED,
        provenanceType: ProvenanceType.VLM_APPROXIMATE,
      },
      validPaperSet
    );
    expect(check2.isValid).toBe(false);
    expect(check2.notes).toContain('VLM approximate values must never be presented as exact experimental measurements');
  });

  test('ClaimVerifier performs batched verification and classifies support against authoritative excerpts', async () => {
    const retriever = new HybridRetriever();
    retriever.indexChunks([
      {
        chunkId: 'chk_dense_1',
        paperId: 'paper_001',
        versionId: 'v1',
        modality: 'text',
        sectionTitle: 'Attention Scaling',
        sectionLevel: 1,
        headingPath: ['Methods'],
        content: 'Parameter efficient sparse attention mechanisms decrease GPU memory consumption by 40% during inference.',
        tokenEstimate: 20,
        chunkIndex: 0,
      },
    ]);

    const storage = new StorageService({ localStorageDir: './storage/test-verifier' });
    const verifier = new ClaimVerifier(retriever, storage);

    const validPaperSet = new Set(['paper_001']);

    const batch = [
      {
        statement: 'Sparse attention mechanisms decrease memory consumption during inference.',
        paperId: 'paper_001',
        chunkId: 'chk_dense_1',
        claimType: ClaimType.AUTHOR_REPORTED,
        provenanceType: ProvenanceType.TEXT_REPORTED,
      },
      {
        statement: 'Quantum teleportation circuits achieve zero latency across interplanetary satellites.',
        paperId: 'paper_001',
        chunkId: 'chk_dense_1',
        claimType: ClaimType.AUTHOR_REPORTED,
        provenanceType: ProvenanceType.TEXT_REPORTED,
      },
      {
        statement: 'Fabricated finding from ghost paper.',
        paperId: 'ghost_paper',
        claimType: ClaimType.AUTHOR_REPORTED,
      },
    ];

    const results = await verifier.verifyClaimsBatch(batch, validPaperSet);
    expect(results.length).toBe(3);

    expect(results[0].verificationStatus).toBe(VerificationStatus.SUPPORTED);
    expect(results[0].authoritativeExcerpt).toContain('Parameter efficient sparse attention');

    expect(results[1].verificationStatus).toBe(VerificationStatus.OVERSTATED);

    expect(results[2].verificationStatus).toBe(VerificationStatus.REJECTED_INVALID_EVIDENCE);
  });
});
