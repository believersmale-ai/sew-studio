import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { TRIAL_MONTHS, trialEndDate } from '../src/lib/studio-trial.ts';

test('new studio trials last three calendar months and clamp month ends in UTC', () => {
  assert.equal(TRIAL_MONTHS, 3);
  for (const [start, end] of [
    ['2026-12-20T13:15:37.041Z', '2027-03-20T13:15:37.041Z'],
    ['2026-01-31T23:59:01.901Z', '2026-04-30T23:59:01.901Z'],
    ['2023-11-30T00:30:00.000Z', '2024-02-29T00:30:00.000Z'],
    ['2026-11-30T00:30:00.000Z', '2027-02-28T00:30:00.000Z'],
  ]) {
    const date = new Date(start);
    assert.equal(trialEndDate(date).toISOString(), end);
    assert.equal(date.toISOString(), start);
  }
});

test('registration uses the same expiry helper and the database migration preserves existing trials', () => {
  const register = readFileSync(new URL('../src/app/api/auth/register/route.ts', import.meta.url), 'utf8');
  const migration = readFileSync(new URL('../db/migrations/20270205_three_month_studio_trial.sql', import.meta.url), 'utf8');
  assert.match(register, /const trialExpiry = trialEndDate\(trialStart\)/);
  assert.match(register, /trialStart\.toISOString\(\), trialExpiry\.toISOString\(\)/);
  assert.match(migration, /ALTER COLUMN trial_ends_at SET DEFAULT/i);
  assert.match(migration, new RegExp(`interval '${TRIAL_MONTHS} months'`));
  assert.doesNotMatch(migration, /\b(?:UPDATE|DELETE|TRUNCATE)\b/i);
});
