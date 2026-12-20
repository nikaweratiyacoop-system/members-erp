import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const adminUser = await prisma.user.findUnique({
    where: { username: 'OFF-NKW-001' },
    select: { id: true, officerId: true },
  });

  await prisma.$transaction(async (tx) => {
    // 1. Member-related demo records
    await tx.memberModificationLog.deleteMany();
    await tx.memberStatusHistory.deleteMany();
    await tx.membershipQrIdentifier.deleteMany();
    await tx.shareContribution.deleteMany();
    await tx.membershipDocument.deleteMany();
    await tx.memberSuccessor.deleteMany();
    await tx.recommendation.deleteMany();
    await tx.approvalWorkflow.deleteMany();
    await tx.membershipApplication.deleteMany();
    await tx.administrativeAssignmentHistory.deleteMany();
    await tx.member.deleteMany();

    // 2. Demo AI OCR, SMS, Notifications, Import Jobs, Backups, Polling Stations
    await tx.aiExtraction.deleteMany();
    await tx.smsRecipient.deleteMany();
    await tx.smsMessage.deleteMany();
    await tx.smsTemplate.deleteMany();
    await tx.notification.deleteMany();
    await tx.importJob.deleteMany();
    await tx.backupRecord.deleteMany();
    await tx.pollingStation.deleteMany();

    // 3. Demo Officers & Users (preserve OFF-NKW-001 Super Admin so login stays active)
    if (adminUser) {
      await tx.session.deleteMany({ where: { userId: { not: adminUser.id } } });
      await tx.auditLog.deleteMany();
      await tx.user.deleteMany({ where: { id: { not: adminUser.id } } });
      if (adminUser.officerId) {
        await tx.officer.deleteMany({ where: { id: { not: adminUser.officerId } } });
      }
    }

    // Note: GnDivision (101), ElectoralDivision (21), Roles, Permissions, Departments,
    // MemberCategories, ServiceCenters, and SystemSettings are intentionally preserved.
  });

  const summary = await Promise.all([
    prisma.member.count(),
    prisma.officer.count(),
    prisma.user.count(),
    prisma.gnDivision.count(),
    prisma.electoralDivision.count(),
    prisma.pollingStation.count(),
    prisma.smsMessage.count(),
    prisma.aiExtraction.count(),
    prisma.notification.count(),
  ]);

  console.log('CLEANUP_COMPLETE:', {
    members: summary[0],
    officers: summary[1],
    users: summary[2],
    gnDivisions: summary[3],
    electoralDivisions: summary[4],
    pollingStations: summary[5],
    smsMessages: summary[6],
    aiExtractions: summary[7],
    notifications: summary[8],
  });
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
