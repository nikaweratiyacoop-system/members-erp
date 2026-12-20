-- AlterTable
ALTER TABLE "Member" ADD COLUMN "deleteReason" TEXT;
ALTER TABLE "Member" ADD COLUMN "deletedAt" DATETIME;
ALTER TABLE "Member" ADD COLUMN "deletedByName" TEXT;
ALTER TABLE "Member" ADD COLUMN "deletedByUserId" TEXT;

-- AlterTable
ALTER TABLE "Officer" ADD COLUMN "deletedAt" DATETIME;
ALTER TABLE "Officer" ADD COLUMN "deletedByName" TEXT;
ALTER TABLE "Officer" ADD COLUMN "deletedByUserId" TEXT;

-- CreateTable
CREATE TABLE "MemberCategory" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "deletedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "GnDivision" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "dsDivision" TEXT NOT NULL DEFAULT 'Nikaweratiya',
    "district" TEXT NOT NULL DEFAULT 'Kurunegala',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "deletedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "ServiceCenter" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "address" TEXT,
    "phone" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "deletedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateIndex
CREATE UNIQUE INDEX "MemberCategory_code_key" ON "MemberCategory"("code");

-- CreateIndex
CREATE UNIQUE INDEX "MemberCategory_name_key" ON "MemberCategory"("name");

-- CreateIndex
CREATE UNIQUE INDEX "GnDivision_code_key" ON "GnDivision"("code");

-- CreateIndex
CREATE UNIQUE INDEX "GnDivision_name_key" ON "GnDivision"("name");

-- CreateIndex
CREATE UNIQUE INDEX "ServiceCenter_code_key" ON "ServiceCenter"("code");

-- CreateIndex
CREATE UNIQUE INDEX "ServiceCenter_name_key" ON "ServiceCenter"("name");

-- CreateIndex
CREATE INDEX "Member_deletedAt_idx" ON "Member"("deletedAt");
