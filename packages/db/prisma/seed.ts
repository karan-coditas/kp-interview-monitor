/**
 * Idempotent seed data for local dev and CI (BRD §10, DB-02).
 * Provides: 1 location, 5 cabins, 4 role users, 1 default feedback template.
 */
import { PrismaClient, Role } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

const LOCATION_ID = 'seed-location-pune-hq';
const ROOM_IDS = {
  A: 'seed-room-cabin-a',
  B: 'seed-room-cabin-b',
  C: 'seed-room-cabin-c',
  D: 'seed-room-cabin-d',
  E: 'seed-room-cabin-e',
};
const TEMPLATE_ID = 'seed-feedback-template-standard';

const DEFAULT_CRITERIA = [
  { key: 'communication', label: 'Communication', scale: 5 },
  { key: 'technical', label: 'Technical Skills', scale: 5 },
  { key: 'problemSolving', label: 'Problem Solving', scale: 5 },
  { key: 'cultureFit', label: 'Culture Fit', scale: 5 },
];

const USERS: Array<{ email: string; name: string; role: Role }> = [
  { email: 'admin@ivms.local', name: 'Admin User', role: Role.ADMIN },
  { email: 'ta@ivms.local', name: 'TA User', role: Role.TA },
  { email: 'security@ivms.local', name: 'Security User', role: Role.SECURITY },
  { email: 'interviewer@ivms.local', name: 'Interviewer User', role: Role.INTERVIEWER },
];

async function main(): Promise<void> {
  // 1. Location
  const location = await prisma.location.upsert({
    where: { id: LOCATION_ID },
    update: {},
    create: {
      id: LOCATION_ID,
      name: 'Pune HQ',
      timezone: 'Asia/Kolkata',
    },
  });
  console.log(`Location: ${location.name} (${location.id})`);

  // 2. Rooms
  const cabins = ['A', 'B', 'C', 'D', 'E'] as const;
  for (const letter of cabins) {
    const room = await prisma.room.upsert({
      where: { id: ROOM_IDS[letter] },
      update: {},
      create: {
        id: ROOM_IDS[letter],
        locationId: LOCATION_ID,
        name: `Cabin ${letter}`,
        capacity: 4,
        active: true,
      },
    });
    console.log(`  Room: ${room.name} (${room.id})`);
  }

  // 3. Users (with local password for dev login)
  const DEV_PASSWORD = 'Password1!';
  const passwordHash = await bcrypt.hash(DEV_PASSWORD, 12);
  for (const { email, name, role } of USERS) {
    const user = await prisma.user.upsert({
      where: { email },
      update: { passwordHash },
      create: {
        email,
        name,
        role,
        locationId: LOCATION_ID,
        active: true,
        passwordHash,
      },
    });
    console.log(`  User: ${user.name} <${user.email}> role=${user.role}`);
  }
  console.log(`\nDev credentials — email: <above>, password: ${DEV_PASSWORD}`);

  // 4. Feedback template
  const template = await prisma.feedbackTemplate.upsert({
    where: { id: TEMPLATE_ID },
    update: {},
    create: {
      id: TEMPLATE_ID,
      name: 'Standard Template',
      criteria: DEFAULT_CRITERIA,
      isDefault: true,
      isActive: true,
    },
  });
  console.log(`Template: ${template.name} (${template.id})`);

  console.log('Seed complete.');
}

main()
  .catch((error: unknown) => {
    console.error('Seed failed', error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
