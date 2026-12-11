import type { NextFunction, Request, Response } from 'express';
import { UnauthorizedError } from '../../core/errors/AppError.js';
import type { DashboardService } from './dashboard.service.js';

/**
 * HTTP controller for /api/v1/dashboard endpoints.
 */
export class DashboardController {
  constructor(private readonly dashboardService: DashboardService) {}

  async getStats(req: Request, res: Response, _next: NextFunction): Promise<void> {
    const userId = req.user?.id;
    if (!userId) {
      throw new UnauthorizedError('Authentication required.');
    }
    const stats = await this.dashboardService.getStats(userId);
    res.json({
      success: true,
      data: stats,
      timestamp: new Date().toISOString(),
    });
  }

  async getActivity(req: Request, res: Response, _next: NextFunction): Promise<void> {
    const userId = req.user?.id;
    if (!userId) {
      throw new UnauthorizedError('Authentication required.');
    }
    const activity = await this.dashboardService.getActivity(userId);
    res.json({
      success: true,
      data: activity,
      timestamp: new Date().toISOString(),
    });
  }

  async getRagAnalytics(req: Request, res: Response, _next: NextFunction): Promise<void> {
    const userId = req.user?.id;
    if (!userId) {
      throw new UnauthorizedError('Authentication required.');
    }
    const analytics = await this.dashboardService.getRagAnalytics(userId);
    res.json({
      success: true,
      data: analytics,
      timestamp: new Date().toISOString(),
    });
  }
}
