import type { NextFunction, Request, Response } from 'express';
import type { ChatSessionsQueryInput, RagFeedbackRequestInput } from '@documind/shared';
import { BaseController } from '../../core/controllers/BaseController.js';
import { UnauthorizedError } from '../../core/errors/AppError.js';
import type { RagAnalyticsService } from '../rag/ragAnalytics.service.js';
import type { ChatHistoryService } from './history.service.js';

/**
 * HTTP controller for user-scoped chat session listing, message retrieval, deletion, and feedback.
 */
export class HistoryController extends BaseController {
  constructor(
    private readonly historyService: ChatHistoryService,
    private readonly ragAnalyticsService?: Pick<RagAnalyticsService, 'setMessageFeedback'>
  ) {
    super();
  }

  async listSessions(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        throw new UnauthorizedError();
      }

      const query = (res.locals.validated?.query as ChatSessionsQueryInput | undefined) ?? {
        page: 1,
        limit: 20,
      };
      const result = await this.historyService.listSessions(req.user.id, query);
      this.handleSuccess(res, {
        sessions: result.items,
        pagination: result.pagination,
      });
    } catch (error) {
      this.handleError(error, next);
    }
  }

  async getSessionMessages(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        throw new UnauthorizedError();
      }

      const params = res.locals.validated?.params as { id: string } | undefined;
      const sessionId = params?.id ?? String(req.params.id);
      const items = await this.historyService.getSessionMessages(req.user.id, sessionId);

      this.handleSuccess(res, { items });
    } catch (error) {
      this.handleError(error, next);
    }
  }

  async deleteSession(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        throw new UnauthorizedError();
      }

      const params = res.locals.validated?.params as { id: string } | undefined;
      const sessionId = params?.id ?? String(req.params.id);
      await this.historyService.deleteSession(req.user.id, sessionId);

      this.handleSuccess(res, { deletedId: sessionId }, 'Chat session deleted.');
    } catch (error) {
      this.handleError(error, next);
    }
  }

  async setMessageFeedback(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        throw new UnauthorizedError();
      }

      if (!this.ragAnalyticsService) {
        throw new Error('RagAnalyticsService is not configured.');
      }

      const params = res.locals.validated?.params as { id: string } | undefined;
      const messageId = params?.id ?? String(req.params.id);
      const body = res.locals.validated?.body as RagFeedbackRequestInput | undefined;
      const feedback = body?.feedback ?? null;

      const result = await this.ragAnalyticsService.setMessageFeedback(
        req.user.id,
        messageId,
        feedback
      );

      this.handleSuccess(res, result);
    } catch (error) {
      this.handleError(error, next);
    }
  }
}
