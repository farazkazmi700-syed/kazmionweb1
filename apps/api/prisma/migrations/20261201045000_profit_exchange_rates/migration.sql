-- CreateTable
CREATE TABLE "fx_rates" (
    "day" DATE NOT NULL,
    "quote" CHAR(3) NOT NULL,
    "units" BIGINT NOT NULL,
    "source" VARCHAR(30) NOT NULL,
    "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fx_rates_pkey" PRIMARY KEY ("day","quote")
);
