/**
 * Batched SQLite -> Supabase JSONL Exporter
 * Safe for 100,000+ member records (cursor-paginated, never loads full table into RAM).
 * Output is written to ./backups/supabase-export/ (gitignored, NEVER committed to GitHub).
 */
import fs from 'node:fs';
import path from 'node:path';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const OUT_DIR = path.resolve(process.cwd(), 'backups', 'supabase-export');
fs.mkdirSync(OUT_DIR, { recursive: true });

const BATCH_SIZE = 2000;

async function exportTable(name, fetcher) {
  const filePath = path.join(OUT_DIR, `${name}.jsonl`);
  const stream = fs.createWriteStream(filePath, { encoding: 'utf8' });
  let total = 0;
  let cursor = undefined;

  while (true) {
    const rows = await fetcher(cursor, BATCH_SIZE);
    if (!rows.length) break;
    for (const row of rows) {
      stream.write(JSON.stringify(row) + '\n');
      total++;
    }
    cursor = rows[rows.length - 1].id;
    if (rows.length < BATCH_SIZE) break;
  }

  await new Promise((resolve) => stream.end(resolve));
  console.log(`Exported ${name}: ${total} rows -> ${filePath}`);
  return total;
}

async function main() {
  const summary = {
    exportedAt: new Date().toISOString(),
    counts: {},
  };

  summary.counts.roles = await exportTable('roles', (cursor, take) =>
    prisma.role.findMany({ take, ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}), orderBy: { id: 'asc' } })
  );
  summary.counts.pollingStations = await exportTable('polling_stations', (cursor, take) =>
    prisma.pollingStation.findMany({
      take,
      ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
      orderBy: { id: 'asc' },
    })
  );
  summary.counts.gnDivisions = await exportTable('gn_divisions', (cursor, take) =>
    prisma.gnDivision.findMany({
      take,
      ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
      orderBy: { id: 'asc' },
    })
  );
  summary.counts.members = await exportTable('members', (cursor, take) =>
    prisma.member.findMany({
      take,
      ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
      orderBy: { id: 'asc' },
      select: {
        id: true,
        membershipNo: true,
        fullNameEn: true,
        nameWithInitialsEn: true,
        nameWithInitialsSi: true,
        fullNameSi: true,
        fullNameTa: true,
        nic: true,
        dob: true,
        gender: true,
        civilStatus: true,
        address: true,
        province: true,
        district: true,
        divisionalSecretariat: true,
        gnDivision: true,
        gnDivisionId: true,
        pollingStationId: true,
        village: true,
        mobile: true,
        whatsapp: true,
        email: true,
        emergencyContact: true,
        category: true,
        status: true,
        registrationDate: true,
        approvedAt: true,
        photoPath: true,
        thumbprintPath: true,
        shareCount: true,
        totalSharesAmount: true,
        remarks: true,
        bankName: true,
        bankBranch: true,
        bankAccountHolder: true,
        bankAccountMasked: true,
        lossDate: true,
        lossReason: true,
        lossRemarks: true,
        isUpdatedProfile: true,
        lastProfileUpdatedAt: true,
        updatedByUserId: true,
        deletedAt: true,
        deletedByUserId: true,
        deletedByName: true,
        deleteReason: true,
        createdAt: true,
        updatedAt: true,
      },
    })
  );
  summary.counts.memberSuccessors = await exportTable('member_successors', (cursor, take) =>
    prisma.memberSuccessor.findMany({
      take,
      ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
      orderBy: { id: 'asc' },
    })
  );
  summary.counts.shareContributions = await exportTable('share_contributions', (cursor, take) =>
    prisma.shareContribution.findMany({
      take,
      ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
      orderBy: { id: 'asc' },
    })
  );
  summary.counts.qrIdentifiers = await exportTable('membership_qr_identifiers', (cursor, take) =>
    prisma.membershipQrIdentifier.findMany({
      take,
      ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
      orderBy: { id: 'asc' },
    })
  );

  fs.writeFileSync(path.join(OUT_DIR, 'summary.json'), JSON.stringify(summary, null, 2));
  console.log('\nExport summary:', JSON.stringify(summary.counts, null, 2));
  await prisma.$disconnect();
}

main().catch(async (err) => {
  console.error(err);
  await prisma.$disconnect();
  process.exit(1);
});
