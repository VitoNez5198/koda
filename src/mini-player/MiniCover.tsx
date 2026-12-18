import { useEffect, useState } from "react";

interface MiniCoverProps {
  thumbnailUrl?: string;
  coverGradient?: string;
  className?: string;
  iconSize?: number;
}

export function MiniCover({
  thumbnailUrl,
  coverGradient = "linear-gradient(135deg, #272d42 0%, #151926 100%)",
  className = "",
  iconSize = 20,
}: MiniCoverProps) {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [thumbnailUrl]);

  if (thumbnailUrl && !imgError) {
    return (
      <img
        src={thumbnailUrl}
        alt=""
        loading="lazy"
        decoding="async"
        draggable={false}
        className={`mp-cover-img ${className}`}
        onError={() => setImgError(true)}
      />
    );
  }

  return (
    <div
      className={`mp-cover-fallback ${className}`}
      style={{ background: coverGradient }}
      aria-hidden="true"
    >
      <span className="material-symbol" style={{ fontSize: iconSize }}>
        music_note
      </span>
    </div>
  );
}
