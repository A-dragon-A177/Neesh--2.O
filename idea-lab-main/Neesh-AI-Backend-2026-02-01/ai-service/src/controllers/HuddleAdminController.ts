import { Request, Response } from 'express';
import '../middleware/supabaseAuth';
import '../middleware/adminTokenAuth';
import { HuddleError } from '../services/HuddleService';
import { HuddleAdminService } from '../services/HuddleAdminService';
import { FounderTrustService } from '../services/FounderTrustService';

function sendAdminError(err: any, res: Response, context: string): void {
  if (err instanceof HuddleError) {
    res.status(err.statusCode).json({
      error: err.code,
      message: err.message,
      ...(err.details || {}),
    });
    return;
  }
  console.error(`[HuddleAdminController] ${context} error:`, err);
  res.status(500).json({ error: 'InternalServerError', message: 'Admin operation failed.' });
}

export class HuddleAdminController {
  public static async listDisputes(_req: Request, res: Response): Promise<void> {
    try {
      const disputes = await HuddleAdminService.listDisputes();
      res.status(200).json({ disputes });
    } catch (err: any) {
      sendAdminError(err, res, 'listDisputes');
    }
  }

  public static async resolveDispute(req: Request, res: Response): Promise<void> {
    try {
      const adminId = req.user?.id || req.adminUser?.adminId || '';
      const huddle = await HuddleAdminService.resolveDispute(req.params.id, adminId, req.body || {});
      res.status(200).json({ huddle });
    } catch (err: any) {
      sendAdminError(err, res, 'resolveDispute');
    }
  }

  public static async listPendingRoles(_req: Request, res: Response): Promise<void> {
    try {
      const pending = await HuddleAdminService.listPendingRoles();
      res.status(200).json({ pending });
    } catch (err: any) {
      sendAdminError(err, res, 'listPendingRoles');
    }
  }

  public static async decideRole(req: Request, res: Response): Promise<void> {
    try {
      const adminId = req.user?.id || req.adminUser?.adminId || '';
      const result = await HuddleAdminService.decideRoleVerification(
        req.params.explorerId,
        adminId,
        req.body || {}
      );
      res.status(200).json(result);
    } catch (err: any) {
      sendAdminError(err, res, 'decideRole');
    }
  }

  public static async getFlags(_req: Request, res: Response): Promise<void> {
    try {
      const flags = await HuddleAdminService.getFraudFlags();
      res.status(200).json(flags);
    } catch (err: any) {
      sendAdminError(err, res, 'getFlags');
    }
  }

  public static async listFounderTrust(req: Request, res: Response): Promise<void> {
    try {
      const statusFilter = typeof req.query.status === 'string' ? req.query.status : undefined;
      const founders = await FounderTrustService.listFoundersForAdmin(statusFilter);
      res.status(200).json({ founders });
    } catch (err: any) {
      sendAdminError(err, res, 'listFounderTrust');
    }
  }

  public static async recordFounderTrustCheck(req: Request, res: Response): Promise<void> {
    try {
      const adminId = req.user?.id || req.adminUser?.adminId || 'admin';
      const row = await FounderTrustService.recordManualCheck(req.params.founderId, adminId, req.body || {});
      res.status(200).json({ founderTrust: row });
    } catch (err: any) {
      sendAdminError(err, res, 'recordFounderTrustCheck');
    }
  }

  public static async decideFounderTrust(req: Request, res: Response): Promise<void> {
    try {
      const adminId = req.user?.id || req.adminUser?.adminId || 'admin';
      const row = await FounderTrustService.decideTrustStatus(req.params.founderId, adminId, req.body || {});
      res.status(200).json({ founderTrust: row });
    } catch (err: any) {
      sendAdminError(err, res, 'decideFounderTrust');
    }
  }
}
