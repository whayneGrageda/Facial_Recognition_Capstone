import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import { promisify } from 'util';
import { query } from '../db/index.js';

const mkdir = promisify(fs.mkdir);
const writeFile = promisify(fs.writeFile);
const rmdir = promisify(fs.rm);

const KNOWN_FACES_BASE = process.env.KNOWN_FACES_PATH || '../Facial_Recognition_Logic/known_faces';

// Legacy name-based folders
const ACTIVE_DIR = 'is_active';
const INACTIVE_DIR = 'is_inactive';

// New subject-key based profile folders
const REGISTRY_ACTIVE_DIR = 'registry_active';
const REGISTRY_INACTIVE_DIR = 'registry_inactive';
const INCOMING_DIR = 'incoming';

export type SubjectKeyParts = { userType: 'college' | 'shs' | 'faculty' | 'guest'; userId: number; key: string };

const SUBJECT_KEY_RE = /^(college|shs|faculty|guest):(\d+)$/;

export const parseSubjectKey = (value: string): SubjectKeyParts | null => {
  const match = SUBJECT_KEY_RE.exec((value || '').trim());
  if (!match) return null;
  return {
    userType: match[1] as SubjectKeyParts['userType'],
    userId: parseInt(match[2], 10),
    key: `${match[1]}:${parseInt(match[2], 10)}`,
  };
};

export const subjectFolderName = (parts: SubjectKeyParts): string =>
  `${parts.userType}_${parts.userId}`;

function getBaseDir(): string {
  return path.join(process.cwd(), KNOWN_FACES_BASE);
}

function getLegacyDir(subfolder: 'is_active' | 'is_inactive'): string {
  return path.join(getBaseDir(), subfolder);
}

function getRegistryDir(subfolder: 'registry_active' | 'registry_inactive'): string {
  return path.join(getBaseDir(), subfolder);
}

function getIncomingDir(): string {
  return path.join(getBaseDir(), INCOMING_DIR);
}

function assertSafeLegacyId(userId: string): string {
  if (!userId || userId !== path.basename(userId) || userId.includes('..')) {
    throw new Error('Invalid user identifier');
  }
  return userId;
}

function findUserFolder(userId: string): 'is_active' | 'is_inactive' | null {
  const safeId = assertSafeLegacyId(userId);
  if (fs.existsSync(path.join(getLegacyDir('is_active'), safeId))) return 'is_active';
  if (fs.existsSync(path.join(getLegacyDir('is_inactive'), safeId))) return 'is_inactive';
  return null;
}

async function findSubjectInDatabase(parts: SubjectKeyParts): Promise<{
  fullName: string;
  userType: string;
  userId: number;
}> {
  const tableByType: Record<SubjectKeyParts['userType'], string> = {
    college: 'users',
    shs: 'shs_users',
    faculty: 'faculty_users',
    guest: 'guests',
  };
  const table = tableByType[parts.userType];
  const result = parts.userType === 'guest'
    ? await query('SELECT id, name FROM guests WHERE id = $1', [parts.userId])
    : await query(
        `SELECT id, name, first_name, middle_initial, last_name FROM ${table} WHERE id = $1`,
        [parts.userId]
      );
  if (result.rows.length === 0) {
    throw new Error('SUBJECT_NOT_FOUND');
  }
  const row = result.rows[0];
  const constructedName = [row.first_name, row.middle_initial, row.last_name]
    .filter(Boolean)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
  return {
    fullName: row.name || constructedName || `${parts.userType} ${parts.userId}`,
    userType: parts.userType,
    userId: parts.userId,
  };
}

async function moveDirectory(srcDir: string, dstDir: string): Promise<void> {
  if (!fs.existsSync(srcDir)) return;
  await mkdir(path.dirname(dstDir), { recursive: true });
  await mkdir(dstDir, { recursive: true });
  const files = fs.readdirSync(srcDir);
  for (const file of files) {
    const src = path.join(srcDir, file);
    const dst = path.join(dstDir, file);
    if (fs.statSync(src).isDirectory()) {
      await moveDirectory(src, dst);
    } else {
      fs.copyFileSync(src, dst);
    }
  }
  await rmdir(srcDir, { recursive: true, force: true });
}

async function archiveSubject(subjectKey: string): Promise<void> {
  const parts = parseSubjectKey(subjectKey);
  if (!parts) return;
  const folder = subjectFolderName(parts);
  const src = path.join(getRegistryDir('registry_active'), folder);
  const dst = path.join(getRegistryDir('registry_inactive'), folder);
  if (fs.existsSync(src)) {
    await moveDirectory(src, dst);
    console.log(`[FaceImageService] Moved subject ${parts.key}: registry_active/ -> registry_inactive/`);
  }
}

async function restoreSubject(subjectKey: string): Promise<void> {
  const parts = parseSubjectKey(subjectKey);
  if (!parts) return;
  const folder = subjectFolderName(parts);
  const src = path.join(getRegistryDir('registry_inactive'), folder);
  const dst = path.join(getRegistryDir('registry_active'), folder);
  if (fs.existsSync(src)) {
    await moveDirectory(src, dst);
    console.log(`[FaceImageService] Moved subject ${parts.key}: registry_inactive/ -> registry_active/`);
  }
}

/**
 * Validate uploaded frames without requiring the live camera worker to be open.
 * The Python runner claims the pending DB row, so the camera worker and this
 * one-off process can never validate the same enrollment twice.
 */
function triggerEnrollmentValidation(subjectKey: string): void {
  if (String(process.env.ENROLLMENT_VALIDATION_SPAWN || 'true').toLowerCase() === 'false') {
    return;
  }
  const candidates = [
    path.resolve(process.cwd(), '../Facial_Recognition_Logic'),
    path.resolve(process.cwd(), 'Facial_Recognition_Logic'),
  ];
  const logicDir = candidates.find((dir) => fs.existsSync(path.join(dir, 'validate_enrollment.py')));
  if (!logicDir) {
    console.warn('[FaceImageService] Could not locate validate_enrollment.py; relying on the live worker.');
    return;
  }
  try {
    const python = process.env.PYTHON_PATH || 'python';
    const child = spawn(
      python,
      [path.join(logicDir, 'validate_enrollment.py'), subjectKey],
      {
        cwd: logicDir,
        detached: true,
        windowsHide: true,
        stdio: 'ignore',
      }
    );
    child.on('error', (error) => {
      console.error('[FaceImageService] Could not start enrollment validator:', error.message);
    });
    child.unref();
    console.log(`[FaceImageService] Started background enrollment validator for ${subjectKey}`);
  } catch (error: any) {
    console.error('[FaceImageService] Enrollment validator spawn failed:', error?.message || error);
  }
}

async function deleteSubject(subjectKey: string): Promise<void> {
  const parts = parseSubjectKey(subjectKey);
  if (!parts) return;
  const folder = subjectFolderName(parts);
  for (const dir of [
    getRegistryDir('registry_active'),
    getRegistryDir('registry_inactive'),
    getIncomingDir(),
  ]) {
    const target = path.join(dir, folder);
    if (fs.existsSync(target)) {
      await rmdir(target, { recursive: true, force: true });
    }
  }
  await query('DELETE FROM face_enrollments WHERE subject_key = $1', [parts.key]);
}

export const FaceImageService = {
  /**
   * Save enrollment frames for a user.
   * - New subject keys (college:42) go to known_faces/incoming/<folder> and are
   *   queued for local quality + liveness validation by the Python worker.
   * - Legacy full-name identifiers keep the original is_active/<name> behavior.
   */
  saveFaceImages: async (
    userId: string,
    images: string[],
    options?: { poseLabels?: string[] }
  ): Promise<{ mode: 'subject' | 'legacy'; userId: string; status: 'pending' | 'saved'; frameCount: number }> => {
    const parts = parseSubjectKey(userId);

    if (parts) {
      const identity = await findSubjectInDatabase(parts);
      const folder = subjectFolderName(parts);
      const incomingDir = path.join(getIncomingDir(), folder);

      if (fs.existsSync(incomingDir)) {
        await rmdir(incomingDir, { recursive: true, force: true });
      }
      await mkdir(incomingDir, { recursive: true });

      const savePromises = images.map(async (imageData, index) => {
        const base64Data = imageData.replace(/^data:image\/\w+;base64,/, '');
        const buffer = Buffer.from(base64Data, 'base64');
        if (buffer.length === 0) throw new Error('Empty image frame');
        if (buffer.length > 5 * 1024 * 1024) throw new Error('Image frame too large');
        const filename = `frame_${String(index + 1).padStart(3, '0')}.jpg`;
        await writeFile(path.join(incomingDir, filename), buffer);
      });

      await Promise.all(savePromises);

      const poseLabels = Array.isArray(options?.poseLabels) ? options!.poseLabels!.slice(0, images.length) : [];
      await writeFile(
        path.join(incomingDir, 'meta.json'),
        JSON.stringify(
          {
            subject_key: parts.key,
            user_type: identity.userType,
            user_id: identity.userId,
            full_name: identity.fullName,
            pose_labels: poseLabels,
            frame_count: images.length,
            created_at: new Date().toISOString(),
          },
          null,
          2
        ),
        'utf8'
      );

      await query(
        `INSERT INTO face_enrollments
           (subject_key, user_type, user_id, full_name, status, message, template_count, updated_at)
         VALUES ($1, $2, $3, $4, 'pending', 'Awaiting local face validation', 0, NOW())
         ON CONFLICT (subject_key) DO UPDATE
         SET user_type = EXCLUDED.user_type,
             user_id = EXCLUDED.user_id,
             full_name = EXCLUDED.full_name,
             status = 'pending',
             message = 'Awaiting local face validation',
             template_count = 0,
             updated_at = NOW()`,
        [parts.key, identity.userType, identity.userId, identity.fullName]
      );

      console.log(`[FaceImageService] Queued ${images.length} enrollment frames for ${parts.key}`);
      triggerEnrollmentValidation(parts.key);
      return { mode: 'subject', userId: parts.key, status: 'pending', frameCount: images.length };
    }

    // Legacy upload path
    const safeId = assertSafeLegacyId(userId);
    const userDir = path.join(getLegacyDir('is_active'), safeId);
    if (!fs.existsSync(userDir)) {
      await mkdir(userDir, { recursive: true });
    }
    const savePromises = images.map(async (imageData, index) => {
      const base64Data = imageData.replace(/^data:image\/\w+;base64,/, '');
      const buffer = Buffer.from(base64Data, 'base64');
      const filename = `frame_${String(index + 1).padStart(3, '0')}.jpg`;
      await writeFile(path.join(userDir, filename), buffer);
    });
    await Promise.all(savePromises);
    console.log(`[FaceImageService] Saved ${images.length} legacy images for: ${safeId}`);
    return { mode: 'legacy', userId: safeId, status: 'saved', frameCount: images.length };
  },

  /**
   * Backward-compatible legacy move between is_active/ and is_inactive/.
   */
  moveFaceImages: async (
    userId: string,
    from: 'is_active' | 'is_inactive',
    to: 'is_active' | 'is_inactive'
  ): Promise<void> => {
    try {
      const safeId = assertSafeLegacyId(userId);
      const srcDir = path.join(getLegacyDir(from), safeId);
      const dstDir = path.join(getLegacyDir(to), safeId);
      if (!fs.existsSync(srcDir)) return;
      await moveDirectory(srcDir, dstDir);
      console.log(`[FaceImageService] Moved ${safeId}: ${from}/ -> ${to}/`);
    } catch (error) {
      console.error(`[FaceImageService] Error moving face images for ${userId}:`, error);
      throw new Error('Failed to move face images');
    }
  },

  deleteFaceImages: async (userId: string, subjectKey?: string): Promise<void> => {
    try {
      if (userId) {
        const safeId = assertSafeLegacyId(userId);
        for (const subfolder of [ACTIVE_DIR, INACTIVE_DIR] as const) {
          const userDir = path.join(getLegacyDir(subfolder), safeId);
          if (fs.existsSync(userDir)) {
            await rmdir(userDir, { recursive: true, force: true });
            console.log(`[FaceImageService] Deleted ${safeId} from ${subfolder}/`);
          }
        }
      }
      if (subjectKey) {
        await deleteSubject(subjectKey);
      }
    } catch (error) {
      console.error('[FaceImageService] Error deleting face images:', error);
      throw new Error('Failed to delete face images');
    }
  },

  archiveFaceImages: async (userId: string, subjectKey?: string): Promise<void> => {
    if (userId) {
      const current = findUserFolder(userId);
      if (current === 'is_active') {
        await FaceImageService.moveFaceImages(userId, 'is_active', 'is_inactive');
      }
    }
    if (subjectKey) {
      await archiveSubject(subjectKey);
    }
  },

  restoreFaceImages: async (userId: string, subjectKey?: string): Promise<void> => {
    if (userId) {
      const current = findUserFolder(userId);
      if (current === 'is_inactive') {
        await FaceImageService.moveFaceImages(userId, 'is_inactive', 'is_active');
      }
    }
    if (subjectKey) {
      await restoreSubject(subjectKey);
    }
  },

  hasFaceImages: async (userId: string): Promise<boolean> => {
    const parts = parseSubjectKey(userId);
    if (parts) {
      const status = await FaceImageService.getEnrollmentStatus(parts.key);
      const folder = path.join(
        getRegistryDir('registry_active'),
        subjectFolderName(parts),
        'templates.npz'
      );
      return status?.status === 'accepted' && fs.existsSync(folder);
    }
    return findUserFolder(userId) !== null;
  },

  getFaceImageCount: async (userId: string): Promise<number> => {
    try {
      const parts = parseSubjectKey(userId);
      if (parts) {
        const status = await FaceImageService.getEnrollmentStatus(parts.key);
        return status?.status === 'accepted' ? Number(status.template_count) || 0 : 0;
      }
      const subfolder = findUserFolder(userId);
      if (!subfolder) return 0;
      const files = fs.readdirSync(path.join(getLegacyDir(subfolder), userId));
      return files.filter((f) => f.endsWith('.jpg') || f.endsWith('.jpeg')).length;
    } catch {
      return 0;
    }
  },

  getUserFaceFolder: (userId: string): 'is_active' | 'is_inactive' | null => {
    try {
      return findUserFolder(userId);
    } catch {
      return null;
    }
  },

  getEnrollmentStatus: async (userId: string) => {
    const parts = parseSubjectKey(userId);
    if (!parts) return null;
    const result = await query(
      `SELECT subject_key, user_type, user_id, full_name, status, message,
              template_count, created_at, updated_at
       FROM face_enrollments WHERE subject_key = $1`,
      [parts.key]
    );
    return result.rows[0] || { subject_key: parts.key, status: 'not_started' };
  },

  /** Used by authenticated upload controller to authorize ownership. */
  getSubjectIdentity: async (userId: string) => {
    const parts = parseSubjectKey(userId);
    if (!parts) return null;
    return findSubjectInDatabase(parts);
  },

  /** Used by services resolving archive/restore/delete for all new and legacy folders. */
  getSubjectKey: (userType: string, id: number): string | undefined => {
    if (!id) return undefined;
    if (!['college', 'shs', 'faculty', 'guest'].includes(userType)) return undefined;
    return `${userType}:${id}`;
  },
};
