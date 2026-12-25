import { Request, Response } from 'express';
import { getPool } from '../db/index.js';
import { sendResponse } from '../helpers/responseHelper.js';
import { API_MESSAGES } from '../constants/messages.js';

const pool = getPool();

export interface AntiSpoofingSettings {
  enabled: boolean;
  mode: 'adaptive' | 'strict';
  updated_by: number | null;
  updated_at: string;
}

const normalizeMode = (mode: any): 'adaptive' | 'strict' =>
  mode === 'strict' ? 'strict' : 'adaptive';

const getSettingsRow = async (): Promise<AntiSpoofingSettings> => {
  const result = await pool.query(
    'SELECT enabled, mode, updated_by, updated_at FROM anti_spoofing_settings WHERE id = 1'
  );
  const row = result.rows[0];
  return row
    ? {
        enabled: Boolean(row.enabled),
        mode: normalizeMode(row.mode),
        updated_by: row.updated_by || null,
        updated_at: row.updated_at,
      }
    : {
        enabled: false,
        mode: 'adaptive',
        updated_by: null,
        updated_at: new Date().toISOString(),
      };
};

export const AntiSpoofingSettingsService = {
  getSettings: getSettingsRow,

  updateSettings: async (
    enabled: boolean,
    mode: 'adaptive' | 'strict',
    changedBy?: number,
    changedByName?: string
  ): Promise<AntiSpoofingSettings> => {
    const normalizedMode = normalizeMode(mode);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await client.query(
        `INSERT INTO anti_spoofing_settings (id, enabled, mode, updated_by, updated_at)
         VALUES (1, $1, $2, $3, NOW())
         ON CONFLICT (id) DO UPDATE
         SET enabled = EXCLUDED.enabled,
             mode = EXCLUDED.mode,
             updated_by = EXCLUDED.updated_by,
             updated_at = NOW()
         RETURNING enabled, mode, updated_by, updated_at`,
        [Boolean(enabled), normalizedMode, changedBy || null]
      );
      await client.query(
        `INSERT INTO anti_spoofing_settings_audit
           (enabled, mode, changed_by, changed_by_name)
         VALUES ($1, $2, $3, $4)`,
        [Boolean(enabled), normalizedMode, changedBy || null, changedByName || null]
      );
      await client.query('COMMIT');
      const row = result.rows[0];
      return {
        enabled: Boolean(row.enabled),
        mode: normalizeMode(row.mode),
        updated_by: row.updated_by || null,
        updated_at: row.updated_at,
      };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  },

  toggleSettingsFromCamera: async (): Promise<AntiSpoofingSettings> => {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const current = await client.query(
        'SELECT enabled, mode FROM anti_spoofing_settings WHERE id = 1 FOR UPDATE'
      );
      const row = current.rows[0];
      const enabled = row ? !Boolean(row.enabled) : false;
      const mode = normalizeMode(row?.mode);
      const updated = await client.query(
        `INSERT INTO anti_spoofing_settings (id, enabled, mode, updated_by, updated_at)
         VALUES (1, $1, $2, NULL, NOW())
         ON CONFLICT (id) DO UPDATE
           SET enabled = EXCLUDED.enabled, updated_at = NOW()
         RETURNING enabled, mode, updated_by, updated_at`,
        [enabled, mode]
      );
      await client.query(
        `INSERT INTO anti_spoofing_settings_audit
           (enabled, mode, changed_by, changed_by_name)
         VALUES ($1, $2, NULL, $3)`,
        [enabled, mode, 'Camera window']
      );
      await client.query('COMMIT');
      const updatedRow = updated.rows[0];
      return {
        enabled: Boolean(updatedRow.enabled),
        mode: normalizeMode(updatedRow.mode),
        updated_by: updatedRow.updated_by || null,
        updated_at: updatedRow.updated_at,
      };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  },

  getRecentAudit: async (limit: number = 10) => {
    const result = await pool.query(
      `SELECT id, enabled, mode, changed_by, changed_by_name, changed_at
       FROM anti_spoofing_settings_audit
       ORDER BY changed_at DESC
       LIMIT $1`,
      [Math.min(Math.max(limit, 1), 50)]
    );
    return result.rows;
  },
};

export const getAntiSpoofingSettings = async (_req: Request, res: Response) => {
  try {
    const settings = await getSettingsRow();
    const audit = await AntiSpoofingSettingsService.getRecentAudit(5);
    return sendResponse(
      res,
      { status: 200, message: 'Anti-spoofing settings fetched successfully' },
      { ...settings, recent_changes: audit }
    );
  } catch (error) {
    console.error('Error fetching anti-spoofing settings:', error);
    return sendResponse(res, API_MESSAGES.GENERAL.INTERNAL_SERVER_ERROR);
  }
};

export const updateAntiSpoofingSettings = async (req: Request, res: Response) => {
  try {
    const { enabled, mode } = req.body || {};
    if (typeof enabled !== 'boolean') {
      return sendResponse(res, {
        status: 400,
        message: 'enabled must be a boolean',
      });
    }
    if (mode !== undefined && mode !== 'adaptive' && mode !== 'strict') {
      return sendResponse(res, {
        status: 400,
        message: 'mode must be adaptive or strict',
      });
    }

    const user = (req as any).user;
    const settings = await AntiSpoofingSettingsService.updateSettings(
      enabled,
      mode || 'adaptive',
      user?.userId,
      user?.email
    );
    const audit = await AntiSpoofingSettingsService.getRecentAudit(5);
    return sendResponse(
      res,
      { status: 200, message: 'Anti-spoofing settings updated successfully' },
      { ...settings, recent_changes: audit }
    );
  } catch (error) {
    console.error('Error updating anti-spoofing settings:', error);
    return sendResponse(res, API_MESSAGES.GENERAL.INTERNAL_SERVER_ERROR);
  }
};

export const toggleAntiSpoofingFromCamera = async (_req: Request, res: Response) => {
  try {
    const settings = await AntiSpoofingSettingsService.toggleSettingsFromCamera();
    console.log(`[Anti-Spoof] Camera button toggled anti-spoofing ${settings.enabled ? 'ON' : 'OFF'} (${settings.mode})`);
    return res.json({
      status: 200,
      message: 'Anti-spoofing toggled successfully',
      data: {
        enabled: settings.enabled,
        mode: settings.mode,
        updated_at: settings.updated_at,
      },
    });
  } catch (error) {
    console.error('Error toggling anti-spoofing from camera:', error);
    return res.status(500).json({ status: 500, message: 'Failed to toggle anti-spoofing' });
  }
};

/**
 * Lightweight polling endpoint for the local recognition worker.
 * Protected by X-Camera-Key on the route, not by a user JWT.
 */
export const getAntiSpoofingSettingsForCamera = async (_req: Request, res: Response) => {
  try {
    const settings = await getSettingsRow();
    return res.json({
      status: 200,
      data: {
        enabled: settings.enabled,
        mode: settings.mode,
        updated_at: settings.updated_at,
      },
    });
  } catch (error) {
    console.error('Error fetching anti-spoofing settings for camera:', error);
    return res.status(500).json({ status: 500, message: 'Failed to fetch settings' });
  }
};
