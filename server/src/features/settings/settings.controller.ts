import type { NextFunction, Request, Response } from 'express';
import type { TestConnectionInput, UpdateSettingsInput } from '@documind/shared';
import { UnauthorizedError } from '../../core/errors/AppError.js';
import type { SettingsService } from './settings.service.js';

/**
 * HTTP controller for /api/v1/settings endpoints.
 */
export class SettingsController {
  constructor(private readonly settingsService: SettingsService) {}

  async getSettings(req: Request, res: Response, _next: NextFunction): Promise<void> {
    const userId = req.user?.id;
    if (!userId) {
      throw new UnauthorizedError('Authentication required.');
    }
    const settings = await this.settingsService.getForUser(userId);
    res.json({
      success: true,
      data: settings,
      timestamp: new Date().toISOString(),
    });
  }

  async updateSettings(req: Request, res: Response, _next: NextFunction): Promise<void> {
    const userId = req.user?.id;
    if (!userId) {
      throw new UnauthorizedError('Authentication required.');
    }
    const input = req.body as UpdateSettingsInput;
    const updated = await this.settingsService.updateForUser(userId, input);
    res.json({
      success: true,
      data: updated,
      message: 'Settings updated',
      timestamp: new Date().toISOString(),
    });
  }

  async testConnection(req: Request, res: Response, _next: NextFunction): Promise<void> {
    const userId = req.user?.id;
    if (!userId) {
      throw new UnauthorizedError('Authentication required.');
    }
    const { provider } = req.body as TestConnectionInput;
    const result = await this.settingsService.testConnection(provider);
    res.json({
      success: true,
      data: result,
      timestamp: new Date().toISOString(),
    });
  }
}
