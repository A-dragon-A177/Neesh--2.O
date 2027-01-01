import { Request, Response } from 'express';
import '../middleware/supabaseAuth';
import { HelpedError, HelpedService } from '../services/HelpedService';

export class HelpedController {
  /**
   * POST /api/interactions/:id/helped
   */
  public static async tap(req: Request, res: Response): Promise<void> {
    try {
      const founderUserId = req.user?.id;
      if (!founderUserId) {
        res.status(401).json({ error: 'Unauthorized', message: 'Authentication required.' });
        return;
      }

      const interactionId = req.params.id;
      const changeNote = req.body?.changeNote ?? req.body?.change_note ?? '';
      const result = await HelpedService.tap(founderUserId, interactionId, changeNote);
      res.status(201).json({
        success: true,
        ...result,
      });
    } catch (err: any) {
      if (err instanceof HelpedError) {
        res.status(err.statusCode).json({
          error: err.code,
          message: err.message,
        });
        return;
      }
      console.error('[HelpedController] tap error:', err);
      res.status(500).json({ error: 'InternalServerError', message: 'Failed to record Helped tap.' });
    }
  }

  /**
   * DELETE /api/interactions/:id/helped
   */
  public static async undo(req: Request, res: Response): Promise<void> {
    try {
      const founderUserId = req.user?.id;
      if (!founderUserId) {
        res.status(401).json({ error: 'Unauthorized', message: 'Authentication required.' });
        return;
      }

      const interactionId = req.params.id;
      const result = await HelpedService.undo(founderUserId, interactionId);
      res.status(200).json({
        success: true,
        ...result,
      });
    } catch (err: any) {
      if (err instanceof HelpedError) {
        res.status(err.statusCode).json({
          error: err.code,
          message: err.message,
        });
        return;
      }
      console.error('[HelpedController] undo error:', err);
      res.status(500).json({ error: 'InternalServerError', message: 'Failed to undo Helped tap.' });
    }
  }
}
