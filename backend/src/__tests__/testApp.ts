// supertest speaks Node's request/response; the app speaks fetch. This is the adapter between them.
import { getRequestListener } from '@hono/node-server';
import { app as hono } from '../index';

export const app = getRequestListener(hono.fetch);
