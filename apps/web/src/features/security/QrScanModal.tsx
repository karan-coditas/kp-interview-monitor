import { useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { X, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { lookupByQr, type SecurityVisit } from './api';
import { ApiError } from '@/lib/api-client';

interface Props {
  token: string;
  onFound: (visit: SecurityVisit) => void;
  onClose: () => void;
}

export function QrScanModal({ token, onFound, onClose }: Props) {
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [scanning, setScanning] = useState(true);
  const [looking, setLooking] = useState(false);
  const containerId = 'qr-reader';

  useEffect(() => {
    const scanner = new Html5Qrcode(containerId);
    scannerRef.current = scanner;

    scanner
      .start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 250, height: 250 } },
        async (decodedText) => {
          if (looking) return;
          setLooking(true);
          setScanning(false);
          try {
            await scanner.stop();
            const visit = await lookupByQr(decodedText, token);
            onFound(visit);
          } catch (err) {
            if (err instanceof ApiError) {
              if (err.status === 404) setError('QR not found — this visit does not exist.');
              else if (err.status === 422) setError('Wrong-date QR — this QR is not valid for today.');
              else setError(`Error ${err.status}: please try again.`);
            } else {
              setError('Failed to look up QR. Please try again.');
            }
            setLooking(false);
            setScanning(true);
            // Restart scanner after error
            void scanner.start(
              { facingMode: 'environment' },
              { fps: 10, qrbox: { width: 250, height: 250 } },
              () => {},
              () => {},
            );
          }
        },
        () => {},
      )
      .catch((err: unknown) => {
        setError(`Camera unavailable: ${String(err)}`);
        setScanning(false);
      });

    return () => {
      scanner.stop().catch(() => {});
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60">
      <div className="relative w-full max-w-sm rounded-xl bg-background p-6 shadow-xl">
        <button
          onClick={onClose}
          className="absolute right-4 top-4 text-muted-foreground hover:text-foreground"
          aria-label="Close QR scanner"
        >
          <X className="h-5 w-5" />
        </button>

        <h2 className="mb-4 text-lg font-semibold">Scan Candidate QR</h2>

        <div id={containerId} className="overflow-hidden rounded-lg" />

        {looking && (
          <div className="mt-3 flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            Looking up visit…
          </div>
        )}

        {error && (
          <div className="mt-3 rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {error}
          </div>
        )}

        {scanning && !looking && (
          <p className="mt-3 text-center text-xs text-muted-foreground">
            Point the camera at the candidate's QR code
          </p>
        )}

        <Button variant="outline" className="mt-4 w-full" onClick={onClose}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
