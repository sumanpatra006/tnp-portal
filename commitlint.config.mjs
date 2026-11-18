export default {
  extends: ['@commitlint/config-conventional'],
  rules: {
    // Subjects often start with a proper noun (Next.js, Express, Prisma).
    'subject-case': [0],
  },
};
