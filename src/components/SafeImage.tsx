import { Image as ImageIcon } from "lucide-react";
import { useEffect, useState } from "react";

interface SafeImageProps {
  src: string | null;
  alt: string;
  className?: string;
  fallbackTitle?: string;
  fallbackSubtitle?: string;
}

export function SafeImage({
  src,
  alt,
  className = "",
  fallbackTitle = "لوحة بدون صورة بعد",
  fallbackSubtitle = "ارفع صورة أو استخدم المواصفة المجمّعة لتوليدها",
}: SafeImageProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center gap-2 bg-subtle text-muted p-6 text-center select-none ${className}`}
      >
        <ImageIcon className="w-7 h-7 opacity-60" strokeWidth={1.5} />
        <p className="text-sm font-medium text-ink">{fallbackTitle}</p>
        <p className="text-xs max-w-xs leading-relaxed">{fallbackSubtitle}</p>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
