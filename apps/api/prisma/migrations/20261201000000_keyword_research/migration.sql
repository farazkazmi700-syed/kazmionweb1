CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- AlterTable
ALTER TABLE "keywords" ADD COLUMN     "detail" JSONB,
ADD COLUMN     "suggestible" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "keyword_search_cache" (
    "key" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "freshUntil" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "keyword_search_cache_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "keyword_access" (
    "userId" UUID NOT NULL,
    "keywordId" UUID NOT NULL,
    "tracked" BOOLEAN NOT NULL DEFAULT false,
    "unlockedFree" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "keyword_access_pkey" PRIMARY KEY ("userId","keywordId")
);

-- CreateTable
CREATE TABLE "keyword_folders" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "name" VARCHAR(80) NOT NULL,

    CONSTRAINT "keyword_folders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "keyword_lists" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "folderId" UUID,
    "name" VARCHAR(80) NOT NULL,

    CONSTRAINT "keyword_lists_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "keyword_list_items" (
    "userId" UUID NOT NULL,
    "listId" UUID NOT NULL,
    "keywordId" UUID NOT NULL,
    "addedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "keyword_list_items_pkey" PRIMARY KEY ("userId","listId","keywordId")
);

-- CreateTable
CREATE TABLE "saved_keyword_searches" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "parameters" JSONB NOT NULL,

    CONSTRAINT "saved_keyword_searches_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "keyword_search_cache_freshUntil_idx" ON "keyword_search_cache"("freshUntil");

-- CreateIndex
CREATE INDEX "keyword_access_tracked_keywordId_idx" ON "keyword_access"("tracked", "keywordId");

-- CreateIndex
CREATE UNIQUE INDEX "keyword_folders_userId_id_key" ON "keyword_folders"("userId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "keyword_folders_userId_name_key" ON "keyword_folders"("userId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "keyword_lists_userId_id_key" ON "keyword_lists"("userId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "keyword_lists_userId_name_key" ON "keyword_lists"("userId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "saved_keyword_searches_userId_name_key" ON "saved_keyword_searches"("userId", "name");

-- AddForeignKey
ALTER TABLE "keyword_access" ADD CONSTRAINT "keyword_access_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "keyword_access" ADD CONSTRAINT "keyword_access_keywordId_fkey" FOREIGN KEY ("keywordId") REFERENCES "keywords"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "keyword_folders" ADD CONSTRAINT "keyword_folders_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "keyword_lists" ADD CONSTRAINT "keyword_lists_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "keyword_lists" ADD CONSTRAINT "keyword_lists_userId_folderId_fkey" FOREIGN KEY ("userId", "folderId") REFERENCES "keyword_folders"("userId", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "keyword_list_items" ADD CONSTRAINT "keyword_list_items_userId_listId_fkey" FOREIGN KEY ("userId", "listId") REFERENCES "keyword_lists"("userId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "keyword_list_items" ADD CONSTRAINT "keyword_list_items_keywordId_fkey" FOREIGN KEY ("keywordId") REFERENCES "keywords"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "saved_keyword_searches" ADD CONSTRAINT "saved_keyword_searches_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE INDEX "keywords_suggestible_trgm_idx" ON "keywords" USING GIN ("normalized" gin_trgm_ops) WHERE "suggestible";
