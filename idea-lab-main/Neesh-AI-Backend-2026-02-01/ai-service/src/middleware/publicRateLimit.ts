import { Request, Response, NextFunction } from 'express';
import { createRateLimiter } from './authRateLimit';

/**
 * Part 1 Item 3:
 * Separate rate limiters with trusted IP resolution:
 * Uses `req.ip` (which Express only populates from X-Forwarded-For when `trust proxy`
 * is explicitly enabled for our own proxy). Never trusts raw `x-forwarded-for` headers blindly.
 */

// Public read endpoints (Sparks feed, Spotlights, Reels): 120 requests/min per IP
export const publicReadRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  maxRequests: 120,
  limiterName: 'PublicReadRateLimit',
  errorMessage: 'Too many requests from this IP. Please try again in a minute.',
});

// Keep backwards-compatible export name pointed at publicReadRateLimiter (120/min)
export const publicRateLimiter: (req: Request, res: Response, next: NextFunction) => any =
  publicReadRateLimiter;

// Public & authenticated Spotlight chatbot endpoints: 10 requests/min per IP
export const chatbotRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  maxRequests: 10,
  limiterName: 'ChatbotRateLimit',
  errorMessage: 'Too many chatbot questions. Please wait a minute before asking again.',
});

// Search endpoint: 10 requests/min per IP
export const searchRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  maxRequests: 30,
  limiterName: 'SearchRateLimit',
  errorMessage: 'Too many search queries. Please wait a minute before searching again.',
});

export const searchAnswerRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  maxRequests: 30,
  limiterName: 'SearchAnswerRateLimit',
});

// AI character Huddles share one small free quota, so one visitor cannot use it all: 40 a day per IP
export const aiCharacterDailyLimiter = createRateLimiter({
  windowMs: 24 * 60 * 60 * 1000,
  maxRequests: 40,
  limiterName: 'AiCharacterDailyLimit',
  errorMessage: 'You have used the AI replies for today. Please come back tomorrow.',
});
