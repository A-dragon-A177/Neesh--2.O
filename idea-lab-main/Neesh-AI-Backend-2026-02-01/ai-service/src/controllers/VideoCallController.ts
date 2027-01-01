import { Request, Response } from 'express';
import '../middleware/supabaseAuth';
import { HuddleError } from '../services/HuddleService';
import { VideoCallService, isVideoCallsEnabled } from '../services/VideoCallService';

const handle = (run: (req: Request, userId: string) => Promise<unknown>, alwaysOn = false) => async (req: Request, res: Response) => {
  try {
    if (!req.user?.id) return void res.status(401).json({ error: 'Unauthorized', message: 'Authentication required.' });
    if (!alwaysOn && !isVideoCallsEnabled()) return void res.status(404).json({ error: 'NotFound', message: 'Video calls are not available.' });
    res.json(await run(req, req.user.id));
  } catch (err: any) {
    if (err instanceof HuddleError) return void res.status(err.statusCode).json({ error: err.code, message: err.message });
    console.error('[VideoCallController]', err?.message || err);
    res.status(500).json({ error: 'InternalServerError', message: 'The call did not work. Please try again.' });
  }
};

export const VideoCallController = {
  status: handle((_req, userId) => VideoCallService.status(userId), true),
  start: handle((req, userId) => VideoCallService.start(req.params.id, userId)),
  accept: handle((req, userId) => VideoCallService.accept(req.params.id, userId)),
  decline: handle((req, userId) => VideoCallService.decline(req.params.id, userId)),
  end: handle((req, userId) => VideoCallService.end(req.params.id, userId)),
  beat: handle((req, userId) => VideoCallService.beat(req.params.id, userId, req.body?.relayed === true)),
};
