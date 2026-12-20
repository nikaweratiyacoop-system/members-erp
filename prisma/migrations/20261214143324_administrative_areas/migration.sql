-- CreateTable
CREATE TABLE "ElectoralDivision" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "nameSi" TEXT,
    "nameTa" TEXT,
    "description" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "deletedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "PollingStation" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "nameSi" TEXT,
    "nameTa" TEXT,
    "address" TEXT,
    "electoralDivisionId" TEXT,
    "gnDivisionId" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "deletedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "PollingStation_electoralDivisionId_fkey" FOREIGN KEY ("electoralDivisionId") REFERENCES "ElectoralDivision" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "PollingStation_gnDivisionId_fkey" FOREIGN KEY ("gnDivisionId") REFERENCES "GnDivision" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "AdministrativeAssignmentHistory" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "memberId" TEXT NOT NULL,
    "areaType" TEXT NOT NULL,
    "previousAreaId" TEXT,
    "previousAreaName" TEXT,
    "newAreaId" TEXT,
    "newAreaName" TEXT,
    "assignedByUserId" TEXT,
    "assignedByName" TEXT NOT NULL,
    "remarks" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AdministrativeAssignmentHistory_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "Member" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_GnDivision" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "nameSi" TEXT,
    "nameTa" TEXT,
    "dsDivision" TEXT NOT NULL DEFAULT 'Nikaweratiya',
    "district" TEXT NOT NULL DEFAULT 'Kurunegala',
    "electoralDivisionId" TEXT,
    "gnOfficerId" TEXT,
    "contactPhone" TEXT,
    "contactEmail" TEXT,
    "officeAddress" TEXT,
    "notes" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "deletedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "GnDivision_electoralDivisionId_fkey" FOREIGN KEY ("electoralDivisionId") REFERENCES "ElectoralDivision" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "GnDivision_gnOfficerId_fkey" FOREIGN KEY ("gnOfficerId") REFERENCES "Officer" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_GnDivision" ("code", "createdAt", "deletedAt", "district", "dsDivision", "id", "isActive", "name", "updatedAt") SELECT "code", "createdAt", "deletedAt", "district", "dsDivision", "id", "isActive", "name", "updatedAt" FROM "GnDivision";
DROP TABLE "GnDivision";
ALTER TABLE "new_GnDivision" RENAME TO "GnDivision";
CREATE UNIQUE INDEX "GnDivision_code_key" ON "GnDivision"("code");
CREATE UNIQUE INDEX "GnDivision_name_key" ON "GnDivision"("name");
CREATE INDEX "GnDivision_electoralDivisionId_idx" ON "GnDivision"("electoralDivisionId");
CREATE INDEX "GnDivision_gnOfficerId_idx" ON "GnDivision"("gnOfficerId");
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
    "electoralDivisionId" TEXT,
    "gnDivisionId" TEXT,
    "pollingStationId" TEXT,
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
    "deletedAt" DATETIME,
    "deletedByUserId" TEXT,
    "deletedByName" TEXT,
    "deleteReason" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Member_electoralDivisionId_fkey" FOREIGN KEY ("electoralDivisionId") REFERENCES "ElectoralDivision" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Member_gnDivisionId_fkey" FOREIGN KEY ("gnDivisionId") REFERENCES "GnDivision" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Member_pollingStationId_fkey" FOREIGN KEY ("pollingStationId") REFERENCES "PollingStation" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Member_assignedOfficerId_fkey" FOREIGN KEY ("assignedOfficerId") REFERENCES "Officer" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Member" ("address", "approvedAt", "assignedOfficerId", "bankAccountEncrypted", "bankAccountHolder", "bankAccountMasked", "bankBranch", "bankDocumentPath", "bankName", "category", "civilStatus", "createdAt", "createdByUserId", "deleteReason", "deletedAt", "deletedByName", "deletedByUserId", "district", "divisionalSecretariat", "dob", "email", "emergencyContact", "fullNameEn", "fullNameSi", "fullNameTa", "gender", "gnDivision", "id", "isUpdatedProfile", "lastProfileUpdatedAt", "lossDate", "lossReason", "lossRemarks", "membershipNo", "mobile", "nameWithInitialsEn", "nameWithInitialsSi", "nic", "photoPath", "province", "registrationDate", "remarks", "serviceCenter", "shareCount", "signatureDataUrl", "status", "thumbprintPath", "totalSharesAmount", "updatedAt", "updatedByUserId", "village", "whatsapp") SELECT "address", "approvedAt", "assignedOfficerId", "bankAccountEncrypted", "bankAccountHolder", "bankAccountMasked", "bankBranch", "bankDocumentPath", "bankName", "category", "civilStatus", "createdAt", "createdByUserId", "deleteReason", "deletedAt", "deletedByName", "deletedByUserId", "district", "divisionalSecretariat", "dob", "email", "emergencyContact", "fullNameEn", "fullNameSi", "fullNameTa", "gender", "gnDivision", "id", "isUpdatedProfile", "lastProfileUpdatedAt", "lossDate", "lossReason", "lossRemarks", "membershipNo", "mobile", "nameWithInitialsEn", "nameWithInitialsSi", "nic", "photoPath", "province", "registrationDate", "remarks", "serviceCenter", "shareCount", "signatureDataUrl", "status", "thumbprintPath", "totalSharesAmount", "updatedAt", "updatedByUserId", "village", "whatsapp" FROM "Member";
DROP TABLE "Member";
ALTER TABLE "new_Member" RENAME TO "Member";
CREATE UNIQUE INDEX "Member_membershipNo_key" ON "Member"("membershipNo");
CREATE UNIQUE INDEX "Member_nic_key" ON "Member"("nic");
CREATE INDEX "Member_gnDivision_idx" ON "Member"("gnDivision");
CREATE INDEX "Member_electoralDivisionId_idx" ON "Member"("electoralDivisionId");
CREATE INDEX "Member_gnDivisionId_idx" ON "Member"("gnDivisionId");
CREATE INDEX "Member_pollingStationId_idx" ON "Member"("pollingStationId");
CREATE INDEX "Member_serviceCenter_idx" ON "Member"("serviceCenter");
CREATE INDEX "Member_status_idx" ON "Member"("status");
CREATE INDEX "Member_registrationDate_idx" ON "Member"("registrationDate");
CREATE INDEX "Member_isUpdatedProfile_idx" ON "Member"("isUpdatedProfile");
CREATE INDEX "Member_fullNameEn_idx" ON "Member"("fullNameEn");
CREATE INDEX "Member_nameWithInitialsEn_idx" ON "Member"("nameWithInitialsEn");
CREATE INDEX "Member_mobile_idx" ON "Member"("mobile");
CREATE INDEX "Member_whatsapp_idx" ON "Member"("whatsapp");
CREATE INDEX "Member_deletedAt_idx" ON "Member"("deletedAt");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE UNIQUE INDEX "ElectoralDivision_code_key" ON "ElectoralDivision"("code");

-- CreateIndex
CREATE UNIQUE INDEX "ElectoralDivision_name_key" ON "ElectoralDivision"("name");

-- CreateIndex
CREATE UNIQUE INDEX "PollingStation_code_key" ON "PollingStation"("code");

-- CreateIndex
CREATE UNIQUE INDEX "PollingStation_name_key" ON "PollingStation"("name");

-- CreateIndex
CREATE INDEX "PollingStation_electoralDivisionId_idx" ON "PollingStation"("electoralDivisionId");

-- CreateIndex
CREATE INDEX "PollingStation_gnDivisionId_idx" ON "PollingStation"("gnDivisionId");

-- CreateIndex
CREATE INDEX "AdministrativeAssignmentHistory_memberId_areaType_idx" ON "AdministrativeAssignmentHistory"("memberId", "areaType");
