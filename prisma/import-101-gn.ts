import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

export const GN_DIVISIONS_101: Array<{ code: string; name: string }> = [
  { code: '229', name: 'Palugolla A' },
  { code: '230', name: 'Palugolla B' },
  { code: '231', name: 'Palu Uswewa' },
  { code: '232', name: 'Galkadawala' },
  { code: '233', name: 'Meewellewa' },
  { code: '234', name: 'Maha girilla' },
  { code: '235', name: 'Hidogama' },
  { code: '236', name: 'Yakadapatha' },
  { code: '237', name: 'Elagammillawa' },
  { code: '238', name: 'Nawana' },
  { code: '239', name: 'Nagala' },
  { code: '240', name: 'Hulawa' },
  { code: '241', name: 'Sirisethagama' },
  { code: '242', name: 'Dodamgollegama' },
  { code: '243', name: 'Ethewa' },
  { code: '244', name: 'Diwullepitiya' },
  { code: '245', name: 'Kirinda A' },
  { code: '246', name: 'Kirinda B' },
  { code: '247', name: 'Thalakolawewa' },
  { code: '248', name: 'Agarauda' },
  { code: '249', name: 'Udunowa' },
  { code: '250', name: 'Abale' },
  { code: '251', name: 'Kudarawaliya' },
  { code: '252', name: 'Moragolla' },
  { code: '253', name: 'Kotawehera' },
  { code: '254', name: 'Aluthgama' },
  { code: '255', name: 'Kelegama' },
  { code: '256', name: 'Digennewaththa' },
  { code: '257', name: 'Digennewa' },
  { code: '258', name: 'Kubukwewa' },
  { code: '259', name: 'Mahamithawa' },
  { code: '260', name: 'Dehennegama' },
  { code: '261', name: 'Kudamithawa' },
  { code: '262', name: 'Galpanawa' },
  { code: '263', name: 'Abokkagama' },
  { code: '264', name: 'Kanuketiya' },
  { code: '265', name: 'Monnekulama' },
  { code: '266', name: 'Ihalaweeradana' },
  { code: '267', name: 'Leekolapitiya' },
  { code: '268', name: 'Halabe' },
  { code: '269', name: 'Malpanawa' },
  { code: '270', name: 'Koralayagama' },
  { code: '271', name: 'Kuruvikulama' },
  { code: '272', name: 'Kadigawa Yaya 03' },
  { code: '273', name: 'Kadigawa Yaya 01, 02' },
  { code: '274', name: 'Magurankadawala' },
  { code: '275', name: 'Subasinghapura' },
  { code: '276', name: 'Rasnayakapura' },
  { code: '277', name: 'Kanagullewa' },
  { code: '278', name: 'Kallanchiya' },
  { code: '279', name: 'Ottukulama' },
  { code: '280', name: 'Unagolla' },
  { code: '281', name: 'Kongaswalayagama' },
  { code: '282', name: 'Abagammana' },
  { code: '283', name: 'Heelogama' },
  { code: '284', name: 'Kebellewa' },
  { code: '285', name: 'Rabewa' },
  { code: '286', name: 'Kaluwennewa' },
  { code: '287', name: 'Danduwawa' },
  { code: '288', name: 'Tharanagolla' },
  { code: '289', name: 'P/Galapitiyaagama' },
  { code: '290', name: 'Diullewa' },
  { code: '291', name: 'Nammuwawa' },
  { code: '292', name: 'Niraliyadda' },
  { code: '293', name: 'NK/North' },
  { code: '294', name: 'NK/South' },
  { code: '295', name: 'Viharagama' },
  { code: '296', name: 'Magallegama' },
  { code: '297', name: 'Millagoda' },
  { code: '298', name: 'Diyagama' },
  { code: '299', name: 'Hewenpelessa' },
  { code: '300', name: 'Kiulegama' },
  { code: '301', name: 'Nabadewa' },
  { code: '302', name: 'Thubulla' },
  { code: '303', name: 'Udahenegama' },
  { code: '304', name: 'Galapitiyaagama' },
  { code: '305', name: 'Hathigammana' },
  { code: '306', name: 'Budumuththawa' },
  { code: '307', name: 'Olupeliyawa' },
  { code: '308', name: 'Wad uressa' },
  { code: '309', name: 'Kandegedara' },
  { code: '310', name: 'Hulugalla' },
  { code: '311', name: 'Galagedara' },
  { code: '312', name: 'Dalukgolla' },
  { code: '313', name: 'Karakole' },
  { code: '314', name: 'Ihakolagama' },
  { code: '315', name: 'Thibiriyawewa' },
  { code: '316', name: 'Halmillewa' },
  { code: '317', name: 'O/Diullewa' },
  { code: '318', name: 'Kubukwewa' },
  { code: '319', name: 'Katagamuwa' },
  { code: '320', name: 'Elawaka' },
  { code: '321', name: 'Hulogedara' },
  { code: '322', name: 'Randenigama' },
  { code: '323', name: 'Bogollagama' },
  { code: '324', name: 'Mawathagama' },
  { code: '325', name: 'Pinnapolegama' },
  { code: '326', name: 'Siyabalewa' },
  { code: '327', name: 'Kiridigalla' },
  { code: '328', name: 'Wasiwewa' },
  { code: '329', name: 'Diullegoda' },
];

async function main() {
  // 1. Upsert all 101 supplied GN Divisions idempotently
  let upserted = 0;
  for (const gn of GN_DIVISIONS_101) {
    await prisma.gnDivision.upsert({
      where: { code: gn.code },
      update: { name: gn.name, isActive: true, deletedAt: null },
      create: {
        code: gn.code,
        name: gn.name,
        dsDivision: 'Nikaweratiya',
        district: 'Kurunegala',
        isActive: true,
      },
    });
    upserted += 1;
  }

  // 2. Safely migrate any legacy dummy GN codes (142, 143, 148, 151, 156) without losing member records
  const legacyCodes = ['142', '143', '148', '151', '156'];
  const kota253 = await prisma.gnDivision.findUnique({ where: { code: '253' } });
  const ras276 = await prisma.gnDivision.findUnique({ where: { code: '276' } });

  for (const oldCode of legacyCodes) {
    const legacy = await prisma.gnDivision.findUnique({ where: { code: oldCode } });
    if (!legacy) continue;

    const targetId = oldCode === '148' ? kota253?.id || null : oldCode === '151' ? ras276?.id || null : null;
    await prisma.member.updateMany({
      where: { gnDivisionId: legacy.id },
      data: { gnDivisionId: targetId },
    });
    await prisma.pollingStation.updateMany({
      where: { gnDivisionId: legacy.id },
      data: { gnDivisionId: targetId },
    });
    await prisma.gnDivision.delete({ where: { id: legacy.id } });
  }

  const total = await prisma.gnDivision.count();
  console.log(`Idempotent GN import complete. Upserted: ${upserted}, Total GN Divisions in DB: ${total}`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
