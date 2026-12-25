import express from 'express';
import {
  uploadFaceImages,
  deleteFaceImages,
  checkFaceImages,
  getFaceEnrollmentStatus,
} from '../controllers/faceImageController.js';
import { authenticateJWT } from '../middleware/authMiddleware.js';

const router = express.Router();

// All face profile routes require authentication.
router.use(authenticateJWT);

// Upload face images during enrollment
router.post('/upload', uploadFaceImages);

// Enrollment validation status for new subject-key profiles
router.get('/:userId/status', getFaceEnrollmentStatus);

// Check if user has face images
router.get('/:userId/check', checkFaceImages);

// Delete face images for a user
router.delete('/:userId', deleteFaceImages);

export default router;
