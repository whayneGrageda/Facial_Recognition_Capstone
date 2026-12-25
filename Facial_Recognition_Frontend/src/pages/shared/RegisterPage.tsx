import { useState, useRef, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Camera,
  Check,
  CheckCircle,
  Eye,
  EyeOff,
  GraduationCap,
  Info,
  Lock,
  Mail,
  RefreshCw,
  ScanFace,
  ShieldCheck,
  User,
  Video,
} from 'lucide-react';
import AuthLayout from '../../components/AuthLayout';
import EnrollmentProgressModal from '../../components/EnrollmentProgressModal';
import type { EnrollmentModalStatus } from '../../components/EnrollmentProgressModal';
import { authService } from '../../services/authService';
import { faceImageService } from '../../services/faceImageService';
import { metadataService } from '../../services/metadataService';
import { Course, Year, Strand, Grade, Department } from '../../types';
import {
  FacePoseDetector,
  getPoseGuidance,
  FaceOrientation,
  PoseDetection,
} from '../../utils/facePose';
import './RegisterPage.css';

type UserType = 'college' | 'shs' | 'faculty';
type Notice = { type: 'success' | 'error' | 'info'; text: string };
type EnrollmentAction = 'retry' | 'recapture' | 'close';
interface EnrollmentModalState {
  status: EnrollmentModalStatus;
  percent: number;
  title: string;
  message: string;
  detail?: string;
  actionLabel?: string;
  action?: EnrollmentAction;
}

interface RegistrationData {
  // Step 1
  username: string;
  password: string;
  confirmPassword: string;
  // Step 2
  firstName: string;
  middleInitial: string;
  lastName: string;
  contactNumber: string;
  // Step 3
  email: string;
  verificationCode: string;
  // Step 4
  userType: UserType;
  courseOrStrandOrDept: string;
  yearOrGrade: string;
  studentId: string;
  // Step 5
  faceImages: string[];
  poseLabels: string[];
}

type CapturePose = 'center' | 'left' | 'right';
const CAPTURE_PLAN: Array<{ label: CapturePose; prompt: string; frames: number }> = [
  { label: 'center', prompt: 'Look straight at the camera', frames: 8 },
  { label: 'left', prompt: 'Slowly turn your head to the left', frames: 7 },
  { label: 'right', prompt: 'Slowly turn your head to the right', frames: 7 },
  { label: 'center', prompt: 'Face the camera again and hold still', frames: 8 },
];
const TARGET_FRAMES = CAPTURE_PLAN.reduce((total, phase) => total + phase.frames, 0);

const EMPTY_POSE: PoseDetection = {
  faceDetected: false,
  orientation: 'none',
  yaw: null,
  faceHeight: 0,
  faceWidth: 0,
};

const STEP_META = [
  {
    short: 'Account',
    title: 'Create your sign in',
    subtitle: 'Pick a username and a password with at least 8 characters.',
  },
  {
    short: 'Name',
    title: 'Tell us who you are',
    subtitle: 'Use your legal name so your attendance records match your student profile.',
  },
  {
    short: 'Email',
    title: 'Verify your NU Dasma email',
    subtitle: 'We will send a 6 digit code to confirm your campus email address.',
  },
  {
    short: 'Program',
    title: 'Add your academic details',
    subtitle: 'This tells us which group and program your attendance belongs to.',
  },
  {
    short: 'Face scan',
    title: 'Set up your face check',
    subtitle: 'Capture guided front and side views so the recognition station can verify you.',
  },
];

const STEP_ICONS = [Lock, User, Mail, GraduationCap, ScanFace];

const RegisterPage = () => {
  const navigate = useNavigate();
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const captureIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const countdownIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const poseIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const poseDetectorRef = useRef<FacePoseDetector | null>(null);
  const poseDetectorReadyRef = useRef(false);
  const detectedPoseRef = useRef<PoseDetection>(EMPTY_POSE);
  const phaseIndexRef = useRef(0);
  const phaseCapturedRef = useRef(0);
  const createdAccountRef = useRef<{ userId: string; fullName: string; token: string } | null>(null);
  const [videoStream, setVideoStream] = useState<MediaStream | null>(null);

  const [currentStep, setCurrentStep] = useState(1);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isCapturing, setIsCapturing] = useState(false);
  const [capturedCount, setCapturedCount] = useState(0);
  const [capturePrompt, setCapturePrompt] = useState(CAPTURE_PLAN[0].prompt);
  const [poseDetectorReady, setPoseDetectorReady] = useState(false);
  const [poseLoadError, setPoseLoadError] = useState<string | null>(null);
  const [detectedPose, setDetectedPose] = useState<FaceOrientation>('none');
  const [poseMatched, setPoseMatched] = useState(false);
  const [poseHint, setPoseHint] = useState('Loading live pose detection...');
  const [countdown, setCountdown] = useState<number | null>(null);
  const [verificationSent, setVerificationSent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [enrollmentModal, setEnrollmentModal] = useState<EnrollmentModalState | null>(null);

  const [formData, setFormData] = useState<RegistrationData>({
    username: '',
    password: '',
    confirmPassword: '',
    firstName: '',
    middleInitial: '',
    lastName: '',
    contactNumber: '',
    email: '',
    verificationCode: '',
    userType: 'college',
    courseOrStrandOrDept: '',
    yearOrGrade: '',
    studentId: '',
    faceImages: [],
    poseLabels: [],
  });

  const [errors, setErrors] = useState<Record<string, string>>({});

  // Metadata state
  const [courses, setCourses] = useState<Course[]>([]);
  const [years, setYears] = useState<Year[]>([]);
  const [strands, setStrands] = useState<Strand[]>([]);
  const [grades, setGrades] = useState<Grade[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);

  // Fetch metadata on mount
  useEffect(() => {
    const fetchMetadata = async () => {
      try {
        const [coursesData, yearsData, strandsData, gradesData, departmentsData] = await Promise.all([
          metadataService.getCourses(),
          metadataService.getYears(),
          metadataService.getStrands(),
          metadataService.getGrades(),
          metadataService.getDepartments(),
        ]);
        setCourses(coursesData);
        setYears(yearsData);
        setStrands(strandsData);
        setGrades(gradesData);
        setDepartments(departmentsData);
      } catch (error) {
        console.error('Failed to fetch metadata:', error);
      }
    };
    fetchMetadata();
  }, []);

  // Cleanup video stream and intervals on unmount
  useEffect(() => {
    return () => {
      if (videoStream) {
        videoStream.getTracks().forEach((track) => track.stop());
      }
      if (captureIntervalRef.current) {
        clearInterval(captureIntervalRef.current);
      }
      if (countdownIntervalRef.current) {
        clearInterval(countdownIntervalRef.current);
      }
    };
  }, [videoStream]);

  // Bind active stream to the video element
  useEffect(() => {
    if (videoRef.current && videoStream) {
      videoRef.current.srcObject = videoStream;
      videoRef.current.play().catch((err) => console.log('Auto-play failed:', err));
    }
  }, [videoStream]);

  // Start camera and pose detector on step 5, stop everywhere else
  useEffect(() => {
    if (currentStep === 5) {
      startCamera();
    } else {
      stopCamera();
      if (captureIntervalRef.current) {
        clearInterval(captureIntervalRef.current);
        captureIntervalRef.current = null;
      }
      if (countdownIntervalRef.current) {
        clearInterval(countdownIntervalRef.current);
        countdownIntervalRef.current = null;
      }
      if (poseIntervalRef.current) {
        clearInterval(poseIntervalRef.current);
        poseIntervalRef.current = null;
      }
      setDetectedPose('none');
      setPoseMatched(false);
      setPoseHint('Loading live pose detection...');
      phaseIndexRef.current = 0;
      phaseCapturedRef.current = 0;
      setIsCapturing(false);
      setCountdown(null);
      setCapturedCount(0);
    }
  }, [currentStep]);

  // Load the local MediaPipe face landmark model only when step 5 is open.
  useEffect(() => {
    if (currentStep !== 5) return;
    let cancelled = false;
    const detector = new FacePoseDetector();
    poseDetectorRef.current = detector;
    poseDetectorReadyRef.current = false;
    setPoseDetectorReady(false);
    setPoseLoadError(null);
    setPoseHint('Loading live pose detection...');

    detector
      .init()
      .then(() => {
        if (cancelled) {
          detector.close();
          return;
        }
        poseDetectorReadyRef.current = true;
        setPoseDetectorReady(true);
        setPoseHint('Face the camera and keep your face inside the guide.');
      })
      .catch((error) => {
        if (cancelled) return;
        console.error('Face pose detector failed to load:', error);
        const message =
          'Live left/right pose detection could not load. Refresh the page and try again before capturing.';
        setPoseLoadError(message);
        setPoseHint(message);
        setNotice({ type: 'error', text: message });
      });

    return () => {
      cancelled = true;
      poseDetectorReadyRef.current = false;
      if (poseIntervalRef.current) {
        clearInterval(poseIntervalRef.current);
        poseIntervalRef.current = null;
      }
      detector.close();
      if (poseDetectorRef.current === detector) {
        poseDetectorRef.current = null;
      }
    };
  }, [currentStep]);

  // Continuously read live orientation while step 5 is open.
  useEffect(() => {
    if (currentStep !== 5 || !videoStream || !poseDetectorReady) {
      if (poseIntervalRef.current) {
        clearInterval(poseIntervalRef.current);
        poseIntervalRef.current = null;
      }
      return;
    }

    poseIntervalRef.current = setInterval(() => {
      const video = videoRef.current;
      const detector = poseDetectorRef.current;
      if (!video || !detector || video.readyState < 2 || !video.videoWidth) return;

      const detection = detector.detect(video);
      detectedPoseRef.current = detection;
      setDetectedPose(detection.orientation);

      const activePhase = CAPTURE_PLAN[Math.min(phaseIndexRef.current, CAPTURE_PLAN.length - 1)];
      const guidance = getPoseGuidance(detection, activePhase.label);
      setPoseMatched(guidance.matched);
      setPoseHint(guidance.hint);
    }, 90);

    return () => {
      if (poseIntervalRef.current) {
        clearInterval(poseIntervalRef.current);
        poseIntervalRef.current = null;
      }
    };
  }, [currentStep, videoStream, poseDetectorReady]);

  const handleInputChange = (field: keyof RegistrationData, value: string) => {
    setFormData((prev) => {
      const updated = { ...prev, [field]: value };

      // Auto-detect user type based on email domain
      if (field === 'email') {
        const email = value.toLowerCase().trim();
        if (email.endsWith('@students.nu-dasma.edu.ph')) {
          updated.userType = 'college';
        } else if (email.endsWith('@shs.nu-dasma.edu.ph')) {
          updated.userType = 'shs';
        } else if (email.endsWith('@nu-dasma.edu.ph')) {
          updated.userType = 'faculty';
        }
      }

      return updated;
    });

    if (errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: '' }));
    }
    if (notice?.type === 'error') {
      setNotice(null);
    }
  };

  const validateStep1 = () => {
    const newErrors: Record<string, string> = {};

    if (!formData.username.trim()) {
      newErrors.username = 'Username is required';
    } else if (formData.username.length < 3) {
      newErrors.username = 'Username must be at least 3 characters';
    }

    if (!formData.password) {
      newErrors.password = 'Password is required';
    } else if (formData.password.length < 8) {
      newErrors.password = 'Password must be at least 8 characters';
    }

    if (!formData.confirmPassword) {
      newErrors.confirmPassword = 'Please confirm your password';
    } else if (formData.password !== formData.confirmPassword) {
      newErrors.confirmPassword = 'Passwords do not match';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const validateStep2 = () => {
    const newErrors: Record<string, string> = {};

    if (!formData.firstName.trim()) {
      newErrors.firstName = 'First name is required';
    }

    if (!formData.lastName.trim()) {
      newErrors.lastName = 'Last name is required';
    }

    if (formData.contactNumber && !/^09\d{9}$/.test(formData.contactNumber)) {
      newErrors.contactNumber = 'Use the format 09XXXXXXXXX';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const validateStep3 = () => {
    const newErrors: Record<string, string> = {};
    const email = formData.email.toLowerCase().trim();

    if (!email) {
      newErrors.email = 'Email is required';
    } else {
      const isCollege = email.endsWith('@students.nu-dasma.edu.ph');
      const isShs = email.endsWith('@shs.nu-dasma.edu.ph');
      const isFaculty = email.endsWith('@nu-dasma.edu.ph');

      if (!isCollege && !isShs && !isFaculty) {
        newErrors.email =
          'Use a valid NU Dasma email: @students.nu-dasma.edu.ph, @shs.nu-dasma.edu.ph, or @nu-dasma.edu.ph';
      }
    }

    if (verificationSent && !formData.verificationCode.trim()) {
      newErrors.verificationCode = 'Verification code is required';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const validateStep4 = () => {
    const newErrors: Record<string, string> = {};

    if (formData.userType !== 'faculty') {
      if (!formData.studentId.trim()) {
        newErrors.studentId = 'Student ID is required';
      }
    }

    if (!formData.courseOrStrandOrDept) {
      const label = formData.userType === 'college' ? 'Course' : formData.userType === 'shs' ? 'Strand' : 'Department';
      newErrors.courseOrStrandOrDept = `Please select your ${label}`;
    }

    if ((formData.userType === 'college' || formData.userType === 'shs') && !formData.yearOrGrade) {
      const label = formData.userType === 'college' ? 'Year' : 'Grade';
      newErrors.yearOrGrade = `Please select your ${label}`;
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleNext = async () => {
    let isValid = false;

    switch (currentStep) {
      case 1:
        isValid = validateStep1();
        break;
      case 2:
        isValid = validateStep2();
        break;
      case 3:
        if (!verificationSent) {
          isValid = validateStep3();
          if (isValid) {
            await sendVerificationCode();
            return;
          }
        } else {
          isValid = validateStep3();
          if (isValid) {
            setLoading(true);
            try {
              const result = await authService.verifyEmailCode(formData.email, formData.verificationCode);
              if (!result.valid) {
                setErrors({ verificationCode: 'Invalid or expired verification code' });
                isValid = false;
              }
            } catch {
              setErrors({ verificationCode: 'Failed to verify code' });
              isValid = false;
            } finally {
              setLoading(false);
            }
          }
        }
        break;
      case 4:
        isValid = validateStep4();
        break;
      case 5:
        await handleSubmit();
        return;
    }

    if (isValid && currentStep < 5) {
      setNotice(null);
      setErrors({});
      setCurrentStep((prev) => prev + 1);
    }
  };

  const handleBack = () => {
    if (currentStep > 1) {
      if (currentStep === 5) {
        stopCamera();
        if (captureIntervalRef.current) {
          clearInterval(captureIntervalRef.current);
          captureIntervalRef.current = null;
        }
        if (countdownIntervalRef.current) {
          clearInterval(countdownIntervalRef.current);
          countdownIntervalRef.current = null;
        }
        setCapturedCount(0);
        setIsCapturing(false);
        setCountdown(null);
        setCapturePrompt(CAPTURE_PLAN[0].prompt);
        setFormData((prev) => ({ ...prev, faceImages: [], poseLabels: [] }));
      }
      setNotice(null);
      setErrors({});
      setCurrentStep((prev) => prev - 1);
    }
  };

  const sendVerificationCode = async () => {
    setLoading(true);
    setNotice(null);
    try {
      await authService.sendVerificationCode(formData.email);
      setVerificationSent(true);
      setNotice({
        type: 'success',
        text: 'Verification code sent. Check your inbox and spam folder.',
      });
    } catch (error: any) {
      console.error('Error sending verification code:', error);
      setNotice({
        type: 'error',
        text: error?.response?.data?.message || 'We could not send the verification code. Please try again.',
      });
    } finally {
      setLoading(false);
    }
  };

  const startCamera = async () => {
    try {
      if (videoStream) {
        videoStream.getTracks().forEach((track) => track.stop());
      }
      setVideoStream(null);

      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 1280 },
          height: { ideal: 720 },
          frameRate: { ideal: 30 },
          facingMode: 'user',
        },
      });
      setVideoStream(stream);
      if (videoRef.current) {
        try {
          await videoRef.current.play();
        } catch {
          console.log('Video play interrupted or failed, will retry on mount');
        }
      }
    } catch (error) {
      console.error('Error accessing camera:', error);
      setNotice({
        type: 'error',
        text: 'Camera access is needed for face enrollment. Allow camera permission in your browser, then rejoin this step.',
      });
    }
  };

  const stopCamera = () => {
    if (videoStream) {
      videoStream.getTracks().forEach((track) => track.stop());
      setVideoStream(null);
    }
  };

  const startCapturing = () => {
    if (!videoStream || !videoRef.current) return;
    if (!poseDetectorReady || poseLoadError) {
      setNotice({
        type: 'error',
        text: poseLoadError || 'Wait for live pose detection to finish loading before capturing.',
      });
      return;
    }

    if (captureIntervalRef.current) clearInterval(captureIntervalRef.current);
    if (countdownIntervalRef.current) clearInterval(countdownIntervalRef.current);

    setNotice(null);
    setFormData((prev) => ({ ...prev, faceImages: [], poseLabels: [] }));
    setCapturedCount(0);
    setIsCapturing(false);
    phaseIndexRef.current = 0;
    phaseCapturedRef.current = 0;
    setCapturePrompt(CAPTURE_PLAN[0].prompt);
    setPoseMatched(false);
    setCountdown(3);

    countdownIntervalRef.current = setInterval(() => {
      setCountdown((prev) => {
        if (prev === 1) {
          if (countdownIntervalRef.current) {
            clearInterval(countdownIntervalRef.current);
            countdownIntervalRef.current = null;
          }
          beginCapturing();
          return null;
        }
        return prev! - 1;
      });
    }, 1000);
  };

  const beginCapturing = () => {
    if (!videoStream || !videoRef.current) return;

    if (captureIntervalRef.current) {
      clearInterval(captureIntervalRef.current);
    }

    setIsCapturing(true);
    setCapturedCount(0);
    phaseIndexRef.current = 0;
    phaseCapturedRef.current = 0;
    setCapturePrompt(CAPTURE_PLAN[0].prompt);
    const capturedFrames: string[] = [];
    const capturedLabels: string[] = [];

    captureIntervalRef.current = setInterval(() => {
      const phaseIndex = phaseIndexRef.current;
      if (phaseIndex >= CAPTURE_PLAN.length) {
        stopCapturing(capturedFrames, capturedLabels);
        return;
      }
      const phase = CAPTURE_PLAN[phaseIndex];
      const detection = detectedPoseRef.current;
      const guidance = getPoseGuidance(detection, phase.label);
      setPoseMatched(guidance.matched);
      setPoseHint(guidance.hint);
      setCapturePrompt(phase.prompt);

      // Pose gate: nothing is captured until the live detector sees the requested pose.
      if (!guidance.matched) return;

      const frame = captureFrame();
      if (!frame) return;

      capturedFrames.push(frame);
      capturedLabels.push(phase.label);
      phaseCapturedRef.current += 1;
      setCapturedCount(capturedFrames.length);

      if (phaseCapturedRef.current >= phase.frames) {
        phaseIndexRef.current += 1;
        phaseCapturedRef.current = 0;
        if (phaseIndexRef.current < CAPTURE_PLAN.length) {
          setCapturePrompt(CAPTURE_PLAN[phaseIndexRef.current].prompt);
          setPoseMatched(false);
        } else {
          stopCapturing(capturedFrames, capturedLabels);
        }
      }
    }, 100);
  };

  const captureFrame = (): string | null => {
    if (!videoRef.current || !canvasRef.current) return null;

    const video = videoRef.current;
    const canvas = canvasRef.current;
    const context = canvas.getContext('2d');

    if (!context) return null;

    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    context.drawImage(video, 0, 0, canvas.width, canvas.height);

    return canvas.toDataURL('image/jpeg', 0.8);
  };

  const stopCapturing = (frames: string[], labels: string[]) => {
    if (captureIntervalRef.current) {
      clearInterval(captureIntervalRef.current);
      captureIntervalRef.current = null;
    }

    setIsCapturing((prev) => {
      if (prev) {
        setFormData((f) => ({ ...f, faceImages: frames, poseLabels: labels }));
        setPoseHint(
          frames.length >= TARGET_FRAMES
            ? 'All guided poses captured. Review and complete registration.'
            : 'Capture stopped before every pose was detected. Please capture again.'
        );
      }
      return false;
    });
  };

  const handleRecapture = () => {
    if (captureIntervalRef.current) clearInterval(captureIntervalRef.current);
    if (countdownIntervalRef.current) clearInterval(countdownIntervalRef.current);
    captureIntervalRef.current = null;
    countdownIntervalRef.current = null;

    setFormData((prev) => ({ ...prev, faceImages: [], poseLabels: [] }));
    setCapturedCount(0);
    phaseIndexRef.current = 0;
    phaseCapturedRef.current = 0;
    setIsCapturing(false);
    setCountdown(null);
    setCapturePrompt(CAPTURE_PLAN[0].prompt);
    setPoseMatched(false);
    setPoseHint('Face the camera and keep your face inside the guide.');
    setNotice(null);
    startCamera();
  };

  const friendlyEnrollmentMessage = (raw: string | undefined, fallback: string) => {
    const cleaned = String(raw || '').replace(/^Validation error:\s*/i, '').trim();
    if (!cleaned) return fallback;
    const lower = cleaned.toLowerCase();
    if (lower.includes('guided pose')) {
      return "We couldn't see a clear turn to both sides. Keep your face centered, then slowly turn left and right when prompted.";
    }
    if (lower.includes('liveness')) {
      return 'The liveness check could not confirm a live person. Avoid screens or photos, face the camera in good lighting, and try again.';
    }
    if (lower.includes('usable frames') || lower.includes('quality checks')) {
      return 'The captured frames were not clear enough. Keep your face centered, well lit, and fully inside the frame, then try again.';
    }
    if (lower.includes('distinct angles') || lower.includes('unique templates')) {
      return 'The captures looked too similar. Hold steady and turn your head a little further to each side, then recapture.';
    }
    if (lower.includes('too few frames')) {
      return "We didn't receive enough frames to build your face profile. Please capture the guided sequence again.";
    }
    if (lower.includes('already enrolled') || lower.includes('another profile')) {
      return 'This face already has an active profile. If this is your account, contact an administrator for help.';
    }
    if (lower.includes('network') || lower.includes('connection') || lower.includes('failed to fetch')) {
      return 'We could not reach the enrollment service. Check that the backend is running, then try again.';
    }
    return cleaned.length > 240 ? fallback : cleaned;
  };

  const getEnrollmentErrorText = (error: any, fallback: string) => {
    const status = error?.status ?? error?.response?.status;
    const message = error?.response?.data?.message || error?.message || '';
    if (status === 401 || status === 403) {
      return 'Your enrollment session could not be verified. Close this message, go back, and try again.';
    }
    if (status === 413) {
      return 'The captured frames were too large to upload. Recapture in a stable connection and try again.';
    }
    if (typeof message === 'string' && message.trim() && !message.toLowerCase().includes('request failed with status')) {
      return friendlyEnrollmentMessage(message, fallback);
    }
    return fallback;
  };

  const waitForEnrollment = async (
    subjectKey: string,
    token: string,
    onProgress: (phase: 'pending' | 'processing', percent: number, elapsedMs: number) => void
  ) => {
    let consecutiveErrors = 0;
    const maxAttempts = 40; // up to 20 seconds, with clear timeout states
    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      await new Promise((resolve) => window.setTimeout(resolve, 500));
      const elapsedMs = (attempt + 1) * 500;
      let status: Awaited<ReturnType<typeof faceImageService.getEnrollmentStatus>>;
      try {
        status = await faceImageService.getEnrollmentStatus(subjectKey, token);
        consecutiveErrors = 0;
      } catch (error) {
        consecutiveErrors += 1;
        if (consecutiveErrors >= 4) {
          return { status: 'connection_error' as const, stage: 'status' as const };
        }
        continue;
      }

      if (status.status === 'accepted' || status.status === 'rejected') {
        return status;
      }

      const phase: 'pending' | 'processing' = status.status === 'processing' ? 'processing' : 'pending';
      const percent =
        phase === 'processing'
          ? Math.min(92, 72 + Math.round(elapsedMs / 500))
          : Math.min(68, 48 + Math.round(elapsedMs / 140));
      onProgress(phase, percent, elapsedMs);

      if (phase === 'pending' && elapsedMs >= 12000) {
        return { status: 'timeout' as const, stage: 'pending' as const };
      }
      if (elapsedMs >= 20000) {
        return { status: 'timeout' as const, stage: 'processing' as const };
      }
    }
    return { status: 'timeout' as const, stage: 'pending' as const };
  };

  const handleModalAction = () => {
    const action = enrollmentModal?.action;
    setEnrollmentModal(null);
    if (action === 'recapture') {
      setFormData((prev) => ({ ...prev, faceImages: [], poseLabels: [] }));
      setCapturedCount(0);
      setCapturePrompt(CAPTURE_PLAN[0].prompt);
      setNotice(null);
      return;
    }
    if (action === 'retry') {
      window.setTimeout(() => {
        void handleSubmit();
      }, 50);
    }
  };

  const handleSubmit = async () => {
    if (!formData.faceImages || formData.faceImages.length === 0) {
      setNotice({ type: 'error', text: 'Capture your face images before finishing registration.' });
      return;
    }

    setLoading(true);
    setNotice(null);
    setEnrollmentModal({
      status: 'working',
      percent: 4,
      title: 'Starting your enrollment',
      message: 'Preparing your account and secure upload.',
      detail: 'Step 1 of 4 · Account setup',
    });

    try {
      const fullName = `${formData.firstName} ${formData.middleInitial ? formData.middleInitial + ' ' : ''}${formData.lastName}`.trim();
      let account = createdAccountRef.current;

      if (!account) {
        const registrationData = {
          username: formData.username,
          password: formData.password,
          first_name: formData.firstName,
          middle_initial: formData.middleInitial || undefined,
          last_name: formData.lastName,
          email: formData.email,
          contact_number: formData.contactNumber || undefined,
        };

        let registration: any;
        if (formData.userType === 'college') {
          registration = await authService.registerCollege({
            ...registrationData,
            student_id: formData.studentId,
            course_id: parseInt(formData.courseOrStrandOrDept),
            year_id: parseInt(formData.yearOrGrade),
          });
        } else if (formData.userType === 'shs') {
          registration = await authService.registerShs({
            ...registrationData,
            student_id: formData.studentId,
            strand_id: parseInt(formData.courseOrStrandOrDept),
            grade_id: parseInt(formData.yearOrGrade),
          });
        } else {
          registration = await authService.registerFaculty({
            ...registrationData,
            employee_id: formData.studentId.trim() || undefined,
            department_id: parseInt(formData.courseOrStrandOrDept),
          });
        }

        const createdUser = registration?.user;
        if (!createdUser?.id) {
          throw new Error('Registration did not return an account id. Please try again.');
        }
        account = {
          userId: `${formData.userType}:${createdUser.id}`,
          fullName,
          token: '',
        };
        createdAccountRef.current = account;
      }

      setEnrollmentModal({
        status: 'working',
        percent: 14,
        title: 'Account details saved',
        message: 'Signing you in securely so we can attach your face profile to this account.',
        detail: 'Step 2 of 4 · Secure sign-in',
      });

      if (!account.token) {
        const loginResult = await authService.login({
          email: formData.email,
          password: formData.password,
          userType: formData.userType,
        });
        account = { ...account, token: loginResult.token };
        createdAccountRef.current = account;
      }

      setEnrollmentModal({
        status: 'working',
        percent: 26,
        title: 'Uploading your face captures',
        message: `Sending ${formData.faceImages.length} guided frames to the local recognition station.`,
        detail: 'Step 3 of 4 · Uploading frames',
      });

      await faceImageService.uploadFaceImages(
        account.userId,
        formData.faceImages,
        formData.poseLabels,
        account.token
      );

      setEnrollmentModal({
        status: 'working',
        percent: 44,
        title: 'Frames received',
        message: 'The local station is queued to check your face profile. This usually takes a few seconds.',
        detail: 'Step 4 of 4 · Local quality and liveness check',
      });

      const status = await waitForEnrollment(account.userId, account.token, (phase, percent, elapsedMs) => {
        const seconds = Math.floor(elapsedMs / 1000);
        if (phase === 'pending') {
          setEnrollmentModal({
            status: 'working',
            percent,
            title: 'Waiting for the recognition station',
            message: 'Your frames are queued. The local worker will start checking them in a moment.',
            detail: `Queued · ${seconds}s elapsed`,
          });
        } else {
          setEnrollmentModal({
            status: 'working',
            percent,
            title: 'Checking quality and liveness',
            message: 'We are reviewing face size, lighting, sharpness, pose, and passive liveness. Keep this window open.',
            detail: `Validating frames · ${seconds}s elapsed`,
          });
        }
      });

      if (status.status === 'accepted') {
        createdAccountRef.current = null;
        setEnrollmentModal({
          status: 'success',
          percent: 100,
          title: 'Your face profile is ready',
          message: `Enrollment for ${formData.firstName} is complete. Your account is ready to use.`,
        });
        window.setTimeout(() => {
          navigate('/login', {
            state: {
              notice: `Account created for ${formData.firstName}. Sign in with your new credentials.`,
            },
          });
        }, 1600);
        return;
      }

      if (status.status === 'rejected') {
        setFormData((prev) => ({ ...prev, faceImages: [], poseLabels: [] }));
        setCapturedCount(0);
        setCapturePrompt(CAPTURE_PLAN[0].prompt);
        setEnrollmentModal({
          status: 'error',
          percent: 100,
          title: "We couldn't verify your face profile",
          message: friendlyEnrollmentMessage(
            (status as any).message,
            'The captured frames did not pass the local quality and liveness checks. Please recapture and try again.'
          ),
          actionLabel: 'Capture again',
          action: 'recapture',
        });
        return;
      }

      if (status.status === 'connection_error') {
        setEnrollmentModal({
          status: 'error',
          percent: 100,
          title: 'We lost connection to the station',
          message:
            'The backend stopped responding while checking your enrollment. Check the services and your connection, then try again.',
          actionLabel: 'Try again',
          action: 'retry',
        });
        return;
      }

      const pendingTimeout = 'stage' in status && status.stage === 'pending';
      setEnrollmentModal({
        status: 'error',
        percent: 100,
        title: pendingTimeout
          ? 'The recognition station did not start'
          : 'The face check is taking too long',
        message: pendingTimeout
          ? "Your captures were uploaded, but the local validator did not start in time. Try again; if it still stalls, check the backend and Facial Recognition Logic service."
          : 'The local validator is still processing your frames. Check the Facial Recognition Logic service, then try again.',
        actionLabel: 'Try again',
        action: 'retry',
      });
    } catch (error: any) {
      console.error('Registration error:', error);
      const canRetryDirectly = Boolean(createdAccountRef.current && formData.faceImages.length > 0);
      setEnrollmentModal({
        status: 'error',
        percent: 100,
        title: 'Enrollment could not be completed',
        message: getEnrollmentErrorText(
          error,
          'Something went wrong while creating your account. Check your details and try again.'
        ),
        actionLabel: canRetryDirectly ? 'Try again' : 'Back to review',
        action: canRetryDirectly ? 'retry' : 'close',
      });
    } finally {
      setLoading(false);
    }
  };

  const meta = STEP_META[currentStep - 1];
  const StepIcon = STEP_ICONS[currentStep - 1];

  const inputClass = (field: string) => `form-input ${errors[field] ? 'has-error' : ''}`.trim();
  const selectClass = (field: string) => `form-select ${errors[field] ? 'has-error' : ''}`.trim();
  const accountTypeLabel =
    formData.userType === 'college'
      ? 'College student'
      : formData.userType === 'shs'
        ? 'Senior high school student'
        : 'Faculty or staff';
  const programLabel =
    formData.userType === 'college' ? 'Course' : formData.userType === 'shs' ? 'Strand' : 'Department';

  const renderStepIndicator = () => (
    <div className="reg-progress" aria-label={`Registration progress: step ${currentStep} of 5`}>
      <div className="reg-progress-steps">
        <div className="reg-progress-track" aria-hidden="true">
          <span style={{ width: `${((currentStep - 1) / (STEP_META.length - 1)) * 100}%` }} />
        </div>
        {STEP_META.map((step, index) => {
          const number = index + 1;
          const state =
            currentStep > number ? 'is-done' : currentStep === number ? 'is-active' : '';
          return (
            <div
              key={step.short}
              className={`reg-step ${state}`}
              aria-current={currentStep === number ? 'step' : undefined}
            >
              <span className="reg-step-dot">
                {currentStep > number ? <Check size={13} /> : number}
              </span>
              <span className="reg-step-label">{step.short}</span>
            </div>
          );
        })}
      </div>
    </div>
  );

  const renderStep1 = () => (
    <div className="auth-form">
      <div className="auth-field">
        <label htmlFor="reg-username" className="form-label">
          Username
        </label>
        <input
          id="reg-username"
          type="text"
          placeholder="e.g. maria.santos"
          value={formData.username}
          onChange={(e) => handleInputChange('username', e.target.value)}
          className={inputClass('username')}
          autoComplete="username"
          autoFocus
          aria-invalid={Boolean(errors.username)}
        />
        {errors.username ? (
          <span className="form-error">{errors.username}</span>
        ) : (
          <p className="form-hint">At least 3 characters. You will use this to sign in.</p>
        )}
      </div>

      <div className="reg-grid">
        <div className="auth-field">
          <label htmlFor="reg-password" className="form-label">
            Password
          </label>
          <div className="auth-input-wrap">
            <input
              id="reg-password"
              type={showPassword ? 'text' : 'password'}
              placeholder="At least 8 characters"
              value={formData.password}
              onChange={(e) => handleInputChange('password', e.target.value)}
              className={inputClass('password')}
              autoComplete="new-password"
              aria-invalid={Boolean(errors.password)}
            />
            <button
              type="button"
              className="auth-password-toggle"
              onClick={() => setShowPassword((visible) => !visible)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              aria-pressed={showPassword}
            >
              {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
            </button>
          </div>
          {errors.password && <span className="form-error">{errors.password}</span>}
        </div>

        <div className="auth-field">
          <label htmlFor="reg-confirm-password" className="form-label">
            Confirm password
          </label>
          <div className="auth-input-wrap">
            <input
              id="reg-confirm-password"
              type={showConfirmPassword ? 'text' : 'password'}
              placeholder="Re-enter your password"
              value={formData.confirmPassword}
              onChange={(e) => handleInputChange('confirmPassword', e.target.value)}
              className={inputClass('confirmPassword')}
              autoComplete="new-password"
              aria-invalid={Boolean(errors.confirmPassword)}
            />
            <button
              type="button"
              className="auth-password-toggle"
              onClick={() => setShowConfirmPassword((visible) => !visible)}
              aria-label={showConfirmPassword ? 'Hide password' : 'Show password'}
              aria-pressed={showConfirmPassword}
            >
              {showConfirmPassword ? <EyeOff size={17} /> : <Eye size={17} />}
            </button>
          </div>
          {errors.confirmPassword && <span className="form-error">{errors.confirmPassword}</span>}
        </div>
      </div>
    </div>
  );

  const renderStep2 = () => (
    <div className="auth-form">
      <div className="reg-grid">
        <div className="auth-field">
          <label htmlFor="reg-first-name" className="form-label">
            First name
          </label>
          <input
            id="reg-first-name"
            type="text"
            placeholder="e.g. Maria"
            value={formData.firstName}
            onChange={(e) => handleInputChange('firstName', e.target.value)}
            className={inputClass('firstName')}
            autoComplete="given-name"
            autoFocus
            aria-invalid={Boolean(errors.firstName)}
          />
          {errors.firstName && <span className="form-error">{errors.firstName}</span>}
        </div>

        <div className="auth-field">
          <label htmlFor="reg-last-name" className="form-label">
            Last name
          </label>
          <input
            id="reg-last-name"
            type="text"
            placeholder="e.g. Santos"
            value={formData.lastName}
            onChange={(e) => handleInputChange('lastName', e.target.value)}
            className={inputClass('lastName')}
            autoComplete="family-name"
            aria-invalid={Boolean(errors.lastName)}
          />
          {errors.lastName && <span className="form-error">{errors.lastName}</span>}
        </div>

        <div className="auth-field">
          <label htmlFor="reg-middle-initial" className="form-label">
            Middle initial <span className="form-optional">Optional</span>
          </label>
          <input
            id="reg-middle-initial"
            type="text"
            placeholder="e.g. R"
            value={formData.middleInitial}
            onChange={(e) => handleInputChange('middleInitial', e.target.value)}
            className="form-input"
            autoComplete="additional-name"
            maxLength={1}
          />
        </div>

        <div className="auth-field">
          <label htmlFor="reg-contact" className="form-label">
            Contact number <span className="form-optional">Optional</span>
          </label>
          <input
            id="reg-contact"
            type="tel"
            placeholder="09XXXXXXXXX"
            value={formData.contactNumber}
            onChange={(e) => handleInputChange('contactNumber', e.target.value)}
            className={inputClass('contactNumber')}
            autoComplete="tel"
            inputMode="numeric"
            maxLength={11}
            aria-invalid={Boolean(errors.contactNumber)}
          />
          {errors.contactNumber ? (
            <span className="form-error">{errors.contactNumber}</span>
          ) : (
            <p className="form-hint">Used only for attendance related notices.</p>
          )}
        </div>
      </div>
    </div>
  );

  const renderStep3 = () => (
    <div className="auth-form">
      <div className="reg-verify-note">
        <span className="reg-note-icon">
          <Info size={16} />
        </span>
        <div>
          <strong>Your email domain sets your account type.</strong>
          <p>Registration only accepts official NU Dasma addresses.</p>
        </div>
      </div>

      <ul className="reg-domains">
        <li>
          <span className="reg-domain-icon"><GraduationCap size={17} /></span>
          <div>
            <strong>College students</strong>
            <code>@students.nu-dasma.edu.ph</code>
          </div>
        </li>
        <li>
          <span className="reg-domain-icon reg-domain-sky"><User size={17} /></span>
          <div>
            <strong>Senior high students</strong>
            <code>@shs.nu-dasma.edu.ph</code>
          </div>
        </li>
        <li>
          <span className="reg-domain-icon reg-domain-green"><ShieldCheck size={17} /></span>
          <div>
            <strong>Faculty and staff</strong>
            <code>@nu-dasma.edu.ph</code>
          </div>
        </li>
      </ul>

      <div className="auth-field">
        <label htmlFor="reg-email" className="form-label">
          Email address
        </label>
        <div className="auth-input-wrap has-icon">
          <Mail size={16} className="auth-input-icon" aria-hidden="true" />
          <input
            id="reg-email"
            type="email"
            placeholder="you@students.nu-dasma.edu.ph"
            value={formData.email}
            onChange={(e) => handleInputChange('email', e.target.value)}
            className={inputClass('email')}
            autoComplete="email"
            disabled={verificationSent}
            autoFocus={!verificationSent}
            aria-invalid={Boolean(errors.email)}
            aria-describedby="reg-email-hint"
          />
        </div>
        {errors.email ? (
          <span className="form-error">{errors.email}</span>
        ) : (
          <p className="form-hint" id="reg-email-hint">
            {verificationSent
              ? 'Email locked for this verification. Choose “Use a different email” below to change it.'
              : 'We will send a 6 digit verification code to this address.'}
          </p>
        )}
      </div>

      {verificationSent && (
        <>
          <div className="auth-field">
            <label htmlFor="reg-code" className="form-label">
              Verification code
            </label>
            <input
              id="reg-code"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              placeholder="000000"
              value={formData.verificationCode}
              onChange={(e) => handleInputChange('verificationCode', e.target.value.replace(/\D/g, '').slice(0, 6))}
              className={`form-input code-input ${errors.verificationCode ? 'has-error' : ''}`.trim()}
              maxLength={6}
              autoFocus
              aria-invalid={Boolean(errors.verificationCode)}
            />
            {errors.verificationCode && <span className="form-error">{errors.verificationCode}</span>}
            <p className="form-hint">
              The code expires in 5 minutes. Check your spam folder if it has not arrived.
            </p>
          </div>

          <div className="reg-verify-actions">
            <button
              type="button"
              className="reg-text-btn"
              onClick={sendVerificationCode}
              disabled={loading}
            >
              {loading ? 'Sending...' : 'Resend code'}
            </button>
            <button
              type="button"
              className="reg-text-btn"
              onClick={() => {
                setVerificationSent(false);
                setFormData((prev) => ({ ...prev, verificationCode: '' }));
                setErrors({});
                setNotice(null);
              }}
              disabled={loading}
            >
              Use a different email
            </button>
          </div>
        </>
      )}
    </div>
  );

  const renderStep4 = () => (
    <div className="auth-form">
      <div className="reg-account-type">
        <span className="reg-account-type-icon">
          <User size={18} />
        </span>
        <div>
          <span>Account type</span>
          <strong>{accountTypeLabel}</strong>
        </div>
        <span className="badge badge-primary">From email</span>
      </div>

      <div className="reg-grid">
        <div className="auth-field">
          <label htmlFor="reg-student-id" className="form-label">
            {formData.userType === 'faculty' ? 'Employee ID' : 'Student ID'}
            {formData.userType === 'faculty' && <span className="form-optional">Optional</span>}
          </label>
          <input
            id="reg-student-id"
            type="text"
            placeholder={formData.userType === 'faculty' ? 'e.g. EMP-2041' : 'e.g. 2024-00123'}
            value={formData.studentId}
            onChange={(e) => handleInputChange('studentId', e.target.value)}
            className={inputClass('studentId')}
            autoFocus
            aria-invalid={Boolean(errors.studentId)}
          />
          {errors.studentId && <span className="form-error">{errors.studentId}</span>}
        </div>

        <div className="auth-field">
          <label htmlFor="reg-program" className="form-label">
            {programLabel}
          </label>
          <select
            id="reg-program"
            value={formData.courseOrStrandOrDept}
            onChange={(e) => handleInputChange('courseOrStrandOrDept', e.target.value)}
            className={selectClass('courseOrStrandOrDept')}
            aria-invalid={Boolean(errors.courseOrStrandOrDept)}
          >
            <option value="">Select {programLabel.toLowerCase()}</option>
            {formData.userType === 'college' &&
              courses.map((course) => (
                <option key={course.id} value={course.id.toString()}>
                  {course.name}
                </option>
              ))}
            {formData.userType === 'shs' &&
              strands.map((strand) => (
                <option key={strand.id} value={strand.id.toString()}>
                  {strand.name}
                </option>
              ))}
            {formData.userType === 'faculty' &&
              departments.map((dept) => (
                <option key={dept.id} value={dept.id.toString()}>
                  {dept.department_name}
                </option>
              ))}
          </select>
          {errors.courseOrStrandOrDept && (
            <span className="form-error">{errors.courseOrStrandOrDept}</span>
          )}
        </div>
      </div>

      {(formData.userType === 'college' || formData.userType === 'shs') && (
        <div className="auth-field">
          <label htmlFor="reg-year" className="form-label">
            {formData.userType === 'shs' ? 'Grade level' : 'Year level'}
          </label>
          <select
            id="reg-year"
            value={formData.yearOrGrade}
            onChange={(e) => handleInputChange('yearOrGrade', e.target.value)}
            className={selectClass('yearOrGrade')}
            aria-invalid={Boolean(errors.yearOrGrade)}
          >
            <option value="">Select {formData.userType === 'shs' ? 'grade level' : 'year level'}</option>
            {formData.userType === 'college'
              ? years.map((year) => (
                  <option key={year.id} value={year.id.toString()}>
                    {year.year_name}
                  </option>
                ))
              : grades.map((grade) => (
                  <option key={grade.id} value={grade.id.toString()}>
                    {grade.grade_name}
                  </option>
                ))}
          </select>
          {errors.yearOrGrade && <span className="form-error">{errors.yearOrGrade}</span>}
        </div>
      )}

      <p className="auth-footnote">
        <Info size={14} />
        Your program and ID help moderators match you to the right attendance list.
      </p>
    </div>
  );

  const renderStep5 = () => (
    <div className="auth-form reg-camera-step">
      <div className="reg-camera-stage">
        {countdown !== null && (
          <div className="reg-countdown" aria-live="polite">
            <span className="reg-countdown-number">{countdown}</span>
            <span>Hold still and look at the camera</span>
          </div>
        )}

        <video ref={videoRef} autoPlay playsInline muted className="reg-camera-video" />
        <canvas ref={canvasRef} style={{ display: 'none' }} />

        {!videoStream && countdown === null && (
          <div className="reg-camera-placeholder">
            <span className="reg-camera-placeholder-icon">
              <Camera size={28} />
            </span>
            <strong>Camera preview</strong>
            <p>Allow camera access so your preview can appear here.</p>
          </div>
        )}

        <div className="reg-camera-guides" aria-hidden="true">
          <span />
          <span />
          <span />
          <span />
        </div>

        {videoStream && (
          <div
            className={`reg-pose-badge ${poseMatched ? 'is-matched' : ''} ${isCapturing ? 'is-active' : ''}`}
            data-pose={detectedPose}
            aria-live="polite"
          >
            <span className="reg-pose-badge-dot" />
            <span>
              {poseLoadError
                ? 'Live pose detection unavailable'
                : !poseDetectorReady
                  ? 'Loading live pose detection...'
                  : poseHint}
            </span>
          </div>
        )}

        {isCapturing && (
          <div className="reg-recording" aria-live="polite">
            <span className="reg-recording-dot" />
            <span>
              Capturing {capturedCount}/{TARGET_FRAMES} · {capturePrompt}
            </span>
          </div>
        )}
      </div>

      {isCapturing && (
        <div className="reg-capture-progress" aria-live="polite">
          <div className="reg-capture-bar">
            <span style={{ width: `${(capturedCount / TARGET_FRAMES) * 100}%` }} />
          </div>
          <span>
            {capturedCount} of {TARGET_FRAMES} frames · {capturePrompt}
          </span>
          <span className={`reg-capture-pose ${poseMatched ? 'is-matched' : ''}`}>
            {poseHint}
          </span>
        </div>
      )}

      {capturedCount > 0 && !isCapturing && formData.faceImages.length > 0 && (
        <div className="reg-capture-success" role="status">
          <span className="reg-capture-success-icon">
            <CheckCircle size={20} />
          </span>
          <div>
            <strong>{formData.faceImages.length} frames captured</strong>
            <p>Your guided face profile is ready for local quality and liveness checks.</p>
          </div>
        </div>
      )}

      <div className="reg-camera-tips">
        <h4>Before you start</h4>
        <ul>
          <li><Check size={14} /> Face the camera in a well lit room</li>
          <li><Check size={14} /> Keep your whole face centered and large in the frame</li>
          <li><Check size={14} /> Follow the prompts: center, turn left, turn right</li>
          <li><Check size={14} /> Frames are only captured while the requested pose is detected</li>
          <li><Check size={14} /> Capture may take longer than 3 seconds if a turn is not yet detected</li>
        </ul>
      </div>

      {formData.faceImages.length === 0 ? (
        <button
          type="button"
          className="btn btn-primary btn-lg reg-capture-btn"
          onClick={startCapturing}
          disabled={
            !videoStream ||
            !poseDetectorReady ||
            Boolean(poseLoadError) ||
            isCapturing ||
            countdown !== null
          }
        >
          {!poseDetectorReady && !poseLoadError ? (
            <>
              <span className="spinner" aria-hidden="true" />
              Loading live pose check...
            </>
          ) : isCapturing ? (
            <>
              <span className="spinner" aria-hidden="true" />
              Capturing {capturedCount}/{TARGET_FRAMES}
            </>
          ) : countdown !== null ? (
            `Starting in ${countdown}...`
          ) : poseLoadError ? (
            'Pose check unavailable'
          ) : (
            <>
              <Video size={18} />
              Start face capture
            </>
          )}
        </button>
      ) : (
        <div className="reg-capture-actions">
          <button type="button" className="btn btn-secondary" onClick={handleRecapture}>
            <RefreshCw size={16} />
            Capture again
          </button>
          <span>Happy with the capture? Finish registration below.</span>
        </div>
      )}
    </div>
  );

  const primaryLabel =
    currentStep === 5
      ? 'Complete registration'
      : currentStep === 4
        ? 'Continue to face capture'
        : currentStep === 3
          ? verificationSent
            ? 'Verify and continue'
            : 'Send verification code'
          : 'Continue';

  return (
    <AuthLayout wide>
      <div className="register-panel">
        <button type="button" className="auth-back-link" onClick={() => navigate('/login')}>
          <ArrowLeft size={16} />
          Back to sign in
        </button>

        <div className="reg-head">
          <div>
            <span className="reg-eyebrow">
              Step {currentStep} of 5 · {meta.short}
            </span>
            <h1>{meta.title}</h1>
            <p>{meta.subtitle}</p>
          </div>
          <span className="reg-head-icon">
            <StepIcon size={22} />
          </span>
        </div>

        {renderStepIndicator()}

        {notice && (
          <div
            className={`auth-alert auth-alert-${notice.type} reg-notice`}
            role={notice.type === 'error' ? 'alert' : 'status'}
          >
            {notice.type === 'error' ? <AlertCircle size={17} /> : <CheckCircle size={17} />}
            <span>{notice.text}</span>
          </div>
        )}

        <form
          className="register-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (!loading) handleNext();
          }}
          noValidate
        >
          <div className="reg-step-body" key={currentStep}>
            {currentStep === 1 && renderStep1()}
            {currentStep === 2 && renderStep2()}
            {currentStep === 3 && renderStep3()}
            {currentStep === 4 && renderStep4()}
            {currentStep === 5 && renderStep5()}
          </div>

          <div className="reg-actions">
            {currentStep > 1 ? (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={handleBack}
                disabled={loading}
              >
                <ArrowLeft size={16} />
                Back
              </button>
            ) : (
              <span className="reg-actions-spacer" />
            )}

            <button
              type="submit"
              className="btn btn-primary reg-next-btn"
              disabled={loading || (currentStep === 5 && formData.faceImages.length === 0)}
            >
              {loading ? (
                currentStep === 5 ? (
                  <span>Please wait...</span>
                ) : (
                  <>
                    <span className="spinner" aria-hidden="true" />
                    {currentStep === 3 && !verificationSent ? 'Sending...' : 'Checking...'}
                  </>
                )
              ) : (
                <>
                  {primaryLabel}
                  {currentStep === 5 ? <Check size={17} /> : <ArrowRight size={17} />}
                </>
              )}
            </button>
          </div>
        </form>

        {currentStep === 1 && (
          <p className="auth-switch reg-switch">
            Already have an account? <Link to="/login">Sign in</Link>
          </p>
        )}
      </div>

      {enrollmentModal && (
        <EnrollmentProgressModal
          status={enrollmentModal.status}
          percent={enrollmentModal.percent}
          title={enrollmentModal.title}
          message={enrollmentModal.message}
          detail={enrollmentModal.detail}
          actionLabel={enrollmentModal.actionLabel}
          onAction={handleModalAction}
        />
      )}
    </AuthLayout>
  );
};

export default RegisterPage;
