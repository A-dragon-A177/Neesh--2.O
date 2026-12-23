import { Request, Response } from 'express';
import '../middleware/supabaseAuth';
import {
  HuddleSettingsError,
  HuddleSettingsService,
} from '../services/HuddleSettingsService';

function handleControllerError(err: any, res: Response, context: string): void {
  if (err instanceof HuddleSettingsError) {
    res.status(err.statusCode).json({
      error: err.code,
      message: err.message,
    });
    return;
  }
  console.error(`[HuddleSettingsController] ${context} error:`, err);
  res.status(500).json({
    error: 'InternalServerError',
    message: 'Failed to process explorer huddle settings.',
  });
}

export class HuddleSettingsController {
  public static async getSettings(req: Request, res: Response): Promise<void> {
    try {
      const userId = req.user?.id;
      if (!userId) {
        res.status(401).json({ error: 'Unauthorized', message: 'Authentication required.' });
        return;
      }
      const settings = await HuddleSettingsService.getSettings(userId);
      res.status(200).json(settings);
    } catch (err: any) {
      handleControllerError(err, res, 'getSettings');
    }
  }

  public static async updateSettings(req: Request, res: Response): Promise<void> {
    try {
      const userId = req.user?.id;
      if (!userId) {
        res.status(401).json({ error: 'Unauthorized', message: 'Authentication required.' });
        return;
      }
      const settings = await HuddleSettingsService.updateSettings(userId, req.body || {});
      res.status(200).json(settings);
    } catch (err: any) {
      handleControllerError(err, res, 'updateSettings');
    }
  }

  public static async updatePrices(req: Request, res: Response): Promise<void> {
    try {
      const userId = req.user?.id;
      if (!userId) {
        res.status(401).json({ error: 'Unauthorized', message: 'Authentication required.' });
        return;
      }
      const rawPrices = Array.isArray(req.body) ? req.body : req.body?.prices;
      const prices = await HuddleSettingsService.updatePrices(userId, rawPrices);
      res.status(200).json({ prices });
    } catch (err: any) {
      handleControllerError(err, res, 'updatePrices');
    }
  }

  public static async updateAvailability(req: Request, res: Response): Promise<void> {
    try {
      const userId = req.user?.id;
      if (!userId) {
        res.status(401).json({ error: 'Unauthorized', message: 'Authentication required.' });
        return;
      }
      const rawWindows = Array.isArray(req.body) ? req.body : req.body?.availability || req.body?.windows;
      const availability = await HuddleSettingsService.updateAvailability(userId, rawWindows);
      res.status(200).json({ availability });
    } catch (err: any) {
      handleControllerError(err, res, 'updateAvailability');
    }
  }

  public static async updateRole(req: Request, res: Response): Promise<void> {
    try {
      const userId = req.user?.id;
      if (!userId) {
        res.status(401).json({ error: 'Unauthorized', message: 'Authentication required.' });
        return;
      }
      const role = await HuddleSettingsService.updateRole(userId, req.body || {});
      res.status(200).json({ role });
    } catch (err: any) {
      handleControllerError(err, res, 'updateRole');
    }
  }

  public static async submitPan(req: Request, res: Response): Promise<void> {
    try {
      const userId = req.user?.id;
      if (!userId) {
        res.status(401).json({ error: 'Unauthorized', message: 'Authentication required.' });
        return;
      }
      const result = await HuddleSettingsService.submitPan(userId, {
        pan: req.body?.pan,
        phone: req.body?.phone,
        email: req.user?.email,
        name: req.body?.name,
      });
      res.status(200).json(result);
    } catch (err: any) {
      handleControllerError(err, res, 'submitPan');
    }
  }

  public static async getPanStatus(req: Request, res: Response): Promise<void> {
    try {
      const userId = req.user?.id;
      if (!userId) {
        res.status(401).json({ error: 'Unauthorized', message: 'Authentication required.' });
        return;
      }
      const result = await HuddleSettingsService.recheckPanStatus(userId);
      res.status(200).json(result);
    } catch (err: any) {
      handleControllerError(err, res, 'getPanStatus');
    }
  }
}
