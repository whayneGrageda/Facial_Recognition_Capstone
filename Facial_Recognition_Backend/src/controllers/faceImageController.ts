import { Request, Response } from 'express';
import { FaceImageService, parseSubjectKey } from '../services/faceImageService.js';

/**
 * Upload face images for a user during registration/enrollment.
 * New accounts use subject keys (college:42); legacy full names remain
 * supported for admin compatibility only.
 */
export const uploadFaceImages = async (req: Request, res: Response) => {
  try {
    const { userId, images, poseLabels } = req.body;
    const requestingUser = (req as any).user;

    if (!userId || !images || !Array.isArray(images) || images.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'User ID and images array are required',
      });
    }

    if (images.length < 6) {
      return res.status(400).json({
        success: false,
        message: 'At least 6 face images are required for enrollment',
      });
    }

    if (images.length > 100) {
      return res.status(400).json({
        success: false,
        message: 'Maximum 100 face images allowed',
      });
    }

    const subject = parseSubjectKey(userId);
    if (subject) {
      const isPrivileged = ['admin', 'moderator'].includes(requestingUser?.role);
      const isOwnAccount =
        requestingUser?.userType === subject.userType &&
        Number(requestingUser?.userId) === subject.userId;

      if (!isPrivileged && !isOwnAccount) {
        return res.status(403).json({
          success: false,
          message: 'You can only enroll face images for your own account',
        });
      }

      const identity = await FaceImageService.getSubjectIdentity(subject.key);
      if (!identity) {
        return res.status(404).json({
          success: false,
          message: 'Account for this face enrollment was not found',
        });
      }
    } else if (!['admin', 'moderator'].includes(requestingUser?.role)) {
      return res.status(400).json({
        success: false,
        message: 'New enrollments must use a subject key such as college:42',
      });
    }

    const result = await FaceImageService.saveFaceImages(userId, images, {
      poseLabels: Array.isArray(poseLabels) ? poseLabels : undefined,
    });

    return res.status(result.status === 'pending' ? 202 : 200).json({
      success: true,
      message:
        result.status === 'pending'
          ? 'Face frames received. Local quality and liveness validation is pending.'
          : `Successfully saved ${images.length} face images`,
      data: {
        userId: result.userId,
        imageCount: images.length,
        status: result.status,
        mode: result.mode,
      },
    });
  } catch (error: any) {
    console.error('Error uploading face images:', error);
    return res.status(error?.message === 'SUBJECT_NOT_FOUND' ? 404 : 500).json({
      success: false,
      message:
        error?.message === 'SUBJECT_NOT_FOUND'
          ? 'Account for this face enrollment was not found'
          : 'Failed to upload face images',
    });
  }
};

export const getFaceEnrollmentStatus = async (req: Request, res: Response) => {
  try {
    const rawId = req.params.userId;
    const requestingUser = (req as any).user;
    const subject = parseSubjectKey(rawId);

    if (!subject) {
      return res.status(200).json({
        success: true,
        data: { userId: rawId, status: 'legacy' },
      });
    }

    const isPrivileged = ['admin', 'moderator'].includes(requestingUser?.role);
    const isOwnAccount =
      requestingUser?.userType === subject.userType &&
      Number(requestingUser?.userId) === subject.userId;
    if (!isPrivileged && !isOwnAccount) {
      return res.status(403).json({
        success: false,
        message: 'You can only check your own enrollment status',
      });
    }

    const status = await FaceImageService.getEnrollmentStatus(subject.key);
    return res.status(200).json({
      success: true,
      data: status || { subject_key: subject.key, status: 'not_started' },
    });
  } catch (error) {
    console.error('Error checking face enrollment status:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to check enrollment status',
    });
  }
};

/**
 * Delete face images for a user
 */
export const deleteFaceImages = async (req: Request, res: Response) => {
  try {
    const { userId } = req.params;

    if (!userId) {
      return res.status(400).json({
        success: false,
        message: 'User ID is required',
      });
    }

    const subject = parseSubjectKey(userId);
    if (subject) {
      const requestingUser = (req as any).user;
      const isPrivileged = ['admin', 'moderator'].includes(requestingUser?.role);
      if (!isPrivileged) {
        return res.status(403).json({
          success: false,
          message: 'Only administrators can delete face profiles',
        });
      }
      await FaceImageService.deleteFaceImages('', subject.key);
    } else {
      await FaceImageService.deleteFaceImages(userId);
    }

    return res.status(200).json({
      success: true,
      message: 'Successfully deleted face images',
    });
  } catch (error) {
    console.error('Error deleting face images:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to delete face images',
    });
  }
};

/**
 * Check if user has face images
 */
export const checkFaceImages = async (req: Request, res: Response) => {
  try {
    const { userId } = req.params;
    const requestingUser = (req as any).user;

    if (!userId) {
      return res.status(400).json({
        success: false,
        message: 'User ID is required',
      });
    }

    const subject = parseSubjectKey(userId);
    if (subject) {
      const isPrivileged = ['admin', 'moderator'].includes(requestingUser?.role);
      const isOwnAccount =
        requestingUser?.userType === subject.userType &&
        Number(requestingUser?.userId) === subject.userId;
      if (!isPrivileged && !isOwnAccount) {
        return res.status(403).json({
          success: false,
          message: 'You can only check your own face profile',
        });
      }
    }

    const hasFaces = await FaceImageService.hasFaceImages(userId);
    const count = await FaceImageService.getFaceImageCount(userId);

    return res.status(200).json({
      success: true,
      data: {
        hasFaces,
        imageCount: count,
      },
    });
  } catch (error) {
    console.error('Error checking face images:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to check face images',
    });
  }
};
