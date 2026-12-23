import { Request, Response } from 'express';
import '../middleware/supabaseAuth';
import { HuddleError } from '../services/HuddleService';
import { HuddleOfferService } from '../services/HuddleOfferService';
import { HuddlePaymentService } from '../services/HuddlePaymentService';
import { HuddleChatService } from '../services/HuddleChatService';
import { HuddleCompletionService } from '../services/HuddleCompletionService';
import { ExplorerCardService } from '../services/ExplorerCardService';

function sendHuddleError(err: any, res: Response, context: string): void {
  if (err instanceof HuddleError) {
    res.status(err.statusCode).json({
      error: err.code,
      message: err.message,
      ...(err.details || {}),
    });
    return;
  }
  console.error(`[HuddleController] ${context} error:`, err);
  res.status(500).json({
    error: 'InternalServerError',
    message: 'Failed to process Huddle request.',
  });
}

export class HuddleController {
  public static async create(req: Request, res: Response): Promise<void> {
    try {
      const userId = req.user?.id;
      if (!userId) {
        res.status(401).json({ error: 'Unauthorized', message: 'Authentication required.' });
        return;
      }
      const result = await HuddleOfferService.createHuddle(userId, req.body || {});
      res.status(201).json(result);
    } catch (err: any) {
      sendHuddleError(err, res, 'create');
    }
  }

  public static async counter(req: Request, res: Response): Promise<void> {
    try {
      const userId = req.user?.id;
      if (!userId) {
        res.status(401).json({ error: 'Unauthorized', message: 'Authentication required.' });
        return;
      }
      const result = await HuddleOfferService.counterOffer(req.params.id, userId, req.body || {});
      res.status(201).json(result);
    } catch (err: any) {
      sendHuddleError(err, res, 'counter');
    }
  }

  public static async accept(req: Request, res: Response): Promise<void> {
    try {
      const userId = req.user?.id;
      if (!userId) {
        res.status(401).json({ error: 'Unauthorized', message: 'Authentication required.' });
        return;
      }
      const result = await HuddleOfferService.acceptOffer(req.params.id, userId);
      res.status(200).json(result);
    } catch (err: any) {
      sendHuddleError(err, res, 'accept');
    }
  }

  public static async decline(req: Request, res: Response): Promise<void> {
    try {
      const userId = req.user?.id;
      if (!userId) {
        res.status(401).json({ error: 'Unauthorized', message: 'Authentication required.' });
        return;
      }
      const result = await HuddleOfferService.declineOffer(req.params.id, userId);
      res.status(200).json(result);
    } catch (err: any) {
      sendHuddleError(err, res, 'decline');
    }
  }

  public static async getById(req: Request, res: Response): Promise<void> {
    try {
      const userId = req.user?.id;
      if (!userId) {
        res.status(401).json({ error: 'Unauthorized', message: 'Authentication required.' });
        return;
      }
      const result = await HuddleOfferService.getHuddleDetails(req.params.id, userId);
      res.status(200).json(result);
    } catch (err: any) {
      sendHuddleError(err, res, 'getById');
    }
  }

  public static async list(req: Request, res: Response): Promise<void> {
    try {
      const userId = req.user?.id;
      if (!userId) {
        res.status(401).json({ error: 'Unauthorized', message: 'Authentication required.' });
        return;
      }
      const asParam = String(req.query.as || 'founder').toLowerCase();
      const asRole: 'founder' | 'explorer' = asParam === 'explorer' ? 'explorer' : 'founder';
      const tab = typeof req.query.tab === 'string' ? req.query.tab : undefined;
      const huddles = await HuddleOfferService.listHuddles(userId, asRole, tab);
      res.status(200).json({ huddles });
    } catch (err: any) {
      sendHuddleError(err, res, 'list');
    }
  }

  public static async pay(req: Request, res: Response): Promise<void> {
    try {
      const userId = req.user?.id;
      if (!userId) {
        res.status(401).json({ error: 'Unauthorized', message: 'Authentication required.' });
        return;
      }
      const result = await HuddlePaymentService.initiatePayment(req.params.id, userId, {
        email: req.user?.email,
        phone: typeof req.body?.phone === 'string' ? req.body.phone : undefined,
      });
      res.status(200).json(result);
    } catch (err: any) {
      sendHuddleError(err, res, 'pay');
    }
  }

  public static async sendMessage(req: Request, res: Response): Promise<void> {
    try {
      const userId = req.user?.id;
      if (!userId) {
        res.status(401).json({ error: 'Unauthorized', message: 'Authentication required.' });
        return;
      }
      const result = await HuddleChatService.sendMessage(
        req.params.id,
        userId,
        req.body?.body
      );
      res.status(201).json(result);
    } catch (err: any) {
      sendHuddleError(err, res, 'sendMessage');
    }
  }

  public static async listMessages(req: Request, res: Response): Promise<void> {
    try {
      const userId = req.user?.id;
      if (!userId) {
        res.status(401).json({ error: 'Unauthorized', message: 'Authentication required.' });
        return;
      }
      const before = typeof req.query.before === 'string' ? req.query.before : undefined;
      const limit = req.query.limit ? Number(req.query.limit) : undefined;
      const result = await HuddleChatService.listMessages(req.params.id, userId, { before, limit });
      res.status(200).json(result);
    } catch (err: any) {
      sendHuddleError(err, res, 'listMessages');
    }
  }

  public static async submitNote(req: Request, res: Response): Promise<void> {
    try {
      const userId = req.user?.id;
      if (!userId) {
        res.status(401).json({ error: 'Unauthorized', message: 'Authentication required.' });
        return;
      }
      const huddle = await HuddleChatService.submitNote(req.params.id, userId, req.body || {});
      res.status(200).json({ huddle });
    } catch (err: any) {
      sendHuddleError(err, res, 'submitNote');
    }
  }

  public static async acceptNote(req: Request, res: Response): Promise<void> {
    try {
      const userId = req.user?.id;
      if (!userId) {
        res.status(401).json({ error: 'Unauthorized', message: 'Authentication required.' });
        return;
      }
      const huddle = await HuddleChatService.acceptNote(req.params.id, userId);
      res.status(200).json({ huddle });
    } catch (err: any) {
      sendHuddleError(err, res, 'acceptNote');
    }
  }

  public static async rejectNote(req: Request, res: Response): Promise<void> {
    try {
      const userId = req.user?.id;
      if (!userId) {
        res.status(401).json({ error: 'Unauthorized', message: 'Authentication required.' });
        return;
      }
      const huddle = await HuddleChatService.rejectNote(req.params.id, userId, req.body || {});
      res.status(200).json({ huddle });
    } catch (err: any) {
      sendHuddleError(err, res, 'rejectNote');
    }
  }

  public static async submitReview(req: Request, res: Response): Promise<void> {
    try {
      const userId = req.user?.id;
      if (!userId) {
        res.status(401).json({ error: 'Unauthorized', message: 'Authentication required.' });
        return;
      }
      const huddle = await HuddleCompletionService.submitReview(req.params.id, userId, req.body || {});
      res.status(200).json({ huddle });
    } catch (err: any) {
      sendHuddleError(err, res, 'submitReview');
    }
  }

  public static async updateShowcaseConsent(req: Request, res: Response): Promise<void> {
    try {
      const userId = req.user?.id;
      if (!userId) {
        res.status(401).json({ error: 'Unauthorized', message: 'Authentication required.' });
        return;
      }
      const result = await HuddleCompletionService.updateShowcaseConsent(
        req.params.id,
        userId,
        req.body || {}
      );
      res.status(200).json(result);
    } catch (err: any) {
      sendHuddleError(err, res, 'updateShowcaseConsent');
    }
  }

  public static async pinShowcase(req: Request, res: Response): Promise<void> {
    try {
      const userId = req.user?.id;
      if (!userId) {
        res.status(401).json({ error: 'Unauthorized', message: 'Authentication required.' });
        return;
      }
      const consent = await HuddleCompletionService.setShowcasePin(
        req.params.huddleId,
        userId,
        req.body || {}
      );
      res.status(200).json({ consent });
    } catch (err: any) {
      sendHuddleError(err, res, 'pinShowcase');
    }
  }

  public static async getExplorerHuddleCard(req: Request, res: Response): Promise<void> {
    try {
      const sparkId = typeof req.query.sparkId === 'string' ? req.query.sparkId : undefined;
      const card = await ExplorerCardService.getHuddleCard(req.params.id, sparkId);
      res.status(200).json(card);
    } catch (err: any) {
      sendHuddleError(err, res, 'getExplorerHuddleCard');
    }
  }
}
