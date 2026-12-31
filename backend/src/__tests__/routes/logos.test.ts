import { describe, it, expect, beforeAll, afterEach, afterAll } from 'bun:test';
import request from 'supertest';
import jwt from 'jsonwebtoken';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret';

import { app } from '../testApp';
import { prisma } from '../../lib/prisma';

const stamp = Date.now();
const USER_ID = `logos-user-${stamp}`;
const OTHER_USER_ID = `logos-other-${stamp}`;

const authHeader = (userId = USER_ID) =>
  `Bearer ${jwt.sign({ userId }, process.env.JWT_SECRET!)}`;

const cleanup = async () => {
  const userIds = [USER_ID, OTHER_USER_ID];
  await prisma.merchantLogo.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.plaidItem.deleteMany({ where: { userId: { in: userIds } } });
};

describe('GET /api/logos', () => {
  beforeAll(async () => {
    await cleanup();
    await prisma.user.deleteMany({ where: { id: { in: [USER_ID, OTHER_USER_ID] } } });
    await prisma.user.createMany({
      data: [
        { id: USER_ID, email: `logos-${stamp}@example.com`, fullName: 'Logo User', passwordHash: 'hash' },
        { id: OTHER_USER_ID, email: `logos-other-${stamp}@example.com`, fullName: 'Other User', passwordHash: 'hash' },
      ],
    });
  });

  afterEach(async () => {
    await cleanup();
  });

  afterAll(async () => {
    await cleanup();
    await prisma.user.deleteMany({ where: { id: { in: [USER_ID, OTHER_USER_ID] } } });
    await prisma.$disconnect();
  });

  it('requires authentication', async () => {
    const response = await request(app).get('/api/logos');
    expect(response.status).toBe(401);
  });

  it('returns only the logged-in user logos and omits null or empty bank logos', async () => {
    await prisma.merchantLogo.createMany({
      data: [
        { userId: USER_ID, name: 'Netflix', url: 'https://cdn.example.com/netflix.png' },
        { userId: USER_ID, name: 'Spotify', url: 'https://cdn.example.com/spotify.png' },
        { userId: OTHER_USER_ID, name: 'Secret Shop', url: 'https://cdn.example.com/secret.png' },
      ],
    });

    await prisma.plaidItem.createMany({
      data: [
        {
          userId: USER_ID,
          accessToken: `access-a-${stamp}`,
          itemId: `item-a-${stamp}`,
          institutionId: `ins_a_${stamp}`,
          institutionName: 'First Harbor',
          institutionLogo: 'iVBORw0KGgo=',
        },
        {
          userId: USER_ID,
          accessToken: `access-b-${stamp}`,
          itemId: `item-b-${stamp}`,
          institutionId: `ins_b_${stamp}`,
          institutionName: 'No Logo Bank',
          institutionLogo: '',
        },
        {
          userId: USER_ID,
          accessToken: `access-c-${stamp}`,
          itemId: `item-c-${stamp}`,
          institutionId: `ins_c_${stamp}`,
          institutionName: 'Pending Bank',
          institutionLogo: null,
        },
        {
          userId: OTHER_USER_ID,
          accessToken: `access-other-${stamp}`,
          itemId: `item-other-${stamp}`,
          institutionId: `ins_other_${stamp}`,
          institutionName: 'Other Bank',
          institutionLogo: 'OTHerBase64=',
        },
      ],
    });

    const response = await request(app)
      .get('/api/logos')
      .set('Authorization', authHeader());

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      merchants: {
        Netflix: 'https://cdn.example.com/netflix.png',
        Spotify: 'https://cdn.example.com/spotify.png',
      },
      institutions: {
        'First Harbor': 'data:image/png;base64,iVBORw0KGgo=',
      },
    });
  });

  it('invalidates the cached response when logos change', async () => {
    const first = await request(app)
      .get('/api/logos')
      .set('Authorization', authHeader());
    expect(first.status).toBe(200);
    expect(first.body).toEqual({ merchants: {}, institutions: {} });

    await prisma.merchantLogo.create({
      data: { userId: USER_ID, name: 'Target', url: 'https://cdn.example.com/target.png' },
    });

    const second = await request(app)
      .get('/api/logos')
      .set('Authorization', authHeader());
    expect(second.status).toBe(200);
    expect(second.body.merchants).toEqual({ Target: 'https://cdn.example.com/target.png' });
  });
});
