import { apiService } from './api';

export interface EnrollmentStatus {
  subject_key?: string;
  user_type?: string;
  user_id?: number;
  full_name?: string;
  status: 'not_started' | 'pending' | 'processing' | 'accepted' | 'rejected' | 'legacy';
  message?: string;
  template_count?: number;
  updated_at?: string;
}

const authConfig = (token?: string) =>
  token ? { headers: { Authorization: `Bearer ${token}` } } : undefined;

export const faceImageService = {
  /**
   * Upload enrollment frames. New accounts use a subject key such as college:42.
   */
  uploadFaceImages: async (
    userId: string,
    images: string[],
    poseLabels?: string[],
    token?: string
  ) => {
    return await apiService.post(
      '/face-images/upload',
      {
        userId,
        images,
        poseLabels,
      },
      authConfig(token)
    );
  },

  /** Get validation status for a subject-key enrollment. */
  getEnrollmentStatus: async (userId: string, token?: string): Promise<EnrollmentStatus> => {
    return await apiService.get<EnrollmentStatus>(
      `/face-images/${encodeURIComponent(userId)}/status`,
      undefined,
      authConfig(token)
    );
  },

  /** Delete face images for a user. */
  deleteFaceImages: async (userId: string) => {
    return await apiService.delete(`/face-images/${encodeURIComponent(userId)}`);
  },

  /** Check if user has face images. */
  checkFaceImages: async (userId: string) => {
    return await apiService.get(`/face-images/${encodeURIComponent(userId)}/check`);
  },
};
