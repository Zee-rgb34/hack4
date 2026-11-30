import type { Request, Response } from 'express';
import { serverApp } from '../server.ts';

export default async function handler(req: Request, res: Response): Promise<void> {
  const { app } = await serverApp;
  app(req, res);
}
