-- CreateEnum
CREATE TYPE "MarketEntity" AS ENUM ('PRODUCT', 'SHOP');

-- CreateTable
CREATE TABLE "market_research_grants" (
    "userId" UUID NOT NULL,
    "kind" "MarketEntity" NOT NULL,
    "itemId" VARCHAR(40) NOT NULL,
    "unlockedFree" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "market_research_grants_pkey" PRIMARY KEY ("userId","kind","itemId")
);

-- CreateTable
CREATE TABLE "product_lists" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "name" VARCHAR(80) NOT NULL,

    CONSTRAINT "product_lists_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_list_items" (
    "userId" UUID NOT NULL,
    "listId" UUID NOT NULL,
    "productId" VARCHAR(40) NOT NULL,
    "title" VARCHAR(600) NOT NULL,
    "addedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "product_list_items_pkey" PRIMARY KEY ("userId","listId","productId")
);

-- CreateTable
CREATE TABLE "market_watch" (
    "userId" UUID NOT NULL,
    "shopId" VARCHAR(40) NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "market_watch_pkey" PRIMARY KEY ("userId","shopId")
);

-- CreateIndex
CREATE UNIQUE INDEX "product_lists_userId_id_key" ON "product_lists"("userId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "product_lists_userId_name_key" ON "product_lists"("userId", "name");

-- AddForeignKey
ALTER TABLE "market_research_grants" ADD CONSTRAINT "market_research_grants_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_lists" ADD CONSTRAINT "product_lists_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_list_items" ADD CONSTRAINT "product_list_items_userId_listId_fkey" FOREIGN KEY ("userId", "listId") REFERENCES "product_lists"("userId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "market_watch" ADD CONSTRAINT "market_watch_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
