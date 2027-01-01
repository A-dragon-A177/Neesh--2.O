import { Request, Response } from 'express';
import { SparkInviteError, SparkInvitePassService } from '../services/SparkInvitePassService';

export class SparkInvitePassController {
  public static async getStatus(req: Request, res: Response): Promise<void> {
    try {
      const founderId = req.user?.id;
      if (!founderId) {
        res.status(401).json({ error: 'Authentication required' });
        return;
      }
      const status = await SparkInvitePassService.getInviteStatus(req.params.id, founderId);
      res.status(200).json(status);
    } catch (err: any) {
      if (err instanceof SparkInviteError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: err?.message || 'Failed to load invite status' });
    }
  }

  public static async listExplorers(req: Request, res: Response): Promise<void> {
    try {
      const founderId = req.user?.id;
      if (!founderId) {
        res.status(401).json({ error: 'Authentication required' });
        return;
      }
      const search = typeof req.query.q === 'string' ? req.query.q : '';
      const explorers = await SparkInvitePassService.listInvitableExplorers(
        req.params.id,
        founderId,
        search
      );
      res.status(200).json({ explorers });
    } catch (err: any) {
      if (err instanceof SparkInviteError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: err?.message || 'Failed to list Explorers' });
    }
  }

  public static async purchasePass(req: Request, res: Response): Promise<void> {
    try {
      const founderId = req.user?.id;
      if (!founderId) {
        res.status(401).json({ error: 'Authentication required' });
        return;
      }
      const amountDollars = req.body?.amountDollars ?? req.body?.dollars ?? req.body?.days;
      const result = await SparkInvitePassService.purchasePass(
        req.params.id,
        founderId,
        amountDollars
      );
      res.status(201).json(result);
    } catch (err: any) {
      if (err instanceof SparkInviteError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: err?.message || 'Failed to unlock invite pass' });
    }
  }

  public static async sendInvite(req: Request, res: Response): Promise<void> {
    try {
      const founderId = req.user?.id;
      if (!founderId) {
        res.status(401).json({ error: 'Authentication required' });
        return;
      }
      const explorerId = String(req.body?.explorerId || req.body?.explorer_id || '').trim();
      const message = typeof req.body?.message === 'string' ? req.body.message : undefined;
      const status = await SparkInvitePassService.sendInvite(
        req.params.id,
        founderId,
        explorerId,
        message
      );
      res.status(201).json({ success: true, status });
    } catch (err: any) {
      if (err instanceof SparkInviteError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: err?.message || 'Failed to send invitation' });
    }
  }

  public static async listActivePasses(req: Request, res: Response): Promise<void> {
    try {
      const founderId = req.user?.id;
      if (!founderId) {
        res.status(401).json({ error: 'Authentication required' });
        return;
      }
      const data = await SparkInvitePassService.listActivePassesForFounder(founderId);
      res.status(200).json(data);
    } catch (err: any) {
      if (err instanceof SparkInviteError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: err?.message || 'Failed to load active Spark passes' });
    }
  }
}
