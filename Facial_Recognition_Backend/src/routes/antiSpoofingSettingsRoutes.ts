import { Router, Request, Response, NextFunction } from 'express';
import {
  getAntiSpoofingSettingsForCamera,
  toggleAntiSpoofingFromCamera,
} from '../controllers/antiSpoofingSettingsController.js';

const router = Router();

const authenticateCameraKey = (req: Request, res: Response, next: NextFunction) => {
  const cameraKey = req.headers['x-camera-key'] as string;
  const expectedKey = process.env.CAMERA_API_KEY;
  if (!expectedKey) {
    return res.status(503).json({ status: 503, message: 'Camera authentication not configured' });
  }
  if (!cameraKey || cameraKey !== expectedKey) {
    return res.status(401).json({ status: 401, message: 'Invalid or missing camera API key' });
  }
  next();
};

// Camera worker polling endpoint
router.get('/anti-spoofing/camera', authenticateCameraKey, getAntiSpoofingSettingsForCamera);
// Clicked toggle button in the Time-In / Time-Out camera windows
router.post('/anti-spoofing/camera/toggle', authenticateCameraKey, toggleAntiSpoofingFromCamera);

export default router;
