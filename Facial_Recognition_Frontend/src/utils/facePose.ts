import type { FaceLandmarker } from '@mediapipe/tasks-vision';

export type FaceOrientation = 'center' | 'left' | 'right' | 'none';

export interface PoseDetection {
  faceDetected: boolean;
  orientation: FaceOrientation;
  yaw: number | null;
  faceHeight: number;
  faceWidth: number;
}

const LEFT_EYE = 33;
const RIGHT_EYE = 263;
const NOSE_TIP = 1;
const FOREHEAD = 10;
const CHIN = 152;
const FACE_LEFT = 234;
const FACE_RIGHT = 454;

export const CENTER_YAW_MAX = 0.2;
export const TURN_YAW_MIN = 0.3;
export const MIN_FACE_HEIGHT = 0.2;

const EMPTY_DETECTION: PoseDetection = {
  faceDetected: false,
  orientation: 'none',
  yaw: null,
  faceHeight: 0,
  faceWidth: 0,
};

/**
 * Estimate head yaw from MediaPipe's normalized face landmarks.
 * Positive yaw in the raw (unmirrored) camera frame means the user turned
 * toward their left; CSS mirrors only the preview, not the camera pixels.
 */
export function computeYawProxy(landmarks: Array<{ x: number; y: number; z?: number }>): number | null {
  const leftEye = landmarks[LEFT_EYE];
  const rightEye = landmarks[RIGHT_EYE];
  const nose = landmarks[NOSE_TIP];
  if (!leftEye || !rightEye || !nose) return null;
  const eyeMidX = (leftEye.x + rightEye.x) / 2;
  const eyeDist = Math.hypot(rightEye.x - leftEye.x, rightEye.y - leftEye.y);
  if (eyeDist < 1e-4) return null;
  return (nose.x - eyeMidX) / eyeDist;
}

export function classifyOrientation(yaw: number): FaceOrientation {
  if (yaw > TURN_YAW_MIN) return 'left';
  if (yaw < -TURN_YAW_MIN) return 'right';
  if (Math.abs(yaw) <= CENTER_YAW_MAX) return 'center';
  return 'none';
}

export function orientationLabel(orientation: FaceOrientation): string {
  switch (orientation) {
    case 'left':
      return 'facing left';
    case 'right':
      return 'facing right';
    case 'center':
      return 'facing forward';
    default:
      return 'not centered';
  }
}

export class FacePoseDetector {
  private landmarker: FaceLandmarker | null = null;
  private lastVideoTime = -1;
  private lastTimestamp = 0;
  private lastResult: PoseDetection = EMPTY_DETECTION;

  async init(): Promise<void> {
    const vision = await import('@mediapipe/tasks-vision');
    const base = import.meta.env.BASE_URL || '/';
    const fileset = await vision.FilesetResolver.forVisionTasks(`${base}mediapipe/wasm`);
    const commonOptions = {
      runningMode: 'VIDEO' as const,
      numFaces: 1,
      minFaceDetectionConfidence: 0.5,
      minFacePresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
      outputFaceBlendshapes: false,
      outputFacialTransformationMatrixes: false,
    };
    const modelAssetPath = `${base}models/face_landmarker.task`;
    try {
      this.landmarker = await vision.FaceLandmarker.createFromOptions(fileset, {
        ...commonOptions,
        baseOptions: { modelAssetPath, delegate: 'GPU' },
      });
    } catch {
      this.landmarker = await vision.FaceLandmarker.createFromOptions(fileset, {
        ...commonOptions,
        baseOptions: { modelAssetPath, delegate: 'CPU' },
      });
    }
  }

  detect(video: HTMLVideoElement): PoseDetection {
    if (!this.landmarker || video.readyState < 2 || video.videoWidth === 0) {
      return EMPTY_DETECTION;
    }
    if (video.currentTime === this.lastVideoTime) {
      return this.lastResult;
    }
    this.lastVideoTime = video.currentTime;
    const timestamp = Math.max(Math.floor(performance.now()), this.lastTimestamp + 1);
    this.lastTimestamp = timestamp;

    try {
      const result = this.landmarker.detectForVideo(video, timestamp);
      const landmarks = result.faceLandmarks?.[0];
      if (!landmarks || landmarks.length === 0) {
        this.lastResult = EMPTY_DETECTION;
        return this.lastResult;
      }
      const yaw = computeYawProxy(landmarks);
      if (yaw === null) {
        this.lastResult = EMPTY_DETECTION;
        return this.lastResult;
      }
      let minY = 1;
      let maxY = 0;
      let minX = 1;
      let maxX = 0;
      for (const point of landmarks) {
        if (point.y < minY) minY = point.y;
        if (point.y > maxY) maxY = point.y;
        if (point.x < minX) minX = point.x;
        if (point.x > maxX) maxX = point.x;
      }
      const faceHeight = Math.max(
        maxY - minY,
        Math.abs((landmarks[CHIN]?.y ?? minY) - (landmarks[FOREHEAD]?.y ?? maxY))
      );
      const faceWidth = Math.max(
        maxX - minX,
        Math.abs((landmarks[FACE_RIGHT]?.x ?? minX) - (landmarks[FACE_LEFT]?.x ?? maxX))
      );
      this.lastResult = {
        faceDetected: true,
        orientation: classifyOrientation(yaw),
        yaw,
        faceHeight,
        faceWidth,
      };
      return this.lastResult;
    } catch {
      this.lastResult = EMPTY_DETECTION;
      return this.lastResult;
    }
  }

  close(): void {
    try {
      this.landmarker?.close();
    } catch {
      // Ignore cleanup errors.
    }
    this.landmarker = null;
  }
}

export function getPoseGuidance(
  detected: PoseDetection,
  desired: 'center' | 'left' | 'right'
): { matched: boolean; hint: string } {
  if (!detected.faceDetected) {
    return { matched: false, hint: 'No face detected — face the camera and keep your face centered.' };
  }
  if (detected.faceHeight < MIN_FACE_HEIGHT || detected.faceWidth < 0.16) {
    return { matched: false, hint: 'Move a little closer so your face fills the guide.' };
  }
  if (detected.orientation === desired) {
    return { matched: true, hint: 'Pose detected — holding still and capturing.' };
  }
  if (desired === 'center') {
    return { matched: false, hint: `Detected ${orientationLabel(detected.orientation)} — face the camera straight on.` };
  }
  if (detected.orientation === 'center') {
    return { matched: false, hint: `Waiting for your turn toward the ${desired}.` };
  }
  if (detected.orientation === 'none') {
    return { matched: false, hint: `Turn your head more clearly toward the ${desired}.` };
  }
  return { matched: false, hint: `Detected ${orientationLabel(detected.orientation)} — turn toward the ${desired}.` };
}
