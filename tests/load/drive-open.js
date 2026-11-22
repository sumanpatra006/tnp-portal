// k6 load test: a popular drive opens and 2,000 students apply at once.
// How to run: tests/load/README.md.
import exec from 'k6/execution';
import http from 'k6/http';
import { check, fail } from 'k6';
import { Counter } from 'k6/metrics';

/** One or more API instances (comma-separated); each VU sticks to one, like a load balancer. */
const APIS = (__ENV.API_URLS || 'http://localhost:4000').split(',').map((u) => `${u}/api/v1`);
const API = APIS[0];
const COLLEGE = 'load-college';
const STUDENTS = 2000;
const PASSWORD = 'Password@123456';
const DRIVE_TITLE = 'Load test drive';
const RATE = Number(__ENV.RATE || 50);
/** Seconds at full rate after a 30 s ramp. */
const HOLD_S = Number(__ENV.HOLD_S || 120);
/** Share of applies the client sends twice with the same Idempotency-Key, like a double tap. */
const REPEAT_SHARE = 0.05;

const applied = new Counter('applications_created');
const replays = new Counter('idempotent_replays');

export const options = {
  setupTimeout: '10m',
  scenarios: {
    drive_open: {
      executor: 'ramping-arrival-rate',
      startRate: 0,
      timeUnit: '1s',
      preAllocatedVUs: 200,
      maxVUs: STUDENTS,
      stages: [
        { target: RATE, duration: '30s' },
        { target: RATE, duration: `${HOLD_S}s` },
      ],
    },
  },
  thresholds: {
    'http_req_duration{name:apply}': ['p(95)<800'],
    'http_req_failed{name:apply}': ['rate<0.001'],
    checks: ['rate>0.999'],
  },
};

const email = (n) => `load-${String(n).padStart(4, '0')}@${COLLEGE}.test`;
const pad = (n, size) => String(n).padStart(size, '0');

/** Signs every student in through the real login endpoint and finds the drive's roles. */
export function setup() {
  const csrf = http.get(`${API}/auth/csrf`).json('csrfToken');
  if (!csrf) fail('no CSRF token from /auth/csrf');
  const jsonHeaders = {
    'Content-Type': 'application/json',
    'X-CSRF-Token': csrf,
    Cookie: `csrf_token=${csrf}`,
  };

  const sessions = [];
  for (let start = 1; start <= STUDENTS; start += 25) {
    const batch = [];
    for (let n = start; n < Math.min(start + 25, STUDENTS + 1); n++) {
      batch.push([
        'POST',
        `${API}/auth/login`,
        JSON.stringify({ email: email(n), password: PASSWORD, institution: COLLEGE }),
        {
          headers: jsonHeaders,
          tags: { name: 'login' },
          responseCallback: http.expectedStatuses(200),
        },
      ]);
    }
    for (const res of http.batch(batch)) {
      const token = res.cookies.access_token && res.cookies.access_token[0];
      if (res.status !== 200 || !token) fail(`login failed: ${res.status} ${res.body}`);
      sessions.push(`access_token=${token.value}; csrf_token=${csrf}`);
    }
  }

  const auth = { headers: { Cookie: sessions[0] } };
  const drives = http.get(`${API}/me/drives?limit=100`, auth).json('data') || [];
  const drive = drives.find((d) => d.title === DRIVE_TITLE);
  if (!drive) fail(`"${DRIVE_TITLE}" not found; run pnpm db:seed:load`);
  const roles = http.get(`${API}/me/drives/${drive.id}`, auth).json('drive.jobProfiles') || [];
  if (roles.length === 0) fail('the drive has no roles');
  // The 30 s ramp sends about 15 s worth at full rate.
  if (STUDENTS * roles.length < RATE * (15 + HOLD_S))
    fail('too few (student, role) pairs for this run');
  return { csrf, sessions, roles: roles.map((r) => r.id) };
}

/** Each iteration is a new (student, role) pair, so no apply is refused as a repeat. */
export default function ({ csrf, sessions, roles }) {
  const i = exec.scenario.iterationInTest;
  const student = i % STUDENTS;
  const role = roles[Math.floor(i / STUDENTS) % roles.length];
  const params = {
    headers: {
      'Content-Type': 'application/json',
      'X-CSRF-Token': csrf,
      'Idempotency-Key': `load-${pad(student, 4)}-${pad(i, 6)}-${Date.now()}`,
      Cookie: sessions[student],
    },
    tags: { name: 'apply' },
    responseCallback: http.expectedStatuses(201),
  };
  const body = JSON.stringify({ jobProfileId: role });

  const url = `${APIS[exec.vu.idInTest % APIS.length]}/me/applications`;
  const res = http.post(url, body, params);
  const ok = check(res, { 'apply 201': (r) => r.status === 201 });
  if (!ok) console.warn(`apply ${res.status}: ${res.body}`);
  else applied.add(1);

  if (ok && Math.random() < REPEAT_SHARE) {
    const again = http.post(url, body, params);
    replays.add(1);
    check(again, {
      'repeat gets the same application': (r) =>
        r.status === 201 && r.json('application.id') === res.json('application.id'),
    });
  }
}
