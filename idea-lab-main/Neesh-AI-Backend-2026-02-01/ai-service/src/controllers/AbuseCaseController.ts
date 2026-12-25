import { Request, Response } from 'express';
import '../middleware/supabaseAuth';
import '../middleware/adminTokenAuth';
import { HuddleError } from '../services/HuddleService';
import { AbuseCaseService } from '../services/AbuseCaseService';
import { HuddleRefundRetryService } from '../services/HuddleRefundRetryService';

function sendError(err: any, res: Response, context: string): void {
  if (err instanceof HuddleError) {
    res.status(err.statusCode).json({
      error: err.code,
      message: err.message,
      ...(err.details || {}),
    });
    return;
  }
  console.error(`[AbuseCaseController] ${context} error:`, err);
  res.status(500).json({ error: 'InternalServerError', message: 'Operation failed.' });
}

export class AbuseCaseController {
  public static async openAndApply(req: Request, res: Response): Promise<void> {
    try {
      const adminId = req.user?.id || req.adminUser?.adminId || 'admin';
      const result = await AbuseCaseService.openAndApply({
        userId: String(req.body?.userId || ''),
        subjectRole: req.body?.subjectRole,
        type: req.body?.type || 'OTHER',
        evidence: req.body?.evidence,
        removedTapIds: req.body?.removedTapIds,
        removedHuddleIds: req.body?.removedHuddleIds,
        removedInteractionIds: req.body?.removedInteractionIds,
        applyNow: req.body?.applyNow === true,
        adminId,
        note: req.body?.note,
      });
      res.status(201).json(result);
    } catch (err: any) {
      sendError(err, res, 'openAndApply');
    }
  }

  public static async decideCase(req: Request, res: Response): Promise<void> {
    try {
      const adminId = req.user?.id || req.adminUser?.adminId || 'admin';
      const result = await AbuseCaseService.decideCase(
        req.params.id,
        adminId,
        req.body?.note
      );
      res.status(200).json(result);
    } catch (err: any) {
      sendError(err, res, 'decideCase');
    }
  }

  public static async decideAppeal(req: Request, res: Response): Promise<void> {
    try {
      const adminId = req.user?.id || req.adminUser?.adminId || 'admin';
      const result = await AbuseCaseService.decideAppeal(req.params.id, adminId, {
        decision: req.body?.decision === 'REVERSE' ? 'REVERSE' : 'UPHOLD',
        note: req.body?.note,
      });
      res.status(200).json(result);
    } catch (err: any) {
      sendError(err, res, 'decideAppeal');
    }
  }

  public static async createAndDecideComplaint(req: Request, res: Response): Promise<void> {
    try {
      const adminId = req.user?.id || req.adminUser?.adminId || 'admin';
      const result = await AbuseCaseService.createAndDecideComplaint({
        founderId: String(req.body?.founderId || ''),
        explorerId: String(req.body?.explorerId || ''),
        huddleId: req.body?.huddleId,
        summary: String(req.body?.summary || ''),
        decision: req.body?.decision === 'DISMISSED' ? 'DISMISSED' : 'UPHELD',
        adminId,
        note: req.body?.note,
      });
      res.status(201).json(result);
    } catch (err: any) {
      sendError(err, res, 'createAndDecideComplaint');
    }
  }

  public static async listMyCases(req: Request, res: Response): Promise<void> {
    try {
      const userId = req.user?.id;
      if (!userId) {
        res.status(401).json({ error: 'Unauthorized', message: 'Authentication required.' });
        return;
      }
      const cases = await AbuseCaseService.listUserCases(userId);
      res.status(200).json({ cases });
    } catch (err: any) {
      sendError(err, res, 'listMyCases');
    }
  }

  public static async getMyCase(req: Request, res: Response): Promise<void> {
    try {
      const userId = req.user?.id;
      if (!userId) {
        res.status(401).json({ error: 'Unauthorized', message: 'Authentication required.' });
        return;
      }
      const c = await AbuseCaseService.getUserCaseById(req.params.id, userId);
      res.status(200).json({ case: c });
    } catch (err: any) {
      sendError(err, res, 'getMyCase');
    }
  }

  public static async fileAppeal(req: Request, res: Response): Promise<void> {
    try {
      const userId = req.user?.id;
      if (!userId) {
        res.status(401).json({ error: 'Unauthorized', message: 'Authentication required.' });
        return;
      }
      const c = await AbuseCaseService.fileAppeal(
        req.params.id,
        userId,
        String(req.body?.appealText || '')
      );
      res.status(200).json({ case: c });
    } catch (err: any) {
      sendError(err, res, 'fileAppeal');
    }
  }

  public static async listPayoutReviews(_req: Request, res: Response): Promise<void> {
    try {
      const reviews = await AbuseCaseService.listPayoutReviews();
      res.status(200).json({ reviews });
    } catch (err: any) {
      sendError(err, res, 'listPayoutReviews');
    }
  }

  public static async decidePayoutReview(req: Request, res: Response): Promise<void> {
    try {
      const adminId = req.user?.id || req.adminUser?.adminId || 'admin';
      const result = await AbuseCaseService.decidePayoutReview(
        req.params.explorerId,
        adminId,
        { approve: req.body?.approve === true, reason: req.body?.reason }
      );
      res.status(200).json(result);
    } catch (err: any) {
      sendError(err, res, 'decidePayoutReview');
    }
  }

  public static async listRefundFailures(_req: Request, res: Response): Promise<void> {
    try {
      const failures = await HuddleRefundRetryService.listRefundFailures();
      res.status(200).json({ failures });
    } catch (err: any) {
      sendError(err, res, 'listRefundFailures');
    }
  }
}

