-- Enable pgvector extension
CREATE EXTENSION IF NOT EXISTS vector;

-- CreateTable
CREATE TABLE "DocChunk" (
    "id" SERIAL NOT NULL,
    "content" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "embedding" vector(1536),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DocChunk_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ApprovedExample" (
    "id" SERIAL NOT NULL,
    "contributedBy" TEXT NOT NULL,
    "modelId" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "tags" TEXT[],
    "embedding" vector(1536),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ApprovedExample_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ApprovedExample_modelId_key" ON "ApprovedExample"("modelId");

-- CreateIndex
CREATE INDEX "DocChunk_embedding_idx" ON "DocChunk" USING hnsw (embedding vector_cosine_ops);

-- CreateIndex
CREATE INDEX "ApprovedExample_embedding_idx" ON "ApprovedExample" USING hnsw (embedding vector_cosine_ops);

-- AddForeignKey
ALTER TABLE "ApprovedExample" ADD CONSTRAINT "ApprovedExample_contributedBy_fkey" FOREIGN KEY ("contributedBy") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApprovedExample" ADD CONSTRAINT "ApprovedExample_modelId_fkey" FOREIGN KEY ("modelId") REFERENCES "Model"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
