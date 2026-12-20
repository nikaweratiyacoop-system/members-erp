-- AlterTable
ALTER TABLE "Officer" ADD COLUMN "institutionName" TEXT;
ALTER TABLE "Officer" ADD COLUMN "recommenderCategory" TEXT;

-- AlterTable
ALTER TABLE "Recommendation" ADD COLUMN "documentPath" TEXT;
ALTER TABLE "Recommendation" ADD COLUMN "institutionName" TEXT;
ALTER TABLE "Recommendation" ADD COLUMN "officerDesignation" TEXT;
ALTER TABLE "Recommendation" ADD COLUMN "officerName" TEXT;
ALTER TABLE "Recommendation" ADD COLUMN "recommendationDate" TEXT;
ALTER TABLE "Recommendation" ADD COLUMN "recommenderType" TEXT;

-- AlterTable
ALTER TABLE "SmsGateway" ADD COLUMN "customHeadersJson" TEXT;
ALTER TABLE "SmsGateway" ADD COLUMN "encryptedPassword" TEXT;
ALTER TABLE "SmsGateway" ADD COLUMN "username" TEXT;

-- CreateTable
CREATE TABLE "MemberModificationLog" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "memberId" TEXT NOT NULL,
    "changedByUserId" TEXT,
    "changedByName" TEXT NOT NULL,
    "fieldName" TEXT NOT NULL,
    "previousValue" TEXT,
    "newValue" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MemberModificationLog_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "Member" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "BackupRecord" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "backupType" TEXT NOT NULL DEFAULT 'MANUAL',
    "fileName" TEXT NOT NULL,
    "filePath" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "checksumSha256" TEXT NOT NULL,
    "includesDocuments" BOOLEAN NOT NULL DEFAULT true,
    "verified" BOOLEAN NOT NULL DEFAULT true,
    "createdByName" TEXT NOT NULL,
    "notes" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "ImportJob" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "fileName" TEXT NOT NULL,
    "fileType" TEXT NOT NULL,
    "totalRows" INTEGER NOT NULL,
    "importedCount" INTEGER NOT NULL,
    "duplicateCount" INTEGER NOT NULL,
    "errorCount" INTEGER NOT NULL,
    "summaryJson" TEXT NOT NULL,
    "createdByName" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "SystemSetting" (
    "key" TEXT NOT NULL PRIMARY KEY,
    "value" TEXT NOT NULL,
    "updatedAt" DATETIME NOT NULL
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Member" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "membershipNo" TEXT NOT NULL,
    "fullNameEn" TEXT NOT NULL,
    "nameWithInitialsEn" TEXT,
    "nameWithInitialsSi" TEXT,
    "fullNameSi" TEXT,
    "fullNameTa" TEXT,
    "nic" TEXT NOT NULL,
    "dob" TEXT NOT NULL,
    "gender" TEXT NOT NULL,
    "civilStatus" TEXT NOT NULL DEFAULT 'Married',
    "address" TEXT NOT NULL,
    "province" TEXT NOT NULL DEFAULT 'North Western',
    "district" TEXT NOT NULL DEFAULT 'Kurunegala',
    "divisionalSecretariat" TEXT NOT NULL DEFAULT 'Nikaweratiya',
    "gnDivision" TEXT NOT NULL,
    "serviceCenter" TEXT NOT NULL DEFAULT 'Nikaweriya Head Office',
    "village" TEXT,
    "mobile" TEXT NOT NULL,
    "whatsapp" TEXT,
    "email" TEXT,
    "emergencyContact" TEXT,
    "category" TEXT NOT NULL DEFAULT 'Ordinary Member — Class A',
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "registrationDate" TEXT NOT NULL,
    "approvedAt" DATETIME,
    "photoPath" TEXT,
    "signatureDataUrl" TEXT,
    "thumbprintPath" TEXT,
    "assignedOfficerId" TEXT,
    "shareCount" INTEGER NOT NULL DEFAULT 1,
    "totalSharesAmount" REAL NOT NULL DEFAULT 0,
    "remarks" TEXT,
    "bankName" TEXT,
    "bankBranch" TEXT,
    "bankAccountHolder" TEXT,
    "bankAccountEncrypted" TEXT,
    "bankAccountMasked" TEXT,
    "bankDocumentPath" TEXT,
    "lossDate" TEXT,
    "lossReason" TEXT,
    "lossRemarks" TEXT,
    "isUpdatedProfile" BOOLEAN NOT NULL DEFAULT false,
    "lastProfileUpdatedAt" DATETIME,
    "createdByUserId" TEXT,
    "updatedByUserId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Member_assignedOfficerId_fkey" FOREIGN KEY ("assignedOfficerId") REFERENCES "Officer" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Member" ("address", "approvedAt", "assignedOfficerId", "category", "createdAt", "district", "dob", "email", "emergencyContact", "fullNameEn", "fullNameSi", "fullNameTa", "gender", "gnDivision", "id", "membershipNo", "mobile", "nic", "photoPath", "registrationDate", "signatureDataUrl", "status", "totalSharesAmount", "updatedAt", "village", "whatsapp") SELECT "address", "approvedAt", "assignedOfficerId", "category", "createdAt", "district", "dob", "email", "emergencyContact", "fullNameEn", "fullNameSi", "fullNameTa", "gender", "gnDivision", "id", "membershipNo", "mobile", "nic", "photoPath", "registrationDate", "signatureDataUrl", "status", "totalSharesAmount", "updatedAt", "village", "whatsapp" FROM "Member";
DROP TABLE "Member";
ALTER TABLE "new_Member" RENAME TO "Member";
CREATE UNIQUE INDEX "Member_membershipNo_key" ON "Member"("membershipNo");
CREATE UNIQUE INDEX "Member_nic_key" ON "Member"("nic");
CREATE INDEX "Member_gnDivision_idx" ON "Member"("gnDivision");
CREATE INDEX "Member_serviceCenter_idx" ON "Member"("serviceCenter");
CREATE INDEX "Member_status_idx" ON "Member"("status");
CREATE INDEX "Member_registrationDate_idx" ON "Member"("registrationDate");
CREATE INDEX "Member_isUpdatedProfile_idx" ON "Member"("isUpdatedProfile");
CREATE INDEX "Member_fullNameEn_idx" ON "Member"("fullNameEn");
CREATE INDEX "Member_nameWithInitialsEn_idx" ON "Member"("nameWithInitialsEn");
CREATE INDEX "Member_mobile_idx" ON "Member"("mobile");
CREATE INDEX "Member_whatsapp_idx" ON "Member"("whatsapp");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "MemberModificationLog_memberId_createdAt_idx" ON "MemberModificationLog"("memberId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "BackupRecord_fileName_key" ON "BackupRecord"("fileName");

-- CreateIndex
CREATE INDEX "MembershipDocument_docType_idx" ON "MembershipDocument"("docType");

-- CreateIndex
CREATE INDEX "Officer_recommenderCategory_idx" ON "Officer"("recommenderCategory");

-- CreateIndex
CREATE INDEX "Recommendation_recommenderType_idx" ON "Recommendation"("recommenderType");
