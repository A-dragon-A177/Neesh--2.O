import { Request, Response } from 'express';
import '../middleware/supabaseAuth';
import '../middleware/adminTokenAuth';
import { HuddleError } from '../services/HuddleService';
import { HuddleAdminService } from '../services/HuddleAdminService';
import { FounderTrustService } from '../services/FounderTrustService';
import { Stage3GradeEvaluationService } from '../services/Stage3GradeEvaluationService';
import { supabase } from '../config/supabase';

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
      const result = await FounderTrustService.recordManualCheck(req.params.founderId, adminId, req.body || {});
      res.status(200).json(result);
    } catch (err: any) {
      sendAdminError(err, res, 'recordFounderTrustCheck');
    }
  }

  public static async decideFounderTrust(req: Request, res: Response): Promise<void> {
    try {
      const adminId = req.user?.id || req.adminUser?.adminId || 'admin';
      const result = await FounderTrustService.decideTrustStatus(req.params.founderId, adminId, req.body || {});
      res.status(200).json(result);
    } catch (err: any) {
      sendAdminError(err, res, 'decideFounderTrust');
    }
  }

  public static async grantSeniorLane(req: Request, res: Response): Promise<void> {
    try {
      const adminId = req.user?.id || req.adminUser?.adminId || 'admin';
      const { role, company, linkedinCheckedAt, workEmailCheckedAt } = req.body || {};
      const granted = await Stage3GradeEvaluationService.grantSeniorLane({
        explorerId: req.params.explorerId,
        role,
        company,
        linkedinCheckedAt,
        workEmailCheckedAt,
        adminUserId: adminId,
      });
      res.status(201).json({ seniorLane: granted });
    } catch (err: any) {
      const msg = err.message || 'Failed granting senior lane';
      const status = msg.includes('SENIOR_LANE_LIMIT_REACHED') ? 409 : 400;
      res.status(status).json({ error: msg });
    }
  }

  public static async listSeniorLane(_req: Request, res: Response): Promise<void> {
    try {
      const result = await Stage3GradeEvaluationService.listSeniorLaneGrants();
      res.status(200).json(result);
    } catch (err: any) {
      sendAdminError(err, res, 'listSeniorLane');
    }
  }

  public static async listWarningAlerts(_req: Request, res: Response): Promise<void> {
    try {
      const alerts = await Stage3GradeEvaluationService.listWarningEmailAlerts();
      res.status(200).json({ alerts });
    } catch (err: any) {
      sendAdminError(err, res, 'listWarningAlerts');
    }
  }

  public static async listPendingThreats(_req: Request, res: Response): Promise<void> {
    try {
      const { data, error } = await supabase
        .from('rating_threat_reports')
        .select('*, explorer_profiles(username, display_name, pioneer_grade)')
        .eq('status', 'PENDING')
        .order('created_at', { ascending: true });
      if (error) throw new Error(error.message);
      res.status(200).json({ threats: data || [] });
    } catch (err: any) {
      sendAdminError(err, res, 'listPendingThreats');
    }
  }

  public static async decideThreat(req: Request, res: Response): Promise<void> {
    try {
      const adminId = req.user?.id || req.adminUser?.adminId || 'admin';
      const decision = String(req.body?.decision || '').toUpperCase();
      if (decision !== 'UPHELD' && decision !== 'DISMISSED') {
        res.status(400).json({ error: 'decision must be UPHELD or DISMISSED' });
        return;
      }
      const updated = await Stage3GradeEvaluationService.decideThreat(
        req.params.reportId,
        decision,
        adminId,
        req.body?.note
      );
      res.status(200).json({ report: updated });
    } catch (err: any) {
      res.status(400).json({ error: err.message || 'Failed deciding threat report' });
    }
  }
}
