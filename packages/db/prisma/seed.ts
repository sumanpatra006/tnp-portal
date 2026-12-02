import { PrismaClient, Role, type Gender, type VerificationStatus } from '@prisma/client';
import { PASSWORD_HASH_PARAMS } from '@tnp/shared';
import argon2 from 'argon2';
import { fileId, putFile, SAMPLE_PHOTO, samplePdf } from './seed-files';

const prisma = new PrismaClient();

/** Local development only: every seeded account gets this password. */
const DEV_PASSWORD = 'Password@123456';

// Two tenants so tenancy bugs show up locally.
const INSTITUTIONS = [
  { slug: 'demo-college', name: 'Demo College of Engineering' },
  { slug: 'second-college', name: 'Second College of Engineering' },
] as const;

const TENANT_ROLES = Object.values(Role).filter((role) => role !== Role.SUPER_ADMIN);

const roleSlug = (role: Role) => role.toLowerCase().replaceAll('_', '-');
const roleName = (role: Role) =>
  role
    .split('_')
    .map((w) => w[0] + w.slice(1).toLowerCase())
    .join(' ');

const DEPARTMENTS = [
  {
    code: 'CSE',
    name: 'Computer Science and Engineering',
    degreeName: 'B.Tech in Computer Science and Engineering',
    skills: ['Java', 'SQL', 'React'],
    groups: {
      skillLanguages: ['Java', 'Python', 'SQL'],
      skillFrameworks: ['React', 'Spring Boot'],
      skillTools: ['Git', 'Docker'],
      skillLibraries: ['pandas'],
    },
  },
  {
    code: 'IT',
    name: 'Information Technology',
    degreeName: 'B.Tech in Information Technology',
    skills: ['Python', 'Node.js', 'PostgreSQL'],
    groups: {
      skillLanguages: ['Python', 'JavaScript', 'SQL'],
      skillFrameworks: ['Node.js', 'Express'],
      skillTools: ['Git', 'PostgreSQL'],
      skillLibraries: ['NumPy'],
    },
  },
  {
    code: 'ECE',
    name: 'Electronics and Communication Engineering',
    degreeName: 'B.Tech in Electronics and Communication Engineering',
    skills: ['Embedded C', 'MATLAB', 'VLSI'],
    groups: {
      skillLanguages: ['Embedded C', 'Verilog'],
      skillFrameworks: [],
      skillTools: ['MATLAB', 'Keil'],
      skillLibraries: [],
    },
  },
  {
    code: 'ME',
    name: 'Mechanical Engineering',
    degreeName: 'B.Tech in Mechanical Engineering',
    skills: ['AutoCAD', 'SolidWorks', 'ANSYS'],
    groups: {
      skillLanguages: ['Python'],
      skillFrameworks: [],
      skillTools: ['AutoCAD', 'SolidWorks', 'ANSYS'],
      skillLibraries: [],
    },
  },
] as const;

/** A department's skill groups as fresh, writable lists. */
const skillGroups = (deptIndex: number) => {
  const g = DEPARTMENTS[deptIndex]!.groups;
  return {
    skillLanguages: [...g.skillLanguages],
    skillFrameworks: [...g.skillFrameworks],
    skillTools: [...g.skillTools],
    skillLibraries: [...g.skillLibraries],
  };
};

/** Fake mobile numbers in one obviously made-up block: +91 90000 00001, 00002 … */
const samplePhone = (n: number) => `+919000000${String(n).padStart(3, '0')}`;

// Clearly fake people: fixed names, `.test` emails, DEMO2026xxx registration numbers.
const STUDENT_NAMES: [string, Gender][] = [
  ['Aarav Mehta', 'MALE'],
  ['Diya Iyer', 'FEMALE'],
  ['Kabir Rao', 'MALE'],
  ['Ananya Das', 'FEMALE'],
  ['Vihaan Nair', 'MALE'],
  ['Ishita Ghosh', 'FEMALE'],
  ['Arjun Pillai', 'MALE'],
  ['Meera Joshi', 'FEMALE'],
  ['Rohan Kulkarni', 'MALE'],
  ['Sanya Kapoor', 'FEMALE'],
  ['Aditya Reddy', 'MALE'],
  ['Kavya Menon', 'FEMALE'],
  ['Dev Malhotra', 'MALE'],
  ['Riya Sen', 'FEMALE'],
  ['Krish Bhat', 'MALE'],
  ['Tara Dutta', 'FEMALE'],
  ['Yash Patil', 'MALE'],
  ['Nisha Verma', 'FEMALE'],
  ['Rahul Saxena', 'MALE'],
  ['Pooja Hegde', 'FEMALE'],
  ['Samar Chawla', 'MALE'],
  ['Aditi Mishra', 'FEMALE'],
  ['Neel Banerjee', 'MALE'],
  ['Zoya Khan', 'FEMALE'],
  ['Omkar Desai', 'MALE'],
  ['Lavanya Shetty', 'FEMALE'],
  ['Ishaan Gupta', 'MALE'],
  ['Sneha Mohanty', 'FEMALE'],
  ['Alex Fernandes', 'OTHER'],
  ['Ritu Agarwal', 'UNDISCLOSED'],
];

const PROJECT_TITLES = [
  'Campus event booking app',
  'Library seat tracker',
  'Smart irrigation controller',
  'Expense splitter',
  'Bus route planner',
  'Attendance face check-in',
];

const SGPA_OFFSETS = [-0.3, 0.2, -0.1, 0.2, 0.1, -0.1];
const clamp = (n: number) => Math.min(10, Math.max(4, n)).toFixed(2);
const day = (iso: string, plusDays = 0) => new Date(Date.parse(iso) + plusDays * 86_400_000);

/** 12 waiting for review (a full queue to work through), 9 verified, the rest in between. */
function statusFor(i: number): VerificationStatus {
  const slot = i % 10;
  if (slot < 3) return 'VERIFIED';
  if (slot < 7) return 'SUBMITTED';
  if (slot < 9) return 'DRAFT';
  return 'CHANGES_REQUESTED';
}

async function seedStudents(institutionId: string, slug: string) {
  const departments = [];
  for (const { code, name, degreeName } of DEPARTMENTS) {
    departments.push(
      await prisma.department.upsert({
        where: { institutionId_code: { institutionId, code } },
        update: { degreeName },
        create: { institutionId, code, name, degreeName },
      }),
    );
  }
  const verifier = await prisma.user.findUniqueOrThrow({
    where: { institutionId_email: { institutionId, email: `tnp-staff@${slug}.test` } },
  });

  let created = 0;
  for (const [i, [name, gender]] of STUDENT_NAMES.entries()) {
    const regNo = `DEMO2026${String(i + 1).padStart(3, '0')}`;
    const email = `${regNo.toLowerCase()}@${slug}.test`;
    const deptIndex = i % DEPARTMENTS.length;
    const existing = await prisma.studentProfile.findUnique({
      where: { institutionId_regNo: { institutionId, regNo } },
    });
    if (existing) {
      // Students seeded before phone numbers and skill groups existed get them now.
      if (existing.verificationStatus !== 'DRAFT' && existing.skillLanguages.length === 0) {
        await prisma.studentProfile.update({
          where: { id: existing.id },
          data: { ...skillGroups(deptIndex), skills: deptIndex === 2 ? ['VLSI design'] : [] },
        });
        await prisma.user.update({
          where: { id: existing.userId },
          data: { phone: samplePhone(i + 1) },
        });
      }
      continue;
    }

    const department = departments[deptIndex]!;
    const status = statusFor(i);
    const draft = status === 'DRAFT';
    const cgpa = 6 + ((i * 7) % 36) / 10;
    const activeBacklogs = cgpa < 6.8 ? (i % 3 === 0 ? 2 : 1) : 0;
    const diploma = i % 6 === 5;
    const semesters = diploma ? [3, 4, 5, 6] : [1, 2, 3, 4, 5, 6];
    const owner = { institutionId };

    await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          institutionId,
          email,
          name,
          role: Role.STUDENT,
          phone: draft ? null : samplePhone(i + 1),
        },
      });
      await tx.studentAllowlist.create({
        data: {
          institutionId,
          regNo,
          email,
          name,
          departmentId: department.id,
          graduationYear: 2027,
          claimedAt: new Date(),
        },
      });
      const profile = await tx.studentProfile.create({
        data: {
          institutionId,
          userId: user.id,
          regNo,
          departmentId: department.id,
          graduationYear: 2027,
          gender,
          dateOfBirth: day('2004-01-01', i * 11),
          cgpa: draft ? null : cgpa.toFixed(2),
          activeBacklogs: draft ? 0 : activeBacklogs,
          totalBacklogs: draft ? 0 : activeBacklogs + (i % 7 === 0 ? 1 : 0),
          gapYears: i % 11 === 4 ? 1 : 0,
          ...(draft ? {} : skillGroups(deptIndex)),
          skills: draft || deptIndex !== 2 ? [] : ['VLSI design'],
          linkedinUrl: i % 2 === 0 ? `https://www.linkedin.com/in/${regNo.toLowerCase()}` : null,
          githubUrl: i % 3 === 0 ? `https://github.com/${regNo.toLowerCase()}` : null,
          profileCompleted: !draft,
          verificationStatus: status,
          submittedAt: draft ? null : day('2026-07-20', i),
          verifiedById: status === 'VERIFIED' ? verifier.id : null,
          verifiedAt: status === 'VERIFIED' ? day('2026-08-01', i) : null,
          placementStatus: i === 20 ? 'OPTED_OUT' : 'UNPLACED',
          optOutReason: i === 20 ? 'Higher studies' : null,
          consentAt: new Date(),
        },
      });
      const student = { ...owner, studentId: profile.id };

      await tx.academicRecord.create({
        data: {
          ...student,
          level: 'TENTH',
          scoreType: 'PERCENTAGE',
          score: (70 + (i % 25)).toFixed(2),
          board: 'CBSE',
          passingYear: 2021,
        },
      });
      if (draft) return;
      await tx.academicRecord.create({
        data: diploma
          ? {
              ...student,
              level: 'DIPLOMA',
              scoreType: 'PERCENTAGE',
              score: (65 + (i % 20)).toFixed(2),
              board: 'State Board of Technical Education',
              passingYear: 2024,
            }
          : {
              ...student,
              level: 'TWELFTH',
              scoreType: 'PERCENTAGE',
              score: (68 + ((i * 3) % 28)).toFixed(2),
              board: 'State Board',
              passingYear: 2023,
            },
      });
      await tx.academicRecord.createMany({
        data: semesters.map((semester) => ({
          ...student,
          level: 'UG_SEMESTER' as const,
          semester,
          scoreType: 'SGPA' as const,
          score: clamp(cgpa + SGPA_OFFSETS[semester - 1]!),
          board: 'Demo Technical University',
          passingYear: 2023 + Math.ceil(semester / 2),
        })),
      });
      await tx.project.create({
        data: {
          ...student,
          title: PROJECT_TITLES[i % PROJECT_TITLES.length]!,
          description:
            'Built with a team of three as a course project.\nWrote the data layer and its tests.',
          techStack: [...DEPARTMENTS[deptIndex]!.skills].slice(0, 2),
          startDate: day('2025-08-01'),
          endDate: day('2025-11-30'),
        },
      });
      if (i % 4 === 0) {
        await tx.experience.create({
          data: {
            ...student,
            type: 'INTERNSHIP',
            title: 'Summer intern',
            organisation: 'Example Labs Pvt Ltd',
            location: 'Bengaluru',
            description:
              'Built internal reporting screens used by the support team.\nCut a slow report from 40 s to 4 s.',
            startDate: day('2026-05-15'),
            endDate: day('2026-07-15'),
            technologies: [...DEPARTMENTS[deptIndex]!.skills].slice(1),
          },
        });
      }
      if (i % 3 === 0) {
        await tx.activity.create({
          data: {
            ...student,
            kind: 'POSITION_OF_RESPONSIBILITY',
            title: 'Technical secretary',
            organisation: 'Coding club',
            description: 'Ran weekly practice contests for 120 members.',
            startDate: day('2025-07-01'),
            endDate: day('2026-06-30'),
          },
        });
      }
      if (i % 6 === 0) {
        await tx.activity.create({
          data: {
            ...student,
            kind: 'ACHIEVEMENT',
            title: 'Finalist',
            organisation: 'Sample inter-college hackathon',
            startDate: day('2026-02-14'),
          },
        });
      }
      if (i % 5 === 0) {
        await tx.certification.create({
          data: {
            ...student,
            name: 'Foundations course',
            issuer: 'Example Academy',
            issuedAt: day('2026-03-10'),
          },
        });
      }
      // A verified student asking to correct a verified field, for the review queue.
      if (status === 'VERIFIED' && i % 10 === 1) {
        await tx.changeRequest.create({
          data: {
            ...student,
            changes: { cgpa: { from: cgpa.toFixed(2), to: clamp(cgpa + 0.12) } },
            reason: 'Revaluation result for semester 6.',
          },
        });
      }
    });
    created++;
  }
  console.log(
    `seeded ${slug}: ${created} student profiles across ${DEPARTMENTS.length} departments`,
  );
}

/**
 * Every submitted, sent-back or verified demo student gets a photo and their 10th and 12th (or
 * diploma) marksheets as real files in storage, so their profiles are complete and the review
 * queue has documents to open. Students who already have documents are left alone.
 */
async function seedStudentFiles(institutionId: string, slug: string) {
  const profiles = await prisma.studentProfile.findMany({
    where: {
      institutionId,
      regNo: { startsWith: 'DEMO2026' },
      verificationStatus: { not: 'DRAFT' },
      documents: { none: {} },
    },
    include: { user: true, academics: { select: { level: true } } },
  });
  if (profiles.length === 0) return;
  const verifier = await prisma.user.findUniqueOrThrow({
    where: { institutionId_email: { institutionId, email: `tnp-staff@${slug}.test` } },
  });

  try {
    for (const p of profiles) {
      const verified = p.verificationStatus === 'VERIFIED';
      const second = p.academics.some((a) => a.level === 'DIPLOMA')
        ? ('DIPLOMA_MARKSHEET' as const)
        : ('TWELFTH_MARKSHEET' as const);
      const files = [
        { purpose: 'PROFILE_PHOTO' as const, type: null, body: SAMPLE_PHOTO, mime: 'image/jpeg' },
        ...(['TENTH_MARKSHEET', second] as const).map((type) => ({
          purpose: 'STUDENT_DOCUMENT' as const,
          type,
          mime: 'application/pdf',
          body: samplePdf([
            'Sample data - not a real marksheet',
            `${type === 'TENTH_MARKSHEET' ? '10th' : second === 'DIPLOMA_MARKSHEET' ? 'Diploma' : '12th'} marksheet`,
            `${p.user.name}, ${p.regNo}`,
          ]),
        })),
      ];
      const stored = files.map((f) => {
        const id = fileId();
        const segment = f.purpose === 'PROFILE_PHOTO' ? 'profile-photo' : 'student-document';
        return { ...f, id, storageKey: `${institutionId}/${segment}/${id}` };
      });
      for (const f of stored) {
        await putFile(f.storageKey, f.body, f.mime);
      }

      await prisma.$transaction(async (tx) => {
        for (const f of stored) {
          const fileName = f.type ? `${f.type.toLowerCase()}.pdf` : 'photo.jpg';
          await tx.upload.create({
            data: {
              id: f.id,
              institutionId,
              storageKey: f.storageKey,
              purpose: f.purpose,
              fileName,
              mimeType: f.mime,
              sizeBytes: f.body.length,
              status: 'READY',
              createdById: p.userId,
            },
          });
          if (!f.type) continue;
          await tx.document.create({
            data: {
              institutionId,
              studentId: p.id,
              type: f.type,
              storageKey: f.storageKey,
              fileName,
              mimeType: f.mime,
              sizeBytes: f.body.length,
              status: verified ? 'VERIFIED' : 'PENDING',
              verifiedById: verified ? verifier.id : null,
              verifiedAt: verified ? p.verifiedAt : null,
            },
          });
        }
        const photo = stored.find((f) => f.purpose === 'PROFILE_PHOTO');
        await tx.studentProfile.update({
          where: { id: p.id },
          data: { photoKey: photo?.storageKey ?? null, profileCompleted: true },
        });
        if (p.verificationStatus === 'CHANGES_REQUESTED') {
          await tx.verificationEvent.create({
            data: {
              institutionId,
              studentId: p.id,
              fromStatus: 'SUBMITTED',
              toStatus: 'CHANGES_REQUESTED',
              actorId: verifier.id,
              note: 'Sample data: upload a clearer scan of your 12th marksheet.',
            },
          });
        }
      });
    }
    console.log(`seeded ${slug}: photos and marksheets for ${profiles.length} students`);
  } catch (err) {
    // Storage is optional for most local work; the rest of the seed still stands.
    console.warn(`skipped student files: storage not reachable (${String(err)})`);
  }
}

/** Made-up companies with reserved .example domains, for the directory and sample drives. */
const SAMPLE_COMPANIES = [
  { name: 'Sample Analytics Pvt Ltd', industry: 'Software', contact: 'Meera Iyer' },
  { name: 'Sample Motors Ltd', industry: 'Automotive', contact: 'Rahul Bose' },
  { name: 'Sample Infra Services', industry: 'Construction', contact: 'Fatima Khan' },
];

async function seedCompanies(institutionId: string) {
  const createdBy = await prisma.user.findFirstOrThrow({
    where: { institutionId, role: Role.TNP_OFFICER },
  });
  for (const [i, c] of SAMPLE_COMPANIES.entries()) {
    const domain = `${c.name.split(' ')[1]?.toLowerCase()}.example`;
    await prisma.company.upsert({
      where: { institutionId_name: { institutionId, name: c.name } },
      update: {},
      create: {
        institutionId,
        name: c.name,
        industry: c.industry,
        website: `https://${domain}`,
        description: 'Sample company for local development.',
        createdById: createdBy.id,
        contacts: {
          create: {
            institutionId,
            name: c.contact,
            designation: 'Campus hiring lead',
            email: `hr@${domain}`,
            phone: `+91 90000 100${String(i).padStart(2, '0')}`,
            isPrimary: true,
          },
        },
      },
    });
  }
  console.log(`seeded ${SAMPLE_COMPANIES.length} sample companies`);
}

const LPA_PAISE = 10_000_000;

/** Sample drives at each stage a student or T&P sees first: open, coming up, and a draft. */
async function seedDrives(institutionId: string) {
  const officer = await prisma.user.findFirstOrThrow({
    where: { institutionId, role: Role.TNP_OFFICER },
  });
  const company = (name: string) =>
    prisma.company.findUniqueOrThrow({ where: { institutionId_name: { institutionId, name } } });
  const now = Date.now();
  const days = (n: number) => new Date(now + n * 86_400_000);
  const drives = [
    {
      company: 'Sample Analytics Pvt Ltd',
      title: 'Graduate Engineer Trainee',
      type: 'FULL_TIME' as const,
      mode: 'ON_CAMPUS' as const,
      status: 'REGISTRATION_OPEN' as const,
      location: 'Pune',
      eligibility: {
        minCgpa: 7,
        minTenthPct: 60,
        minTwelfthPct: 60,
        minDiplomaPct: 60,
        maxActiveBacklogs: 0,
        graduationYears: [2027],
      },
      opens: days(-2),
      closes: days(5),
      roles: [{ title: 'Software Engineer', ctcPaise: 12 * LPA_PAISE, openings: 15 }],
      rounds: [
        { name: 'Online coding test', type: 'CODING' as const },
        { name: 'Technical interview', type: 'TECHNICAL' as const },
        { name: 'HR interview', type: 'HR' as const },
      ],
    },
    {
      company: 'Sample Motors Ltd',
      title: 'Summer Internship',
      type: 'INTERNSHIP' as const,
      mode: 'VIRTUAL' as const,
      status: 'PUBLISHED' as const,
      location: null,
      eligibility: { minCgpa: 6.5, maxActiveBacklogs: 1 },
      opens: days(3),
      closes: days(10),
      roles: [{ title: 'Design intern', stipendPaise: 2_500_000, openings: 5 }],
      rounds: [{ name: 'Interview', type: 'TECHNICAL' as const }],
    },
    {
      company: 'Sample Infra Services',
      title: 'Site Engineer',
      type: 'FULL_TIME' as const,
      mode: 'ON_CAMPUS' as const,
      status: 'DRAFT' as const,
      location: 'Hyderabad',
      eligibility: {},
      opens: null,
      closes: null,
      roles: [{ title: 'Graduate Site Engineer', ctcPaise: 6 * LPA_PAISE }],
      rounds: [],
    },
  ];
  // Each status reached through its real transitions, so the history reads correctly.
  const path: Record<string, [string, string, string][]> = {
    DRAFT: [],
    PUBLISHED: [['PUBLISH', 'DRAFT', 'PUBLISHED']],
    REGISTRATION_OPEN: [
      ['PUBLISH', 'DRAFT', 'PUBLISHED'],
      ['OPEN', 'PUBLISHED', 'REGISTRATION_OPEN'],
    ],
  };
  for (const d of drives) {
    const { id: companyId } = await company(d.company);
    if (await prisma.drive.findFirst({ where: { institutionId, companyId, title: d.title } }))
      continue;
    await prisma.drive.create({
      data: {
        institutionId,
        companyId,
        title: d.title,
        description: `Sample drive for local development. ${d.company} is hiring for ${d.title}.`,
        type: d.type,
        mode: d.mode,
        status: d.status,
        location: d.location,
        eligibility: d.eligibility,
        registrationOpensAt: d.opens,
        registrationClosesAt: d.closes,
        createdById: officer.id,
        jobProfiles: { create: d.roles.map((r) => ({ institutionId, ...r })) },
        rounds: {
          create: d.rounds.map((r, i) => ({
            institutionId,
            sequence: i + 1,
            ...r,
            isFinal: i === d.rounds.length - 1,
          })),
        },
        events: {
          create: (path[d.status] ?? []).map(([event, fromStatus, toStatus]) => ({
            institutionId,
            event,
            fromStatus: fromStatus as 'DRAFT',
            toStatus: toStatus as 'PUBLISHED',
            actorId: officer.id,
          })),
        },
      },
    });
  }
  console.log(`seeded ${drives.length} sample drives`);
}

/**
 * One verified student, already selected in an in-progress drive with an offer to answer, and
 * eligible for the open sample drive: the starting point of the apply-and-accept walkthrough.
 * Every seed run puts this student back to that state.
 */
async function seedOfferStudent(institutionId: string, slug: string) {
  const prefix = slug.split('-')[0]?.toUpperCase() ?? 'DEMO';
  const email = `offer-student@${slug}.test`;
  const regNo = `${prefix}-CSE-2027-900`;
  const officer = await prisma.user.findFirstOrThrow({
    where: { institutionId, role: Role.TNP_OFFICER },
  });
  const department = await prisma.department.findUniqueOrThrow({
    where: { institutionId_code: { institutionId, code: 'CSE' } },
  });
  const user = await prisma.user.upsert({
    where: { institutionId_email: { institutionId, email } },
    update: {},
    create: {
      institutionId,
      email,
      name: 'Sample Offer Student',
      role: Role.STUDENT,
      phone: samplePhone(900),
      emailVerifiedAt: new Date(),
    },
  });
  await prisma.studentAllowlist.upsert({
    where: { institutionId_regNo: { institutionId, regNo } },
    update: {},
    create: {
      institutionId,
      regNo,
      email,
      name: user.name,
      departmentId: department.id,
      graduationYear: 2027,
      claimedAt: new Date(),
    },
  });
  const profile = await prisma.studentProfile.upsert({
    where: { userId: user.id },
    update: { placementStatus: 'UNPLACED', acceptedOfferCount: 0, bestAcceptedCtcPaise: null },
    create: {
      institutionId,
      userId: user.id,
      regNo,
      departmentId: department.id,
      graduationYear: 2027,
      gender: 'FEMALE',
      cgpa: '8.60',
      ...skillGroups(0),
      skills: [],
      profileCompleted: true,
      verificationStatus: 'VERIFIED',
      submittedAt: day('2026-07-20'),
      verifiedById: officer.id,
      verifiedAt: day('2026-08-01'),
      consentAt: new Date(),
      academics: {
        create: [
          {
            institutionId,
            level: 'TENTH',
            scoreType: 'PERCENTAGE',
            score: '88.00',
            board: 'CBSE',
            passingYear: 2021,
          },
          {
            institutionId,
            level: 'TWELFTH',
            scoreType: 'PERCENTAGE',
            score: '84.00',
            board: 'State Board',
            passingYear: 2023,
          },
        ],
      },
    },
  });

  // Back to the starting point: no answers, no other applications.
  const applicationIds = (
    await prisma.application.findMany({ where: { studentId: profile.id }, select: { id: true } })
  ).map((a) => a.id);
  const offerIds = (
    await prisma.offer.findMany({
      where: { applicationId: { in: applicationIds } },
      select: { id: true },
    })
  ).map((o) => o.id);
  await prisma.offerEvent.deleteMany({ where: { offerId: { in: offerIds } } });
  await prisma.offer.deleteMany({ where: { id: { in: offerIds } } });
  await prisma.roundResult.deleteMany({ where: { applicationId: { in: applicationIds } } });
  await prisma.applicationEvent.deleteMany({ where: { applicationId: { in: applicationIds } } });
  await prisma.resumeSnapshot.deleteMany({ where: { applicationId: { in: applicationIds } } });
  await prisma.application.deleteMany({ where: { id: { in: applicationIds } } });

  const company = await prisma.company.findUniqueOrThrow({
    where: { institutionId_name: { institutionId, name: 'Sample Motors Ltd' } },
  });
  const title = 'Graduate Trainee';
  const drive =
    (await prisma.drive.findFirst({
      where: { institutionId, companyId: company.id, title },
      include: { jobProfiles: true, rounds: true },
    })) ??
    (await prisma.drive.create({
      data: {
        institutionId,
        companyId: company.id,
        title,
        description: 'Sample drive for local development: rounds done, offers made.',
        type: 'FULL_TIME',
        mode: 'ON_CAMPUS',
        status: 'IN_PROGRESS',
        location: 'Chennai',
        registrationOpensAt: day('2026-10-01'),
        registrationClosesAt: day('2026-10-10'),
        createdById: officer.id,
        jobProfiles: {
          create: [{ institutionId, title: 'Graduate Trainee', ctcPaise: 9 * LPA_PAISE }],
        },
        rounds: {
          create: [
            { institutionId, sequence: 1, name: 'Interview', type: 'TECHNICAL', isFinal: true },
          ],
        },
        events: {
          create: [
            ['PUBLISH', 'DRAFT', 'PUBLISHED'],
            ['OPEN', 'PUBLISHED', 'REGISTRATION_OPEN'],
            ['CLOSE', 'REGISTRATION_OPEN', 'REGISTRATION_CLOSED'],
            ['START', 'REGISTRATION_CLOSED', 'IN_PROGRESS'],
          ].map(([event, fromStatus, toStatus]) => ({
            institutionId,
            event: event ?? '',
            fromStatus: fromStatus as 'DRAFT',
            toStatus: toStatus as 'PUBLISHED',
            actorId: officer.id,
          })),
        },
      },
      include: { jobProfiles: true, rounds: true },
    }));

  const application = await prisma.application.create({
    data: {
      institutionId,
      studentId: profile.id,
      driveId: drive.id,
      jobProfileId: drive.jobProfiles[0]?.id ?? '',
      status: 'SELECTED',
      appliedAt: day('2026-10-05'),
      events: {
        create: [
          [null, 'APPLIED', 'APPLY', null, user.id],
          ['APPLIED', 'SHORTLISTED', 'SHORTLIST', 'Interview: qualified', officer.id],
          ['SHORTLISTED', 'IN_ROUNDS', 'START_ROUNDS', 'Interview: qualified', officer.id],
          ['IN_ROUNDS', 'SELECTED', 'SELECT', 'Interview: qualified', officer.id],
        ].map(([fromStatus, toStatus, event, note, actorId]) => ({
          institutionId,
          fromStatus: fromStatus as 'APPLIED' | null,
          toStatus: toStatus as 'APPLIED',
          event: event ?? '',
          note,
          actorId,
        })),
      },
    },
  });
  await prisma.roundResult.create({
    data: {
      institutionId,
      roundId: drive.rounds[0]?.id ?? '',
      applicationId: application.id,
      outcome: 'QUALIFIED',
      recordedById: officer.id,
    },
  });
  await prisma.offer.create({
    data: {
      institutionId,
      applicationId: application.id,
      ctcPaise: 9 * LPA_PAISE,
      joiningDate: day('2027-07-01'),
      acceptBy: new Date(Date.now() + 30 * 86_400_000),
      issuedById: officer.id,
      events: {
        create: {
          institutionId,
          event: 'ISSUE',
          fromStatus: null,
          toStatus: 'ISSUED',
          actorId: officer.id,
        },
      },
    },
  });
  console.log(`seeded ${email}: selected, with an offer to answer`);
}

/**
 * The sample company user: linked to the company whose drive is in progress, and given that one
 * drive. A recruiter with no assignment would sign in to an empty portal.
 */
async function seedRecruiter(institutionId: string, slug: string) {
  const email = `recruiter@${slug}.test`;
  const company = await prisma.company.findUniqueOrThrow({
    where: { institutionId_name: { institutionId, name: 'Sample Motors Ltd' } },
  });
  const officer = await prisma.user.findFirstOrThrow({
    where: { institutionId, role: Role.TNP_OFFICER },
  });
  const user = await prisma.user.update({
    where: { institutionId_email: { institutionId, email } },
    data: { name: 'Sample Company HR', companyId: company.id, emailVerifiedAt: new Date() },
  });
  const drive = await prisma.drive.findFirstOrThrow({
    where: { institutionId, companyId: company.id, title: 'Graduate Trainee' },
  });
  await prisma.driveRecruiter.upsert({
    where: { driveId_userId: { driveId: drive.id, userId: user.id } },
    update: {},
    create: { institutionId, driveId: drive.id, userId: user.id, createdById: officer.id },
  });
  console.log(`seeded ${email}: company user of ${company.name}, on one drive`);
}

async function main() {
  for (const { slug, name } of INSTITUTIONS) {
    const institution = await prisma.institution.upsert({
      where: { slug },
      update: {},
      // Seeded colleges are set up already, so their admins skip the setup wizard.
      create: {
        name,
        slug,
        onboardingStep: 6,
        onboardingCompletedAt: new Date(),
        policy: { create: {} },
        subscription: { create: { status: 'ACTIVE', plan: { connect: { code: 'starter' } } } },
      },
    });

    for (const role of TENANT_ROLES) {
      const email = `${roleSlug(role)}@${slug}.test`;
      await prisma.user.upsert({
        where: { institutionId_email: { institutionId: institution.id, email } },
        update: {},
        create: { institutionId: institution.id, email, name: `Sample ${roleName(role)}`, role },
      });
    }
    console.log(`seeded ${slug}: ${TENANT_ROLES.length} users`);

    // Until the CSV import exists: a department and unclaimed allow-list rows to register with.
    const department = await prisma.department.upsert({
      where: { institutionId_code: { institutionId: institution.id, code: 'CSE' } },
      update: { degreeName: DEPARTMENTS[0].degreeName },
      create: {
        institutionId: institution.id,
        code: 'CSE',
        name: 'Computer Science and Engineering',
        degreeName: DEPARTMENTS[0].degreeName,
      },
    });
    // The sample student signs in with an empty profile, as a newly registered student would.
    const sampleStudent = await prisma.user.findUniqueOrThrow({
      where: {
        institutionId_email: { institutionId: institution.id, email: `student@${slug}.test` },
      },
    });
    const sampleRegNo = `${slug.split('-')[0]?.toUpperCase()}-CSE-2027-000`;
    await prisma.studentAllowlist.upsert({
      where: { institutionId_regNo: { institutionId: institution.id, regNo: sampleRegNo } },
      update: {},
      create: {
        institutionId: institution.id,
        regNo: sampleRegNo,
        email: sampleStudent.email,
        name: sampleStudent.name,
        departmentId: department.id,
        graduationYear: 2027,
        claimedAt: new Date(),
      },
    });
    await prisma.studentProfile.upsert({
      where: { userId: sampleStudent.id },
      update: {},
      create: {
        institutionId: institution.id,
        userId: sampleStudent.id,
        regNo: sampleRegNo,
        departmentId: department.id,
        graduationYear: 2027,
        consentAt: new Date(),
      },
    });

    for (const n of [1, 2, 3]) {
      const regNo = `${slug.split('-')[0]?.toUpperCase()}-CSE-2027-00${n}`;
      await prisma.studentAllowlist.upsert({
        where: { institutionId_regNo: { institutionId: institution.id, regNo } },
        update: {},
        create: {
          institutionId: institution.id,
          regNo,
          email: `student${n}@${slug}.test`,
          name: `Sample Student ${n}`,
          departmentId: department.id,
          graduationYear: 2027,
        },
      });
    }
    console.log(`seeded ${slug}: CSE department and 3 allow-list students`);
    await seedCompanies(institution.id);

    if (slug === 'demo-college') {
      await seedStudents(institution.id, slug);
      await seedStudentFiles(institution.id, slug);
      await seedDrives(institution.id);
      await seedOfferStudent(institution.id, slug);
      await seedRecruiter(institution.id, slug);
    }
  }

  // SUPER_ADMIN has no institution, and Postgres treats NULLs in the unique key as distinct,
  // so upsert by compound key is not possible here.
  const email = 'super-admin@platform.test';
  const existing = await prisma.user.findFirst({ where: { institutionId: null, email } });
  if (!existing) {
    await prisma.user.create({
      data: { email, name: 'Sample Super Admin', role: Role.SUPER_ADMIN },
    });
  }
  console.log('seeded platform super admin');

  // Same Argon2id parameters as the API's password service. Only accounts without a password
  // are touched, so re-running the seed never overwrites a password changed through the app.
  const passwordHash = await argon2.hash(DEV_PASSWORD, {
    type: argon2.argon2id,
    ...PASSWORD_HASH_PARAMS,
  });
  const { count } = await prisma.user.updateMany({
    where: { passwordHash: null, email: { endsWith: '.test' } },
    // With a password they can sign in, so they are active, not invited.
    data: { passwordHash, status: 'ACTIVE' },
  });
  console.log(`set the dev password on ${count} users`);

  // Admin roles cannot sign in until their email is verified.
  await prisma.user.updateMany({
    where: { emailVerifiedAt: null, email: { endsWith: '.test' }, role: { not: Role.STUDENT } },
    data: { emailVerifiedAt: new Date() },
  });
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => void prisma.$disconnect());
