-- DropForeignKey
ALTER TABLE "EntityAlias" DROP CONSTRAINT "EntityAlias_canonicalEntityId_fkey";

-- DropForeignKey
ALTER TABLE "EntityMetadata" DROP CONSTRAINT "EntityMetadata_canonicalEntityId_fkey";

-- DropForeignKey
ALTER TABLE "EntityResolutionSource" DROP CONSTRAINT "EntityResolutionSource_canonicalEntityId_fkey";

-- DropForeignKey
ALTER TABLE "EntityResolutionSource" DROP CONSTRAINT "EntityResolutionSource_resolutionRegistryId_fkey";

-- DropForeignKey
ALTER TABLE "ExtractedEntityRaw" DROP CONSTRAINT "ExtractedEntityRaw_paperId_fkey";

-- DropForeignKey
ALTER TABLE "PaperFile" DROP CONSTRAINT "PaperFile_paperId_fkey";

-- DropForeignKey
ALTER TABLE "PaperGraphSync" DROP CONSTRAINT "PaperGraphSync_paperId_fkey";

-- DropForeignKey
ALTER TABLE "ReportDatasetSummary" DROP CONSTRAINT "ReportDatasetSummary_datasetId_fkey";

-- DropForeignKey
ALTER TABLE "ReportDatasetSummary" DROP CONSTRAINT "ReportDatasetSummary_reportVersionId_fkey";

-- DropForeignKey
ALTER TABLE "ReportInfluentialPaper" DROP CONSTRAINT "ReportInfluentialPaper_paperId_fkey";

-- DropForeignKey
ALTER TABLE "ReportInfluentialPaper" DROP CONSTRAINT "ReportInfluentialPaper_reportVersionId_fkey";

-- DropForeignKey
ALTER TABLE "ReportMethodSummary" DROP CONSTRAINT "ReportMethodSummary_methodId_fkey";

-- DropForeignKey
ALTER TABLE "ReportMethodSummary" DROP CONSTRAINT "ReportMethodSummary_reportVersionId_fkey";

-- DropForeignKey
ALTER TABLE "ReportSection" DROP CONSTRAINT "ReportSection_reportVersionId_fkey";

-- DropIndex
DROP INDEX "paper_embedding_idx";

-- DropTable
DROP TABLE "CanonicalEntity";

-- DropTable
DROP TABLE "EntityAlias";

-- DropTable
DROP TABLE "EntityMetadata";

-- DropTable
DROP TABLE "EntityResolutionSource";

-- DropTable
DROP TABLE "ExtractedEntityRaw";

-- DropTable
DROP TABLE "ExtractionRun";

-- DropTable
DROP TABLE "PaperFile";

-- DropTable
DROP TABLE "PaperGraphSync";

-- DropTable
DROP TABLE "ReportDatasetSummary";

-- DropTable
DROP TABLE "ReportInfluentialPaper";

-- DropTable
DROP TABLE "ReportMethodSummary";

-- DropTable
DROP TABLE "ReportSection";

-- DropTable
DROP TABLE "ResearchTopicCache";

-- DropTable
DROP TABLE "ResolutionRegistry";

-- DropEnum
DROP TYPE "EntityType";

-- DropEnum
DROP TYPE "ReportSectionType";
