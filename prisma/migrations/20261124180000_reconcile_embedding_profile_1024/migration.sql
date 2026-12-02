-- CreateEnum
CREATE TYPE "PhaseName" AS ENUM ('RETRIEVAL', 'EXTRACTION', 'RESOLUTION', 'GRAPH_WRITE', 'SYNTHESIS');

-- CreateEnum
CREATE TYPE "PhaseStatus" AS ENUM ('PENDING', 'RUNNING', 'COMPLETED', 'FAILED');

-- CreateEnum
CREATE TYPE "EmbeddingSourceType" AS ENUM ('PAPER_CHUNK', 'PAPER_SUMMARY', 'REPORT');

-- CreateEnum
CREATE TYPE "EntityType" AS ENUM ('AUTHOR', 'DATASET', 'METHOD', 'INSTITUTION', 'TOPIC', 'RESEARCH_AREA', 'VENUE', 'PUBLISHER', 'KEYWORD');

-- CreateEnum
CREATE TYPE "ReportSectionType" AS ENUM ('METHODOLOGY', 'KEY_FINDINGS', 'DATASET_TABLES', 'REFERENCES', 'LIMITATIONS', 'FUTURE_WORK', 'OTHER');

-- CreateEnum
CREATE TYPE "RetrievalStatus" AS ENUM ('NOT_CHECKED', 'IN_PROGRESS', 'AVAILABLE', 'NO_CANDIDATE_FOUND', 'ACCESS_RESTRICTED', 'RETRIEVAL_FAILED');

-- CreateEnum
CREATE TYPE "ContentAvailability" AS ENUM ('METADATA_ONLY', 'ABSTRACT_ONLY', 'FULL_TEXT');

-- CreateEnum
CREATE TYPE "RightsStatus" AS ENUM ('VERIFIED_PERMITTED', 'LICENSE_UNVERIFIED', 'RESTRICTED', 'USER_SUPPLIED_PRIVATE');

-- CreateEnum
CREATE TYPE "DocumentExtractionStatus" AS ENUM ('QUEUED', 'RUNNING', 'SUCCEEDED', 'PARTIAL', 'FAILED', 'UNSUPPORTED');

-- CreateEnum
CREATE TYPE "ElementType" AS ENUM ('FIGURE', 'TABLE', 'EQUATION');

-- DropIndex
DROP INDEX IF EXISTS "paper_embedding_idx";

-- Invalidate any legacy non-1024-dimensional embeddings prior to altering column type
UPDATE "Paper"
SET
  "embedding" = NULL,
  "embeddingModel" = NULL,
  "embeddingStatus" = 'PENDING'
WHERE "embedding" IS NOT NULL
  AND vector_dims("embedding") <> 1024;

ALTER TABLE "Paper" ALTER COLUMN "embedding" TYPE vector(1024);

-- AlterTable
ALTER TABLE "Paper" ADD COLUMN     "authorSearch" TEXT,
ADD COLUMN     "datasetSearch" TEXT,
ADD COLUMN     "embeddingProfileId" TEXT,
ADD COLUMN     "methodSearch" TEXT,
ADD COLUMN     "publisherId" TEXT,
ADD COLUMN     "venueId" TEXT;

-- AlterTable
ALTER TABLE "ScrapeJob" ADD COLUMN     "completedPapers" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "failedPapers" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "topic" TEXT NOT NULL,
ADD COLUMN     "totalPapers" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "userId" TEXT;

-- CreateTable
CREATE TABLE "ResolutionRegistry" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "url" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ResolutionRegistry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'USER',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserSession" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "refreshTokenHash" TEXT NOT NULL,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "revoked" BOOLEAN NOT NULL DEFAULT false,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UserSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Report" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "topic" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Report_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReportVersion" (
    "id" TEXT NOT NULL,
    "reportId" TEXT NOT NULL,
    "versionNumber" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'QUEUED',
    "executiveSummary" TEXT,
    "metadata" JSONB,
    "generationStartedAt" TIMESTAMP(3),
    "generationCompletedAt" TIMESTAMP(3),
    "errorMessage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReportVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReportSection" (
    "id" TEXT NOT NULL,
    "reportVersionId" TEXT NOT NULL,
    "type" "ReportSectionType" NOT NULL,
    "title" TEXT,
    "content" JSONB NOT NULL,
    "orderIndex" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ReportSection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReportDatasetSummary" (
    "id" TEXT NOT NULL,
    "reportVersionId" TEXT NOT NULL,
    "datasetId" TEXT NOT NULL,
    "usageCount" INTEGER NOT NULL DEFAULT 0,
    "summary" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReportDatasetSummary_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReportInfluentialPaper" (
    "id" TEXT NOT NULL,
    "reportVersionId" TEXT NOT NULL,
    "paperId" TEXT NOT NULL,
    "citationCount" INTEGER NOT NULL DEFAULT 0,
    "relevanceScore" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    "summary" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReportInfluentialPaper_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ResearchTopicCache" (
    "id" TEXT NOT NULL,
    "topic" TEXT NOT NULL,
    "lastScraped" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "paperCount" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'FRESH',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ResearchTopicCache_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SourceHealthMetric" (
    "id" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "successRate" DOUBLE PRECISION NOT NULL DEFAULT 100.0,
    "avgResponseTimeMs" INTEGER NOT NULL DEFAULT 0,
    "lastSuccess" TIMESTAMP(3),
    "lastFailure" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SourceHealthMetric_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JobEvent" (
    "id" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "JobEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "action" TEXT NOT NULL,
    "resource" TEXT NOT NULL,
    "metadata" JSONB,
    "timestamp" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CanonicalEntity" (
    "id" TEXT NOT NULL,
    "type" "EntityType" NOT NULL,
    "canonicalName" TEXT NOT NULL,
    "confidence" DOUBLE PRECISION NOT NULL DEFAULT 1.0,
    "version" TEXT NOT NULL DEFAULT '1.0',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CanonicalEntity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EntityAlias" (
    "id" TEXT NOT NULL,
    "canonicalEntityId" TEXT NOT NULL,
    "alias" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "confidence" DOUBLE PRECISION NOT NULL DEFAULT 1.0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EntityAlias_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExtractionRun" (
    "id" TEXT NOT NULL,
    "modelVersion" TEXT NOT NULL,
    "promptVersion" TEXT NOT NULL,
    "graphVersion" TEXT NOT NULL,
    "affectedPapers" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ExtractionRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExtractedEntityRaw" (
    "id" TEXT NOT NULL,
    "paperId" TEXT NOT NULL,
    "rawOutput" JSONB NOT NULL,
    "modelName" TEXT NOT NULL,
    "promptVersion" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ExtractedEntityRaw_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DocumentEmbedding" (
    "id" TEXT NOT NULL,
    "sourceType" "EmbeddingSourceType" NOT NULL,
    "sourceId" TEXT NOT NULL,
    "chunkIndex" INTEGER,
    "content" TEXT NOT NULL,
    "embedding" vector(1024) NOT NULL,
    "modelVersion" TEXT NOT NULL,
    "embeddingProfileId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DocumentEmbedding_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CitationSource" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "url" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CitationSource_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaperCitationStat" (
    "id" TEXT NOT NULL,
    "paperId" TEXT NOT NULL,
    "citationCount" INTEGER NOT NULL,
    "citationSourceId" TEXT NOT NULL,
    "capturedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaperCitationStat_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EntityMetadata" (
    "id" TEXT NOT NULL,
    "canonicalEntityId" TEXT NOT NULL,
    "metadata" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EntityMetadata_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EntityResolutionSource" (
    "id" TEXT NOT NULL,
    "canonicalEntityId" TEXT NOT NULL,
    "resolutionRegistryId" TEXT NOT NULL,
    "externalId" TEXT NOT NULL,
    "confidence" DOUBLE PRECISION NOT NULL DEFAULT 1.0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EntityResolutionSource_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Venue" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" TEXT,
    "issn" TEXT,
    "acronym" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Venue_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Publisher" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "website" TEXT,
    "country" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Publisher_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaperContent" (
    "id" TEXT NOT NULL,
    "paperId" TEXT NOT NULL,
    "fullText" TEXT,
    "sections" JSONB,
    "references" JSONB,
    "chunkCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PaperContent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaperChunk" (
    "id" TEXT NOT NULL,
    "paperId" TEXT NOT NULL,
    "paperContentId" TEXT NOT NULL,
    "chunkIndex" INTEGER NOT NULL,
    "content" TEXT NOT NULL,
    "tokenCount" INTEGER,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaperChunk_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaperFile" (
    "id" TEXT NOT NULL,
    "paperId" TEXT NOT NULL,
    "fileKey" TEXT NOT NULL,
    "checksum" TEXT,
    "mimeType" TEXT NOT NULL DEFAULT 'application/pdf',
    "sizeBytes" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaperFile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JobPhase" (
    "id" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "phase" "PhaseName" NOT NULL,
    "status" "PhaseStatus" NOT NULL DEFAULT 'PENDING',
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "error" TEXT,

    CONSTRAINT "JobPhase_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaperGraphSync" (
    "id" TEXT NOT NULL,
    "paperId" TEXT NOT NULL,
    "syncedAt" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "error" TEXT,
    "version" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PaperGraphSync_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReportMethodSummary" (
    "id" TEXT NOT NULL,
    "reportVersionId" TEXT NOT NULL,
    "methodId" TEXT NOT NULL,
    "usageCount" INTEGER NOT NULL DEFAULT 0,
    "summary" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReportMethodSummary_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReportShare" (
    "id" TEXT NOT NULL,
    "reportId" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReportShare_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserLibrary" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "paperId" TEXT NOT NULL,
    "savedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UserLibrary_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaperIdentifier" (
    "id" TEXT NOT NULL,
    "paperId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaperIdentifier_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaperVersion" (
    "id" TEXT NOT NULL,
    "paperId" TEXT NOT NULL,
    "versionNumber" INTEGER NOT NULL DEFAULT 1,
    "versionLabel" TEXT NOT NULL DEFAULT 'preprint',
    "publishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaperVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaperLocation" (
    "id" TEXT NOT NULL,
    "paperVersionId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "landingPageUrl" TEXT NOT NULL,
    "pdfUrl" TEXT,
    "xmlUrl" TEXT,
    "isBestOpen" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "PaperLocation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaperAccessRecord" (
    "id" TEXT NOT NULL,
    "paperVersionId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "retrieval" "RetrievalStatus" NOT NULL DEFAULT 'NOT_CHECKED',
    "content" "ContentAvailability" NOT NULL DEFAULT 'METADATA_ONLY',
    "rights" "RightsStatus" NOT NULL DEFAULT 'LICENSE_UNVERIFIED',
    "licenseUrl" TEXT,
    "evidence" JSONB,
    "checkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaperAccessRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaperAsset" (
    "id" TEXT NOT NULL,
    "paperVersionId" TEXT NOT NULL,
    "sourceProvider" TEXT NOT NULL,
    "sourceUrl" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "fileSize" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "licenseId" TEXT,
    "licenseUrl" TEXT,
    "accessMethod" TEXT NOT NULL DEFAULT 'API_DOWNLOAD',
    "retrievedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaperAsset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DocumentExtractionRun" (
    "id" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "parserName" TEXT NOT NULL,
    "parserVersion" TEXT NOT NULL,
    "configHash" TEXT NOT NULL,
    "status" "DocumentExtractionStatus" NOT NULL DEFAULT 'QUEUED',
    "error" TEXT,
    "warnings" JSONB,
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DocumentExtractionRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaperElement" (
    "id" TEXT NOT NULL,
    "paperVersionId" TEXT NOT NULL,
    "type" "ElementType" NOT NULL,
    "caption" TEXT,
    "label" TEXT,
    "pageNumber" INTEGER,
    "xmlId" TEXT,
    "sourceLocator" TEXT,
    "rawCoordinates" JSONB NOT NULL,
    "normalizedBox" JSONB NOT NULL,
    "storageKey" TEXT,
    "tableDataJson" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaperElement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ElementAnalysis" (
    "id" TEXT NOT NULL,
    "elementId" TEXT NOT NULL,
    "question" TEXT NOT NULL,
    "interpretation" TEXT NOT NULL,
    "modelName" TEXT NOT NULL,
    "promptVersion" TEXT NOT NULL,
    "imageHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ElementAnalysis_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaperCitation" (
    "id" TEXT NOT NULL,
    "citingPaperId" TEXT NOT NULL,
    "citedPaperId" TEXT NOT NULL,
    "sourceProvider" TEXT NOT NULL,
    "rawText" TEXT,
    "capturedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaperCitation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserPreference" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "workspaceId" TEXT,
    "cloudProcessingAllowed" BOOLEAN NOT NULL DEFAULT false,
    "defaultInferenceMode" TEXT NOT NULL DEFAULT 'PRIVATE_LOCAL',
    "theme" TEXT NOT NULL DEFAULT 'system',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UserPreference_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkspacePreference" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "enforceStrictLocal" BOOLEAN NOT NULL DEFAULT true,
    "retentionDays" INTEGER NOT NULL DEFAULT 90,
    "allowedProviders" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WorkspacePreference_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ResearchRun" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "workspaceId" TEXT,
    "objective" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "dataClassification" TEXT NOT NULL DEFAULT 'PUBLIC_SOURCE',
    "cloudProcessingAllowed" BOOLEAN NOT NULL DEFAULT false,
    "tokensConsumed" INTEGER NOT NULL DEFAULT 0,
    "costUSD" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    "checkpointId" TEXT,
    "reportId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ResearchRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DecisionLog" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "rationale" TEXT NOT NULL,
    "inputSummary" TEXT,
    "outputSummary" TEXT,
    "metadata" JSONB,
    "timestamp" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DecisionLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Claim" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "paperId" TEXT NOT NULL,
    "paperVersionId" TEXT,
    "chunkId" TEXT,
    "elementId" TEXT,
    "statement" TEXT NOT NULL,
    "claimType" TEXT NOT NULL,
    "provenanceType" TEXT,
    "verificationStatus" TEXT NOT NULL DEFAULT 'PENDING',
    "confidence" DOUBLE PRECISION NOT NULL DEFAULT 1.0,
    "authoritativeExcerpt" TEXT,
    "verificationNotes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Claim_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ResearchFeedback" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "runId" TEXT,
    "claimId" TEXT,
    "feedbackLevel" TEXT NOT NULL,
    "rating" TEXT,
    "feedbackType" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ResearchFeedback_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ResolutionRegistry_name_key" ON "ResolutionRegistry"("name");

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "UserSession_refreshTokenHash_key" ON "UserSession"("refreshTokenHash");

-- CreateIndex
CREATE INDEX "UserSession_userId_idx" ON "UserSession"("userId");

-- CreateIndex
CREATE INDEX "UserSession_refreshTokenHash_idx" ON "UserSession"("refreshTokenHash");

-- CreateIndex
CREATE INDEX "Report_userId_idx" ON "Report"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "ReportVersion_reportId_versionNumber_key" ON "ReportVersion"("reportId", "versionNumber");

-- CreateIndex
CREATE INDEX "ReportSection_reportVersionId_idx" ON "ReportSection"("reportVersionId");

-- CreateIndex
CREATE INDEX "ReportDatasetSummary_reportVersionId_idx" ON "ReportDatasetSummary"("reportVersionId");

-- CreateIndex
CREATE INDEX "ReportInfluentialPaper_reportVersionId_idx" ON "ReportInfluentialPaper"("reportVersionId");

-- CreateIndex
CREATE UNIQUE INDEX "ResearchTopicCache_topic_key" ON "ResearchTopicCache"("topic");

-- CreateIndex
CREATE UNIQUE INDEX "SourceHealthMetric_sourceId_key" ON "SourceHealthMetric"("sourceId");

-- CreateIndex
CREATE INDEX "JobEvent_jobId_idx" ON "JobEvent"("jobId");

-- CreateIndex
CREATE INDEX "AuditLog_userId_idx" ON "AuditLog"("userId");

-- CreateIndex
CREATE INDEX "AuditLog_action_idx" ON "AuditLog"("action");

-- CreateIndex
CREATE INDEX "CanonicalEntity_type_idx" ON "CanonicalEntity"("type");

-- CreateIndex
CREATE UNIQUE INDEX "CanonicalEntity_type_canonicalName_key" ON "CanonicalEntity"("type", "canonicalName");

-- CreateIndex
CREATE INDEX "EntityAlias_canonicalEntityId_idx" ON "EntityAlias"("canonicalEntityId");

-- CreateIndex
CREATE INDEX "EntityAlias_alias_idx" ON "EntityAlias"("alias");

-- CreateIndex
CREATE INDEX "ExtractedEntityRaw_paperId_idx" ON "ExtractedEntityRaw"("paperId");

-- CreateIndex
CREATE INDEX "DocumentEmbedding_sourceId_idx" ON "DocumentEmbedding"("sourceId");

-- CreateIndex
CREATE INDEX "DocumentEmbedding_sourceType_idx" ON "DocumentEmbedding"("sourceType");

-- CreateIndex
CREATE UNIQUE INDEX "CitationSource_name_key" ON "CitationSource"("name");

-- CreateIndex
CREATE INDEX "PaperCitationStat_paperId_idx" ON "PaperCitationStat"("paperId");

-- CreateIndex
CREATE UNIQUE INDEX "EntityMetadata_canonicalEntityId_key" ON "EntityMetadata"("canonicalEntityId");

-- CreateIndex
CREATE INDEX "EntityResolutionSource_externalId_idx" ON "EntityResolutionSource"("externalId");

-- CreateIndex
CREATE UNIQUE INDEX "EntityResolutionSource_canonicalEntityId_resolutionRegistry_key" ON "EntityResolutionSource"("canonicalEntityId", "resolutionRegistryId");

-- CreateIndex
CREATE UNIQUE INDEX "Venue_name_key" ON "Venue"("name");

-- CreateIndex
CREATE UNIQUE INDEX "Publisher_name_key" ON "Publisher"("name");

-- CreateIndex
CREATE UNIQUE INDEX "PaperContent_paperId_key" ON "PaperContent"("paperId");

-- CreateIndex
CREATE INDEX "PaperChunk_paperId_idx" ON "PaperChunk"("paperId");

-- CreateIndex
CREATE INDEX "PaperChunk_paperContentId_idx" ON "PaperChunk"("paperContentId");

-- CreateIndex
CREATE UNIQUE INDEX "PaperChunk_paperContentId_chunkIndex_key" ON "PaperChunk"("paperContentId", "chunkIndex");

-- CreateIndex
CREATE UNIQUE INDEX "PaperFile_paperId_key" ON "PaperFile"("paperId");

-- CreateIndex
CREATE INDEX "JobPhase_jobId_idx" ON "JobPhase"("jobId");

-- CreateIndex
CREATE UNIQUE INDEX "JobPhase_jobId_phase_key" ON "JobPhase"("jobId", "phase");

-- CreateIndex
CREATE UNIQUE INDEX "PaperGraphSync_paperId_key" ON "PaperGraphSync"("paperId");

-- CreateIndex
CREATE INDEX "ReportMethodSummary_reportVersionId_idx" ON "ReportMethodSummary"("reportVersionId");

-- CreateIndex
CREATE UNIQUE INDEX "ReportShare_token_key" ON "ReportShare"("token");

-- CreateIndex
CREATE UNIQUE INDEX "UserLibrary_userId_paperId_key" ON "UserLibrary"("userId", "paperId");

-- CreateIndex
CREATE INDEX "PaperIdentifier_paperId_idx" ON "PaperIdentifier"("paperId");

-- CreateIndex
CREATE UNIQUE INDEX "PaperIdentifier_type_value_key" ON "PaperIdentifier"("type", "value");

-- CreateIndex
CREATE INDEX "PaperVersion_paperId_idx" ON "PaperVersion"("paperId");

-- CreateIndex
CREATE UNIQUE INDEX "PaperVersion_paperId_versionNumber_key" ON "PaperVersion"("paperId", "versionNumber");

-- CreateIndex
CREATE INDEX "PaperLocation_paperVersionId_idx" ON "PaperLocation"("paperVersionId");

-- CreateIndex
CREATE INDEX "PaperAccessRecord_paperVersionId_idx" ON "PaperAccessRecord"("paperVersionId");

-- CreateIndex
CREATE UNIQUE INDEX "PaperAsset_sha256_key" ON "PaperAsset"("sha256");

-- CreateIndex
CREATE INDEX "PaperAsset_paperVersionId_idx" ON "PaperAsset"("paperVersionId");

-- CreateIndex
CREATE INDEX "DocumentExtractionRun_assetId_idx" ON "DocumentExtractionRun"("assetId");

-- CreateIndex
CREATE INDEX "DocumentExtractionRun_status_idx" ON "DocumentExtractionRun"("status");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentExtractionRun_assetId_parserName_parserVersion_conf_key" ON "DocumentExtractionRun"("assetId", "parserName", "parserVersion", "configHash");

-- CreateIndex
CREATE INDEX "PaperElement_paperVersionId_type_idx" ON "PaperElement"("paperVersionId", "type");

-- CreateIndex
CREATE INDEX "ElementAnalysis_elementId_idx" ON "ElementAnalysis"("elementId");

-- CreateIndex
CREATE INDEX "PaperCitation_citingPaperId_idx" ON "PaperCitation"("citingPaperId");

-- CreateIndex
CREATE INDEX "PaperCitation_citedPaperId_idx" ON "PaperCitation"("citedPaperId");

-- CreateIndex
CREATE UNIQUE INDEX "PaperCitation_citingPaperId_citedPaperId_key" ON "PaperCitation"("citingPaperId", "citedPaperId");

-- CreateIndex
CREATE UNIQUE INDEX "UserPreference_userId_key" ON "UserPreference"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "WorkspacePreference_workspaceId_key" ON "WorkspacePreference"("workspaceId");

-- CreateIndex
CREATE INDEX "ResearchRun_userId_idx" ON "ResearchRun"("userId");

-- CreateIndex
CREATE INDEX "ResearchRun_workspaceId_idx" ON "ResearchRun"("workspaceId");

-- CreateIndex
CREATE INDEX "DecisionLog_runId_idx" ON "DecisionLog"("runId");

-- CreateIndex
CREATE INDEX "DecisionLog_userId_idx" ON "DecisionLog"("userId");

-- CreateIndex
CREATE INDEX "Claim_runId_idx" ON "Claim"("runId");

-- CreateIndex
CREATE INDEX "Claim_paperId_idx" ON "Claim"("paperId");

-- CreateIndex
CREATE INDEX "ResearchFeedback_userId_idx" ON "ResearchFeedback"("userId");

-- CreateIndex
CREATE INDEX "ResearchFeedback_runId_idx" ON "ResearchFeedback"("runId");

-- CreateIndex
CREATE INDEX "ResearchFeedback_claimId_idx" ON "ResearchFeedback"("claimId");

-- AddForeignKey
ALTER TABLE "Paper" ADD CONSTRAINT "Paper_venueId_fkey" FOREIGN KEY ("venueId") REFERENCES "Venue"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Paper" ADD CONSTRAINT "Paper_publisherId_fkey" FOREIGN KEY ("publisherId") REFERENCES "Publisher"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserSession" ADD CONSTRAINT "UserSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Report" ADD CONSTRAINT "Report_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReportVersion" ADD CONSTRAINT "ReportVersion_reportId_fkey" FOREIGN KEY ("reportId") REFERENCES "Report"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReportSection" ADD CONSTRAINT "ReportSection_reportVersionId_fkey" FOREIGN KEY ("reportVersionId") REFERENCES "ReportVersion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReportDatasetSummary" ADD CONSTRAINT "ReportDatasetSummary_reportVersionId_fkey" FOREIGN KEY ("reportVersionId") REFERENCES "ReportVersion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReportDatasetSummary" ADD CONSTRAINT "ReportDatasetSummary_datasetId_fkey" FOREIGN KEY ("datasetId") REFERENCES "CanonicalEntity"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReportInfluentialPaper" ADD CONSTRAINT "ReportInfluentialPaper_reportVersionId_fkey" FOREIGN KEY ("reportVersionId") REFERENCES "ReportVersion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReportInfluentialPaper" ADD CONSTRAINT "ReportInfluentialPaper_paperId_fkey" FOREIGN KEY ("paperId") REFERENCES "Paper"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SourceHealthMetric" ADD CONSTRAINT "SourceHealthMetric_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "Source"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EntityAlias" ADD CONSTRAINT "EntityAlias_canonicalEntityId_fkey" FOREIGN KEY ("canonicalEntityId") REFERENCES "CanonicalEntity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExtractedEntityRaw" ADD CONSTRAINT "ExtractedEntityRaw_paperId_fkey" FOREIGN KEY ("paperId") REFERENCES "Paper"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaperCitationStat" ADD CONSTRAINT "PaperCitationStat_paperId_fkey" FOREIGN KEY ("paperId") REFERENCES "Paper"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaperCitationStat" ADD CONSTRAINT "PaperCitationStat_citationSourceId_fkey" FOREIGN KEY ("citationSourceId") REFERENCES "CitationSource"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EntityMetadata" ADD CONSTRAINT "EntityMetadata_canonicalEntityId_fkey" FOREIGN KEY ("canonicalEntityId") REFERENCES "CanonicalEntity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EntityResolutionSource" ADD CONSTRAINT "EntityResolutionSource_canonicalEntityId_fkey" FOREIGN KEY ("canonicalEntityId") REFERENCES "CanonicalEntity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EntityResolutionSource" ADD CONSTRAINT "EntityResolutionSource_resolutionRegistryId_fkey" FOREIGN KEY ("resolutionRegistryId") REFERENCES "ResolutionRegistry"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaperContent" ADD CONSTRAINT "PaperContent_paperId_fkey" FOREIGN KEY ("paperId") REFERENCES "Paper"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaperChunk" ADD CONSTRAINT "PaperChunk_paperId_fkey" FOREIGN KEY ("paperId") REFERENCES "Paper"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaperChunk" ADD CONSTRAINT "PaperChunk_paperContentId_fkey" FOREIGN KEY ("paperContentId") REFERENCES "PaperContent"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaperFile" ADD CONSTRAINT "PaperFile_paperId_fkey" FOREIGN KEY ("paperId") REFERENCES "Paper"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JobPhase" ADD CONSTRAINT "JobPhase_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "ScrapeJob"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaperGraphSync" ADD CONSTRAINT "PaperGraphSync_paperId_fkey" FOREIGN KEY ("paperId") REFERENCES "Paper"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReportMethodSummary" ADD CONSTRAINT "ReportMethodSummary_reportVersionId_fkey" FOREIGN KEY ("reportVersionId") REFERENCES "ReportVersion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReportMethodSummary" ADD CONSTRAINT "ReportMethodSummary_methodId_fkey" FOREIGN KEY ("methodId") REFERENCES "CanonicalEntity"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReportShare" ADD CONSTRAINT "ReportShare_reportId_fkey" FOREIGN KEY ("reportId") REFERENCES "Report"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserLibrary" ADD CONSTRAINT "UserLibrary_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserLibrary" ADD CONSTRAINT "UserLibrary_paperId_fkey" FOREIGN KEY ("paperId") REFERENCES "Paper"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaperIdentifier" ADD CONSTRAINT "PaperIdentifier_paperId_fkey" FOREIGN KEY ("paperId") REFERENCES "Paper"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaperVersion" ADD CONSTRAINT "PaperVersion_paperId_fkey" FOREIGN KEY ("paperId") REFERENCES "Paper"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaperLocation" ADD CONSTRAINT "PaperLocation_paperVersionId_fkey" FOREIGN KEY ("paperVersionId") REFERENCES "PaperVersion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaperAccessRecord" ADD CONSTRAINT "PaperAccessRecord_paperVersionId_fkey" FOREIGN KEY ("paperVersionId") REFERENCES "PaperVersion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaperAsset" ADD CONSTRAINT "PaperAsset_paperVersionId_fkey" FOREIGN KEY ("paperVersionId") REFERENCES "PaperVersion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentExtractionRun" ADD CONSTRAINT "DocumentExtractionRun_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "PaperAsset"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaperElement" ADD CONSTRAINT "PaperElement_paperVersionId_fkey" FOREIGN KEY ("paperVersionId") REFERENCES "PaperVersion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ElementAnalysis" ADD CONSTRAINT "ElementAnalysis_elementId_fkey" FOREIGN KEY ("elementId") REFERENCES "PaperElement"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaperCitation" ADD CONSTRAINT "PaperCitation_citingPaperId_fkey" FOREIGN KEY ("citingPaperId") REFERENCES "Paper"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaperCitation" ADD CONSTRAINT "PaperCitation_citedPaperId_fkey" FOREIGN KEY ("citedPaperId") REFERENCES "Paper"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DecisionLog" ADD CONSTRAINT "DecisionLog_runId_fkey" FOREIGN KEY ("runId") REFERENCES "ResearchRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Claim" ADD CONSTRAINT "Claim_runId_fkey" FOREIGN KEY ("runId") REFERENCES "ResearchRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResearchFeedback" ADD CONSTRAINT "ResearchFeedback_runId_fkey" FOREIGN KEY ("runId") REFERENCES "ResearchRun"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResearchFeedback" ADD CONSTRAINT "ResearchFeedback_claimId_fkey" FOREIGN KEY ("claimId") REFERENCES "Claim"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Invalidate any embeddings not belonging to the active canonical profile
UPDATE "Paper"
SET
  "embedding" = NULL,
  "embeddingModel" = NULL,
  "embeddingProfileId" = NULL,
  "embeddingStatus" = 'PENDING'
WHERE "embedding" IS NOT NULL
  AND "embeddingProfileId" IS DISTINCT FROM 'qwen3-embedding-0.6b-1024-v1';

-- Recreate HNSW cosine index for 1024-d vectors
CREATE INDEX IF NOT EXISTS "paper_embedding_idx"
ON "Paper"
USING hnsw ("embedding" vector_cosine_ops);
