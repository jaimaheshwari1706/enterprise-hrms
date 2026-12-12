import { useMemo } from 'react';
import QRCode from '../../vendor/qrcode/index.js';
import QRErrorCorrectLevel from '../../vendor/qrcode/QRErrorCorrectLevel.js';

export default function QrCodeSvg({ value, size = 240, title = 'Attendance QR code' }) {
  const matrix = useMemo(() => {
    if (!value) return null;
    const code = new QRCode(-1, QRErrorCorrectLevel.M);
    code.addData(String(value));
    code.make();
    return code.modules;
  }, [value]);
  if (!matrix) return null;
  const quiet = 4;
  const count = matrix.length + quiet * 2;
  const path = [];
  matrix.forEach((row, y) => row.forEach((dark, x) => {
    if (dark) path.push(`M${x + quiet},${y + quiet}h1v1h-1z`);
  }));
  return (
    <svg role="img" aria-label={title} viewBox={`0 0 ${count} ${count}`} width={size} height={size} shapeRendering="crispEdges" className="rounded-lg bg-white p-2">
      <rect width={count} height={count} fill="#fff" />
      <path d={path.join('')} fill="#111827" />
    </svg>
  );
}
