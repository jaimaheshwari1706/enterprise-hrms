import { useEffect, useRef, useState } from 'react';

export default function QrCameraScanner({ onDetected, disabled = false }) {
  const videoRef = useRef(null);
  const callbackRef = useRef(onDetected);
  const [state, setState] = useState('idle');
  const [message, setMessage] = useState('');
  useEffect(() => { callbackRef.current = onDetected; }, [onDetected]);

  useEffect(() => {
    if (disabled) return undefined;
    let stream;
    let timer;
    let stopped = false;
    let detector;
    const start = async () => {
      if (!('BarcodeDetector' in window)) {
        setState('unsupported');
        setMessage('This browser does not support built-in QR scanning. Paste the QR payload below instead.');
        return;
      }
      try {
        detector = new window.BarcodeDetector({ formats: ['qr_code'] });
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
        if (stopped) { stream.getTracks().forEach((track) => track.stop()); return; }
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
        setState('scanning');
        const scan = async () => {
          if (stopped || !videoRef.current) return;
          try {
            const codes = await detector.detect(videoRef.current);
            const value = codes.find((item) => item.rawValue)?.rawValue;
            if (value) {
              stopped = true;
              callbackRef.current?.(value);
              return;
            }
          } catch { /* camera frame may be temporarily unavailable */ }
          timer = window.setTimeout(scan, 350);
        };
        scan();
      } catch (error) {
        setState('error');
        setMessage(error?.message || 'Unable to access the camera. Check browser camera permissions.');
      }
    };
    start();
    return () => {
      stopped = true;
      if (timer) window.clearTimeout(timer);
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, [disabled]);

  if (disabled) return null;
  return (
    <div className="space-y-2">
      <video ref={videoRef} playsInline muted className={`${state === 'scanning' ? 'block' : 'hidden'} aspect-video w-full rounded-xl bg-slate-950 object-cover`} />
      {state !== 'scanning' && <div className="rounded-xl border border-dashed border-slate-300 p-5 text-center text-sm text-slate-500 dark:border-slate-700">{state === 'idle' ? 'Starting camera…' : message}</div>}
    </div>
  );
}
