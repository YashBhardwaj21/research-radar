-- AlterTable
ALTER TABLE "DocumentEmbedding" ADD COLUMN     "contentHash" TEXT,
ADD COLUMN     "paperChunkId" TEXT;

-- CreateIndex
CREATE INDEX "DocumentEmbedding_paperChunkId_idx" ON "DocumentEmbedding"("paperChunkId");

-- AddForeignKey
ALTER TABLE "DocumentEmbedding" ADD CONSTRAINT "DocumentEmbedding_paperChunkId_fkey" FOREIGN KEY ("paperChunkId") REFERENCES "PaperChunk"("id") ON DELETE CASCADE ON UPDATE CASCADE;
