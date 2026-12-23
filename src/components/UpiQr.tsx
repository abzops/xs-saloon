import qrcode from 'qrcode-generator';
import { useMemo } from 'react';
import { upiLink } from '../lib/bill';
import { useText } from '../features/easy/text';
import { formatINR } from '../lib/money';

/** Scan-to-pay code for the salon's own UPI ID. Money goes straight to the salon. */
export function UpiQr({ vpa, name, paise, note }: { vpa: string; name: string; paise: number; note: string }) {
  const { t } = useText();
  const { path, n } = useMemo(() => {
    const qr = qrcode(0, 'M');
    qr.addData(upiLink(vpa, name, paise, note));
    qr.make();
    const count = qr.getModuleCount();
    let d = '';
    for (let y = 0; y < count; y++) for (let x = 0; x < count; x++) if (qr.isDark(y, x)) d += `M${x + 4} ${y + 4}h1v1h-1z`;
    return { path: d, n: count + 8 };
  }, [vpa, name, paise, note]);
  return (
    <figure className="upi-qr">
      <svg viewBox={`0 0 ${n} ${n}`} role="img" aria-label={t('upiCode', formatINR(paise))} shapeRendering="crispEdges">
        <rect width={n} height={n} fill="#fff" /><path d={path} fill="#000" />
      </svg>
      <figcaption><b className="num">{formatINR(paise)}</b><span className="muted">{t('scan')}</span></figcaption>
    </figure>
  );
}
