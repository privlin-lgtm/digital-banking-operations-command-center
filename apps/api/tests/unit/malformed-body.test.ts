import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app.js';
import { logger } from '../../src/config/logger.js';

const app = createApp();
const LOGIN = '/api/v1/auth/login';

describe('request bodies that cannot be read', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('answers malformed JSON with a 400, not a 500', async () => {
    const res = await request(app)
      .post(LOGIN)
      .set('Content-Type', 'application/json')
      .send('{"email":');

    expect(res.status).toBe(400);
    expect(res.body.error).toEqual({
      code: 'MALFORMED_BODY',
      message: 'Request body could not be parsed',
      requestId: expect.any(String),
    });
  });

  it('never echoes or logs the body, which may hold a password', async () => {
    const warn = vi.spyOn(logger, 'warn');
    const error = vi.spyOn(logger, 'error');

    const res = await request(app)
      .post(LOGIN)
      .set('Content-Type', 'application/json')
      .send('hunter2');

    expect(res.status).toBe(400);
    expect(res.text).not.toContain('hunter2');
    expect(warn).toHaveBeenCalledOnce();
    expect(JSON.stringify(warn.mock.calls)).not.toContain('hunter2');
    expect(error).not.toHaveBeenCalled();
  });

  it('answers a corrupt compressed body with a 400', async () => {
    const res = await request(app)
      .post(LOGIN)
      .set('Content-Type', 'application/json')
      .set('Content-Encoding', 'gzip')
      .send('{"a":1}');

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('MALFORMED_BODY');
  });

  it('answers a body over the size limit with a 413', async () => {
    const res = await request(app)
      .post(LOGIN)
      .send({ email: 'a'.repeat(1024 * 1024 + 1) });

    expect(res.status).toBe(413);
    expect(res.body.error.code).toBe('BODY_TOO_LARGE');
  });

  it('answers an unsupported encoding with a 415', async () => {
    const res = await request(app)
      .post(LOGIN)
      .set('Content-Type', 'application/json')
      .set('Content-Encoding', 'made-up')
      .send('{}');

    expect(res.status).toBe(415);
    expect(res.body.error.code).toBe('UNSUPPORTED_BODY');
  });

  it('still answers well-formed JSON with missing fields with a 422', async () => {
    const res = await request(app).post(LOGIN).send({});

    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});
