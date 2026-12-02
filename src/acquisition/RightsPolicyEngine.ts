export enum RetrievalStatus {
  NOT_CHECKED = 'NOT_CHECKED',
  IN_PROGRESS = 'IN_PROGRESS',
  AVAILABLE = 'AVAILABLE',
  NO_CANDIDATE_FOUND = 'NO_CANDIDATE_FOUND',
  ACCESS_RESTRICTED = 'ACCESS_RESTRICTED',
  RETRIEVAL_FAILED = 'RETRIEVAL_FAILED',
}

export enum ContentAvailability {
  METADATA_ONLY = 'METADATA_ONLY',
  ABSTRACT_ONLY = 'ABSTRACT_ONLY',
  FULL_TEXT = 'FULL_TEXT',
}

export enum RightsStatus {
  VERIFIED_PERMITTED = 'VERIFIED_PERMITTED',
  LICENSE_UNVERIFIED = 'LICENSE_UNVERIFIED',
  RESTRICTED = 'RESTRICTED',
  USER_SUPPLIED_PRIVATE = 'USER_SUPPLIED_PRIVATE',
}

export interface AccessRecordEvaluation {
  retrieval: RetrievalStatus;
  content: ContentAvailability;
  rights: RightsStatus;
  isDownloadPermitted: boolean;
  isRedistributionPermitted: boolean;
  reason: string;
}

export class RightsPolicyEngine {
  private static readonly PERMISSIVE_LICENSES = new Set([
    'cc-by',
    'cc-by-4.0',
    'cc0',
    'public-domain',
    'arxiv-permissive',
    'open-access',
  ]);

  private static readonly RESTRICTED_LICENSES = new Set([
    'all-rights-reserved',
    'closed-access',
    'subscription-only',
  ]);

  /**
   * Evaluates the legal access and processing rights for a document candidate
   */
  public static evaluate(
    hasPdfUrl: boolean,
    license?: string | null,
    isOpenAccess = false,
    sourceProvider = 'unknown'
  ): AccessRecordEvaluation {
    const normLicense = (license || '').toLowerCase().trim();

    // 1. Explicitly restricted licenses
    if (this.RESTRICTED_LICENSES.has(normLicense)) {
      return {
        retrieval: RetrievalStatus.ACCESS_RESTRICTED,
        content: ContentAvailability.ABSTRACT_ONLY,
        rights: RightsStatus.RESTRICTED,
        isDownloadPermitted: false,
        isRedistributionPermitted: false,
        reason: 'License explicitly restricts access to subscribers or rights holders.',
      };
    }

    // 2. Verified permissive open-access licenses
    if (this.PERMISSIVE_LICENSES.has(normLicense) || sourceProvider === 'arxiv') {
      return {
        retrieval: hasPdfUrl ? RetrievalStatus.AVAILABLE : RetrievalStatus.NO_CANDIDATE_FOUND,
        content: hasPdfUrl ? ContentAvailability.FULL_TEXT : ContentAvailability.ABSTRACT_ONLY,
        rights: RightsStatus.VERIFIED_PERMITTED,
        isDownloadPermitted: hasPdfUrl,
        isRedistributionPermitted: true,
        reason: 'Permissive open-access license verified for storage and scientific text processing.',
      };
    }

    // 3. Open access flag present but unverified license string
    if (isOpenAccess && hasPdfUrl) {
      return {
        retrieval: RetrievalStatus.AVAILABLE,
        content: ContentAvailability.FULL_TEXT,
        rights: RightsStatus.LICENSE_UNVERIFIED,
        isDownloadPermitted: true,
        isRedistributionPermitted: false,
        reason: 'Open access candidate found, but specific redistribution license is unverified.',
      };
    }

    // 4. Fallback: Abstract or metadata only
    return {
      retrieval: hasPdfUrl ? RetrievalStatus.AVAILABLE : RetrievalStatus.NO_CANDIDATE_FOUND,
      content: hasPdfUrl ? ContentAvailability.FULL_TEXT : ContentAvailability.METADATA_ONLY,
      rights: RightsStatus.LICENSE_UNVERIFIED,
      isDownloadPermitted: hasPdfUrl,
      isRedistributionPermitted: false,
      reason: 'No open license verified; default to local analysis with restricted distribution.',
    };
  }
}
