import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

// Seeded by `pnpm db:seed`; local-only credentials.
const PASSWORD = 'Password@123456';
const STAFF = 'tnp-staff@demo-college.test';
const COLLEGE = 'demo-college';
const API = 'http://localhost:4000/api/v1';

// An 8×8 JPEG and a minimal PDF: real files, so the server's checks pass them.
const PHOTO = Buffer.from(
  '/9j/2wBDAA0JCgsKCA0LCgsODg0PEyAVExISEyccHhcgLikxMC4pLSwzOko+MzZGNywtQFdBRkxOUlNSMj5aYVpQYEpRUk//2wBDAQ4ODhMREyYVFSZPNS01T09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT0//wAARCAAIAAgDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAb/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFAEBAAAAAAAAAAAAAAAAAAAABP/EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/AJYA0R//2Q==',
  'base64',
);
const pdf = (label: string) => Buffer.from(`%PDF-1.4\n% ${label}\n%%EOF\n`);

/** Puts a new student on the college's list the way T&P does: a one-row CSV import. */
async function listStudent(request: APIRequestContext, regNo: string, email: string) {
  const { csrfToken } = (await (await request.get(`${API}/auth/csrf`)).json()) as {
    csrfToken: string;
  };
  const headers = { 'x-csrf-token': csrfToken };
  const login = await request.post(`${API}/auth/login`, {
    headers,
    data: { email: STAFF, password: PASSWORD, institution: COLLEGE },
  });
  expect(login.ok()).toBe(true);

  const csv = `reg_no,name,email,department_code,graduation_year\r\n${regNo},Asha Verma,${email},CSE,2027\r\n`;
  const upload = await request.post(`${API}/imports`, {
    headers,
    multipart: { file: { name: 'students.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) } },
  });
  expect(upload.status()).toBe(202);
  const { id } = ((await upload.json()) as { import: { id: string } }).import;

  const status = async () =>
    ((await (await request.get(`${API}/imports/${id}`)).json()) as { import: { status: string } })
      .import.status;
  await expect.poll(status, { timeout: 30_000 }).toBe('PREVIEW_READY');
  await request.post(`${API}/imports/${id}/confirm`, { headers });
  await expect.poll(status, { timeout: 30_000 }).toBe('DONE');
}

/** Picks an option from one of our Select fields. */
async function choose(page: Page, label: string, option: string) {
  await page.getByLabel(label, { exact: true }).click();
  await page.getByRole('option', { name: option, exact: true }).click();
}

async function addResult(page: Page, result: { level: string; score: string; year: string }) {
  await page.getByRole('button', { name: 'Add a result' }).click();
  const form = page.getByRole('form', { name: 'Add a result' });
  await choose(page, 'Result', result.level);
  await form.getByLabel(/^(SGPA|Percentage)$/).fill(result.score);
  await form.getByLabel('Passing year').fill(result.year);
  await form.getByRole('button', { name: 'Save result' }).click();
  await expect(form).toBeHidden();
}

async function uploadDocument(page: Page, type: string, file: Buffer, name: string) {
  await choose(page, 'What is it?', type);
  await page.getByLabel(/Drop a document here/).setInputFiles({
    name,
    mimeType: 'application/pdf',
    buffer: file,
  });
  await page.getByRole('button', { name: 'Upload document' }).click();
  const documents = page.getByRole('region', { name: 'Documents' });
  await expect(documents.getByRole('listitem').filter({ hasText: type })).toBeVisible({
    timeout: 30_000,
  });
}

test.use({ viewport: { width: 390, height: 844 } });

test('a student completes and submits their profile on a phone', async ({ page, playwright }) => {
  test.setTimeout(180_000);
  const regNo = `E2E-${randomUUID().slice(0, 8).toUpperCase()}`;
  const email = `${regNo.toLowerCase()}@demo-college.test`;
  const staff = await playwright.request.newContext();
  await listStudent(staff, regNo, email);
  await staff.dispose();

  // Register, as the student would from the link T&P shares.
  await page.goto('/register');
  await page.getByLabel('College code').fill(COLLEGE);
  await page.getByLabel('Registration number').fill(regNo);
  await page.getByLabel('College email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page).toHaveURL(/\/student/, { timeout: 30_000 });

  await page.goto('/student/profile');
  await expect(page.getByRole('heading', { name: 'Your profile' })).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByText('0 of 7 done')).toBeVisible();
  const submit = page.getByRole('button', { name: 'Submit for verification' });
  await expect(submit).toBeDisabled();

  // Autosaved fields.
  await page.getByLabel('CGPA', { exact: true }).fill('8.42');
  await page.getByLabel('Mobile number').fill('98765 43210');
  await page.getByLabel('Gap years').click();
  await expect(page.getByText('All changes saved')).toBeVisible({ timeout: 15_000 });

  // Resume details: a skill group and an activity.
  await page.getByLabel('Languages').fill('Python');
  await page.getByLabel('Languages').press('Enter');
  await expect(page.getByRole('list', { name: 'Languages' })).toContainText('Python');
  await page.getByRole('button', { name: 'Add an activity' }).click();
  const activity = page.getByRole('form', { name: 'Add an activity' });
  await activity.getByLabel('Role or title').fill('Technical secretary');
  await activity.getByRole('button', { name: 'Save' }).click();
  await expect(activity).toBeHidden();
  await expect(page.getByText('Technical secretary')).toBeVisible();

  await page.getByLabel('Add photo').setInputFiles({
    name: 'me.jpg',
    mimeType: 'image/jpeg',
    buffer: PHOTO,
  });
  await expect(page.getByText('Change photo')).toBeVisible({ timeout: 30_000 });

  await addResult(page, { level: 'Semester', score: '8.42', year: '2024' });
  await addResult(page, { level: '10th', score: '91.4', year: '2021' });
  await addResult(page, { level: '12th', score: '88', year: '2023' });
  await expect(page.getByRole('row', { name: /Semester 1/ })).toBeVisible();

  await uploadDocument(page, '10th marksheet', pdf('10th'), 'tenth.pdf');
  await uploadDocument(page, '12th marksheet', pdf('12th'), 'twelfth.pdf');

  await expect(page.getByText('7 of 7 done')).toBeVisible();
  await expect(submit).toBeEnabled();
  await submit.click();
  await expect(page.getByText('Waiting for verification')).toBeVisible({ timeout: 15_000 });
  await expect(submit).toBeHidden();

  // The resume is made from the profile by the worker.
  await page.goto('/student/resume');
  await expect(page.getByRole('link', { name: 'Open your resume' })).toBeVisible({
    timeout: 60_000,
  });
  await expect(page.getByRole('button', { name: 'Download PDF' })).toBeVisible();
  await expect(page.getByText(/Not on your resume yet: Experience/)).toBeVisible();
});
