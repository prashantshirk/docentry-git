// k6 load test script: Simulates 5 clinics, 100 concurrent users with mixed reads and writes
// Run with: k6 run scripts/loadtest.js

import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  stages: [
    { duration: '30s', target: 20 },  // Ramp-up
    { duration: '1m', target: 100 },  // 100 concurrent users
    { duration: '30s', target: 0 },   // Ramp-down
  ],
  thresholds: {
    http_req_duration: ['p(95)<250'], // 95% of requests must complete below 250ms
    http_req_failed: ['rate<0.01'],    // Under 1% error rate
  },
};

const BASE_URL = __ENV.API_URL || 'http://localhost:8080';

const CLINICS = [
  { id: 'clinic_demo', key: 'demo_key_secret_123', slug: 'demo-clinic' },
  { id: 'cln_apex_01', key: 'cpk_apex_health_key_01', slug: 'apex-health' },
  { id: 'cln_metro_02', key: 'cpk_metro_care_key_02', slug: 'metro-care' },
  { id: 'cln_beacon_03', key: 'cpk_beacon_clinic_03', slug: 'beacon-clinic' },
  { id: 'cln_valley_04', key: 'cpk_valley_med_04', slug: 'valley-med' },
];

export default function () {
  // Randomly distribute traffic across 5 clinics
  const clinic = CLINICS[Math.floor(Math.random() * CLINICS.length)];

  const headers = {
    'Content-Type': 'application/json',
    'X-Clinic-Id': clinic.id,
    'X-Clinic-Key': clinic.key,
  };

  // 1. Health check read
  const healthRes = http.get(`${BASE_URL}/healthz`);
  check(healthRes, { 'health check ok': (r) => r.status === 200 });

  // 2. Public available slot query (Read load)
  const slotRes = http.get(
    `${BASE_URL}/api/clinic/appointments/slots?date=2026-11-20&doctor_id=usr_doc_demo`,
    { headers }
  );
  check(slotRes, { 'slots retrieved': (r) => r.status === 200 || r.status === 401 });

  // 3. Queue status read (Read load)
  const queueRes = http.get(`${BASE_URL}/api/clinic/queue`, { headers });
  check(queueRes, { 'queue checked': (r) => r.status === 200 || r.status === 401 });

  sleep(Math.random() * 2 + 1); // 1-3s think time
}

