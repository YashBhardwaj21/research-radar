import { test, expect } from '@playwright/test';
import { RightsPolicyEngine, RetrievalStatus, RightsStatus, ContentAvailability } from '../../src/acquisition/RightsPolicyEngine';
import { SecureDownloader } from '../../src/acquisition/SecureDownloader';
import { FullTextResolver } from '../../src/acquisition/FullTextResolver';
import { Deduplicator } from '../../src/processing/Deduplicator';
import { AdapterRegistry } from '../../src/discovery/AdapterRegistry';

test.describe('Discovery & Acquisition Verification', () => {

  test('RightsPolicyEngine correctly evaluates permissive open-access licenses', () => {
    const evaluation = RightsPolicyEngine.evaluate(true, 'cc-by-4.0', true, 'openalex');
    expect(evaluation.rights).toBe(RightsStatus.VERIFIED_PERMITTED);
    expect(evaluation.retrieval).toBe(RetrievalStatus.AVAILABLE);
    expect(evaluation.content).toBe(ContentAvailability.FULL_TEXT);
    expect(evaluation.isDownloadPermitted).toBe(true);
    expect(evaluation.isRedistributionPermitted).toBe(true);
  });

  test('RightsPolicyEngine restricts closed-access subscription licenses', () => {
    const evaluation = RightsPolicyEngine.evaluate(false, 'all-rights-reserved', false, 'publisher');
    expect(evaluation.rights).toBe(RightsStatus.RESTRICTED);
    expect(evaluation.retrieval).toBe(RetrievalStatus.ACCESS_RESTRICTED);
    expect(evaluation.isDownloadPermitted).toBe(false);
    expect(evaluation.isRedistributionPermitted).toBe(false);
  });

  test('RightsPolicyEngine handles open access flag with unverified license', () => {
    const evaluation = RightsPolicyEngine.evaluate(true, null, true, 'openalex');
    expect(evaluation.rights).toBe(RightsStatus.LICENSE_UNVERIFIED);
    expect(evaluation.retrieval).toBe(RetrievalStatus.AVAILABLE);
    expect(evaluation.isDownloadPermitted).toBe(true);
    expect(evaluation.isRedistributionPermitted).toBe(false);
  });

  test('SecureDownloader detects private IP ranges to block SSRF', () => {
    // Loopback
    expect(SecureDownloader.isPrivateIp('127.0.0.1')).toBe(true);
    expect(SecureDownloader.isPrivateIp('::1')).toBe(true);
    // RFC 1918 Private ranges
    expect(SecureDownloader.isPrivateIp('10.0.1.5')).toBe(true);
    expect(SecureDownloader.isPrivateIp('192.168.1.1')).toBe(true);
    expect(SecureDownloader.isPrivateIp('172.16.0.1')).toBe(true);
    expect(SecureDownloader.isPrivateIp('172.31.255.254')).toBe(true);
    // Cloud metadata link-local
    expect(SecureDownloader.isPrivateIp('169.254.169.254')).toBe(true);
    // Public IPs should not be blocked
    expect(SecureDownloader.isPrivateIp('8.8.8.8')).toBe(false);
    expect(SecureDownloader.isPrivateIp('142.250.190.46')).toBe(false);
  });

  test('SecureDownloader rejects invalid protocols', async () => {
    await expect(SecureDownloader.download('ftp://example.com/paper.pdf')).rejects.toThrow(
      /Invalid protocol: "ftp:"/
    );
    await expect(SecureDownloader.download('file:///etc/passwd')).rejects.toThrow(
      /Invalid protocol: "file:"/
    );
  });

  test('AdapterRegistry manages adapters and formats multi-source search results', () => {
    const registry = new AdapterRegistry();
    const adapters = registry.getAllAdapters();
    expect(adapters.length).toBeGreaterThanOrEqual(4);

    const openalex = registry.getAdapter('openalex');
    expect(openalex).toBeDefined();
    expect(openalex?.providerName).toBe('openalex');

    const arxiv = registry.getAdapter('arxiv');
    expect(arxiv).toBeDefined();
    expect(arxiv?.providerName).toBe('arxiv');

    const pubmed = registry.getAdapter('pubmed');
    expect(pubmed).toBeDefined();
    expect(pubmed?.providerName).toBe('pubmed');
  });

  test('Deduplicator normalizes titles accurately', () => {
    const titleA = 'Attention Is All You Need!';
    const titleB = 'attention is all you need';
    expect(Deduplicator.normalizeTitle(titleA)).toBe(Deduplicator.normalizeTitle(titleB));
    expect(Deduplicator.normalizeTitle(titleA)).toBe('attentionisallyouneed');
  });

  test('FullTextResolver evaluates rights and candidate waterfall for closed access works', async () => {
    const draft = {
      id: 'draft-closed-001',
      source: 'crossref',
      sourceId: 'cr-001',
      title: 'Proprietary Neural Network Architecture',
      abstract: 'Abstract for proprietary article.',
      authors: ['Researcher X'],
      publicationDate: '2022-01-01',
      isOpenAccess: false,
      license: 'all-rights-reserved',
    };

    const resolution = await FullTextResolver.resolveAndAcquire(draft);
    expect(resolution.paperId).toBe('draft-closed-001');
    expect(resolution.contentAvailability).toBe(ContentAvailability.ABSTRACT_ONLY);
    expect(resolution.retrievalStatus).toBe(RetrievalStatus.ACCESS_RESTRICTED);
  });
});
