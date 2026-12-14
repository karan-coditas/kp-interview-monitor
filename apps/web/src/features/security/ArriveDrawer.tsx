import { useRef, useState, useCallback } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Camera, X, Loader2, RotateCcw } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  arriveVisit,
  presignUpload,
  uploadToPresignedUrl,
  type SecurityVisit,
} from './api';
import { ApiError } from '@/lib/api-client';

interface Props {
  visit: SecurityVisit;
  token: string;
  /** Called with the updated visit (move to verify) or null (just close). */
  onDone: (updated: SecurityVisit | null) => void;
  onClose: () => void;
}

type Step = 'camera' | 'override' | 'uploading' | 'arriving';

export function ArriveDrawer({ visit, token, onDone, onClose }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [step, setStep] = useState<Step>('camera');
  const [capturedBlob, setCapturedBlob] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [overrideReason, setOverrideReason] = useState('');
  const [cameraError, setCameraError] = useState<string | null>(null);

  // Start camera on mount
  const startCamera = useCallback(async () => {
    setCameraError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: 640, height: 480 },
      });
      streamRef.current = stream;
      if (videoRef.current) videoRef.current.srcObject = stream;
    } catch {
      setCameraError('Camera unavailable. Please allow camera access and try again.');
    }
  }, []);

  // Capture a frame from the video
  function capturePhoto() {
    const video = videoRef.current;
    if (!video) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 480;
    canvas.getContext('2d')?.drawImage(video, 0, 0);
    canvas.toBlob((blob) => {
      if (!blob) return;
      setCapturedBlob(blob);
      setPreviewUrl(canvas.toDataURL('image/jpeg'));
      // Stop stream after capture
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }, 'image/jpeg', 0.9);
  }

  function retake() {
    setCapturedBlob(null);
    setPreviewUrl(null);
    void startCamera();
  }

  const arriveMutation = useMutation({
    mutationFn: async () => {
      if (!capturedBlob) throw new Error('No photo captured');

      setStep('uploading');
      const { url, key } = await presignUpload('gate', token);
      await uploadToPresignedUrl(url, capturedBlob);

      setStep('arriving');
      return arriveVisit(
        visit.id,
        { gatePhotoKey: key, overrideReason: overrideReason.trim() || undefined },
        token,
      );
    },
    onSuccess: (updated) => {
      toast.success(`${visit.candidate.name} checked in — proceed to verify`);
      onDone(updated);
    },
    onError: (err) => {
      if (err instanceof ApiError && err.status === 400) {
        // Too early — need override reason
        setStep('override');
      } else {
        const msg = err instanceof ApiError
          ? (err.body as { message?: string })?.message ?? `Error ${err.status}`
          : 'Failed to check in. Please try again.';
        toast.error(msg);
        setStep('camera');
      }
    },
  });

  // Init camera on first render
  const [cameraStarted, setCameraStarted] = useState(false);
  if (!cameraStarted) {
    setCameraStarted(true);
    void startCamera();
  }

  const isLoading = step === 'uploading' || step === 'arriving' || arriveMutation.isPending;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-center">
      <div className="w-full max-w-md rounded-t-2xl bg-background p-6 shadow-xl sm:rounded-2xl">
        {/* Header */}
        <div className="mb-4 flex items-start justify-between">
          <div>
            <h2 className="text-lg font-semibold">Gate Check-in</h2>
            <p className="text-sm text-muted-foreground">{visit.candidate.name}</p>
          </div>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground" aria-label="Close">
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Camera / photo preview */}
        {step !== 'override' && (
          <div className="relative overflow-hidden rounded-lg bg-black aspect-video">
            {!previewUrl ? (
              <>
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="h-full w-full object-cover"
                  onCanPlay={() => void videoRef.current?.play()}
                />
                {cameraError && (
                  <div className="absolute inset-0 flex items-center justify-center bg-black/70 p-4 text-center text-sm text-white">
                    {cameraError}
                  </div>
                )}
              </>
            ) : (
              <img src={previewUrl} alt="Captured gate photo" className="h-full w-full object-cover" />
            )}
          </div>
        )}

        {/* Override reason form */}
        {step === 'override' && (
          <div className="space-y-3">
            <p className="rounded-md bg-yellow-50 px-3 py-2 text-sm text-yellow-800 dark:bg-yellow-900/20 dark:text-yellow-300">
              Candidate arrived outside the check-in window. Provide a reason to proceed.
            </p>
            <textarea
              className="w-full rounded-md border p-2 text-sm focus:outline-none focus:ring-1 focus:ring-ring"
              rows={3}
              placeholder="Override reason…"
              value={overrideReason}
              onChange={(e) => setOverrideReason(e.target.value)}
            />
          </div>
        )}

        {/* Actions */}
        <div className="mt-4 flex gap-2">
          {!previewUrl && step === 'camera' && !cameraError && (
            <Button className="flex-1" onClick={capturePhoto} disabled={isLoading}>
              <Camera className="mr-2 h-4 w-4" />
              Capture Photo
            </Button>
          )}

          {previewUrl && step === 'camera' && (
            <>
              <Button variant="outline" onClick={retake} disabled={isLoading}>
                <RotateCcw className="mr-1.5 h-4 w-4" />
                Retake
              </Button>
              <Button className="flex-1" onClick={() => arriveMutation.mutate()} disabled={isLoading}>
                {isLoading ? (
                  <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> {step === 'uploading' ? 'Uploading…' : 'Checking in…'}</>
                ) : (
                  'Confirm Check-in'
                )}
              </Button>
            </>
          )}

          {step === 'override' && (
            <>
              <Button variant="outline" onClick={() => setStep('camera')}>Back</Button>
              <Button
                className="flex-1"
                onClick={() => arriveMutation.mutate()}
                disabled={!overrideReason.trim() || isLoading}
              >
                {isLoading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                Submit Override
              </Button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
