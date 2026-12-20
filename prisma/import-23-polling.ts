import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

export const POLLING_DIVISIONS_23: Array<{ code: string; name: string }> = [
  { code: 'PD-01', name: 'කටගමුව' },
  { code: 'PD-02', name: 'හල්මිල්ලෑව' },
  { code: 'PD-03', name: 'දන්ඩුවාව' },
  { code: 'PD-04', name: 'හීලෝගම' },
  { code: 'PD-05', name: 'කිවුලේගම' },
  { code: 'PD-06', name: 'රස්නායකපුර' },
  { code: 'PD-07', name: 'මොන්නෑකුලම' },
  { code: 'PD-08', name: 'තඹරොඹුව' },
  { code: 'PD-09', name: 'මීවැල්ලෑව' },
  { code: 'PD-10', name: 'ගිරිල්ල' },
  { code: 'PD-11', name: 'වම්බටුවැව' },
  { code: 'PD-12', name: 'පින්නපොලේගම' },
  { code: 'PD-13', name: 'කඩිගාව' },
  { code: 'PD-14', name: 'එළගම්මිල්ලව' },
  { code: 'PD-15', name: 'නාවාන' },
  { code: 'PD-16', name: 'දළුක්ගොල්ල' },
  { code: 'PD-17', name: 'කැබැල්ලෑව' },
  { code: 'PD-18', name: 'නික දකුණ' },
  { code: 'PD-19', name: 'නීරාලියද්ද' },
  { code: 'PD-20', name: 'මහමිතව' },
  { code: 'PD-21', name: 'කිරිදිගල්ල' },
  { code: 'PD-22', name: 'නික උතුර' },
  { code: 'PD-23', name: 'මහකිරින්ද' },
];

async function main() {
  let count = 0;
  for (const pd of POLLING_DIVISIONS_23) {
    await prisma.pollingStation.upsert({
      where: { code: pd.code },
      update: { name: pd.name, nameSi: pd.name, isActive: true, deletedAt: null },
      create: {
        code: pd.code,
        name: pd.name,
        nameSi: pd.name,
        isActive: true,
      },
    });
    count += 1;
  }
  const totalPd = await prisma.pollingStation.count({ where: { deletedAt: null } });
  const totalGn = await prisma.gnDivision.count({ where: { deletedAt: null } });
  console.log(`Polling Divisions upserted: ${count}, Total Polling Divisions: ${totalPd}, Existing GN Divisions preserved: ${totalGn}`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
