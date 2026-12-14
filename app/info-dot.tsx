import { Info } from 'lucide-react';
/** Kis „i” jel: a magyarázó szöveg csak ráállva jelenik meg, így a felület letisztult marad. */
export default function InfoDot({ text }: { text: string }) {
  return (
    <span className="info-dot" tabIndex={0} aria-label={text}>
      <Info size={14} />
      <span className="info-tip" role="tooltip">
        {text}
      </span>
    </span>
  );
}
