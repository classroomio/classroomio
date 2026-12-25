import { describe, expect, it } from 'vitest';
import { AppError, ErrorCodes, toLogSafeError } from '../src/errors';

const CUSTOMER_EMAIL = 'person@example.com';

class FakeDrizzleQueryError extends Error {
  query: string;
  params: unknown[];

  constructor(query: string, params: unknown[], cause: unknown) {
    super(`Failed query: ${query}\nparams: ${params}`);
    this.name = 'DrizzleQueryError';
    this.query = query;
    this.params = params;
    this.cause = cause;
  }
}

function uniqueViolation() {
  return Object.assign(new Error('duplicate key value violates unique constraint "early_adopter_claim_email_key"'), {
    code: '23505',
    constraint_name: 'early_adopter_claim_email_key',
    table_name: 'early_adopter_claim',
    detail: `Key (email)=(${CUSTOMER_EMAIL}) already exists.`
  });
}

function failedInsert() {
  return new FakeDrizzleQueryError(
    'insert into "early_adopter_claim" ("email", "payload") values ($1, $2)',
    [CUSTOMER_EMAIL, `{"customer":{"email":"${CUSTOMER_EMAIL}"}}`],
    uniqueViolation()
  );
}

describe('toLogSafeError', () => {
  it('keeps the SQL with placeholders and the error codes', () => {
    const safe = toLogSafeError(failedInsert());

    expect(safe.name).toBe('DrizzleQueryError');
    expect(safe.message).toBe('Failed query: insert into "early_adopter_claim" ("email", "payload") values ($1, $2)');
    expect(safe.postgresCode).toBe('23505');
    expect(safe.constraint).toBe('early_adopter_claim_email_key');
    expect(safe.table).toBe('early_adopter_claim');
  });

  it('never includes bound parameters, Postgres detail or the payload', () => {
    const logged = JSON.stringify(toLogSafeError(failedInsert()));

    expect(logged).not.toContain(CUSTOMER_EMAIL);
    expect(logged).not.toContain('params:');
    expect(logged).not.toContain('already exists');
  });

  it('strips parameters from an AppError that wrapped a query error message', () => {
    const wrapped = new AppError(failedInsert().message, ErrorCodes.ORG_PLAN_UPDATE_FAILED, 500);
    const safe = toLogSafeError(wrapped);

    expect(JSON.stringify(safe)).not.toContain(CUSTOMER_EMAIL);
    expect(safe.code).toBe(ErrorCodes.ORG_PLAN_UPDATE_FAILED);
    expect(safe.statusCode).toBe(500);
  });

  it('keeps stack frames but not the message line that carried the parameters', () => {
    const safe = toLogSafeError(failedInsert());

    expect(safe.stackFrames).toContain('at ');
    expect(safe.stackFrames).not.toContain(CUSTOMER_EMAIL);
  });

  it('describes strings and unknown values without throwing', () => {
    expect(toLogSafeError(`Failed query: select 1\nparams: ${CUSTOMER_EMAIL}`).message).toBe('Failed query: select 1');
    expect(toLogSafeError({ email: CUSTOMER_EMAIL })).toEqual({ name: 'UnknownError', message: 'object' });
    expect(toLogSafeError(undefined)).toEqual({ name: 'UnknownError', message: 'undefined' });
  });
});
