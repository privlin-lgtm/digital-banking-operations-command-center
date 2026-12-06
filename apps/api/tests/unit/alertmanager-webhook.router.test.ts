import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';

// tests/setup-env.ts sets ALERTMANAGER_WEBHOOK_SECRET to this value.
const SECRET = process.env.ALERTMANAGER_WEBHOOK_SECRET!;

const app = createApp();
const WEBHOOK = '/api/v1/internal/alerts/webhook';

const payload = {
  receiver: 'bankops-webhook',
  status: 'firing',
  alerts: [
    {
      status: 'firing',
      labels: { alertname: 'TestAlert', severity: 'warning' },
      annotations: { summary: 'test' },
      startsAt: '2026-12-06T00:00:00Z',
      endsAt: '0001-01-01T00:00:00Z',
    },
  ],
};

describe('Alertmanager webhook auth', () => {
  it('accepts the right bearer secret', async () => {
    const res = await request(app)
      .post(WEBHOOK)
      .set('Authorization', `Bearer ${SECRET}`)
      .send(payload);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ received: 1 });
  });

  it('rejects a wrong secret of the same length', async () => {
    const wrong = SECRET.slice(0, -1) + (SECRET.endsWith('x') ? 'y' : 'x');
    const res = await request(app)
      .post(WEBHOOK)
      .set('Authorization', `Bearer ${wrong}`)
      .send(payload);
    expect(res.status).toBe(401);
  });

  it('rejects a wrong secret of a different length without throwing', async () => {
    const res = await request(app)
      .post(WEBHOOK)
      .set('Authorization', `Bearer ${SECRET}extra`)
      .send(payload);
    expect(res.status).toBe(401);
  });

  it('rejects a missing header and a non-Bearer scheme', async () => {
    expect((await request(app).post(WEBHOOK).send(payload)).status).toBe(401);
    const basic = await request(app)
      .post(WEBHOOK)
      .set('Authorization', `Basic ${SECRET}`)
      .send(payload);
    expect(basic.status).toBe(401);
  });
});
