import { app, siteApp } from './app';
import { hc } from 'hono/client';

export type { InferRequestType, InferResponseType } from 'hono/client';
export type Client = ReturnType<typeof hc<typeof app>> & ReturnType<typeof hc<typeof siteApp>>;

export const hcWithType = (...args: Parameters<typeof hc>): Client => hc(...args) as unknown as Client;
