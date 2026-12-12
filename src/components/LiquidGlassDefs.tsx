import { useMemo } from "react";

interface LiquidGlassDefsProps {
  enabled?: boolean;
}

function buildBevelDisplacementMap(): string {
  if (typeof document === "undefined") return "";

  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";

  const img = ctx.createImageData(size, size);
  const data = img.data;
  const bevel = 0.22;
  const outerFade = 0.04;

  const axisDisplacement = (u: number): number => {
    const dist = Math.min(u, 1 - u);
    if (dist >= bevel) return 0;

    // Suavizado en el 4% exterior para evitar artefactos oscuros en bordes
    const fadeIn =
      dist < outerFade
        ? Math.sin((dist / outerFade) * (Math.PI / 2))
        : 1;
    const t = (bevel - dist) / bevel;
    const mag = Math.pow(t, 1.45) * fadeIn;
    return u < 0.5 ? mag : -mag;
  };

  for (let y = 0; y < size; y++) {
    const ny = (y + 0.5) / size;
    const dy = axisDisplacement(ny);

    for (let x = 0; x < size; x++) {
      const nx = (x + 0.5) / size;
      const dx = axisDisplacement(nx);

      const idx = (y * size + x) * 4;
      data[idx] = Math.round(128 + dx * 127);
      data[idx + 1] = Math.round(128 + dy * 127);
      data[idx + 2] = 128;
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL("image/png");
}

export function LiquidGlassDefs({ enabled = true }: LiquidGlassDefsProps) {
  const mapUrl = useMemo(() => buildBevelDisplacementMap(), []);

  if (!enabled || !mapUrl) return null;

  return (
    <svg aria-hidden="true" className="liquid-glass-defs">
      <defs>
        <filter
          id="soniq-liquid-panel"
          x="0%"
          y="0%"
          width="100%"
          height="100%"
          colorInterpolationFilters="sRGB"
        >
          <feImage
            href={mapUrl}
            x="0%"
            y="0%"
            width="100%"
            height="100%"
            preserveAspectRatio="none"
            result="dispMap"
          />
          <feDisplacementMap
            in="SourceGraphic"
            in2="dispMap"
            scale="18"
            xChannelSelector="R"
            yChannelSelector="G"
          />
        </filter>

        <filter
          id="soniq-liquid-pill"
          x="0%"
          y="0%"
          width="100%"
          height="100%"
          colorInterpolationFilters="sRGB"
        >
          <feImage
            href={mapUrl}
            x="0%"
            y="0%"
            width="100%"
            height="100%"
            preserveAspectRatio="none"
            result="dispMap"
          />
          <feDisplacementMap
            in="SourceGraphic"
            in2="dispMap"
            scale="11"
            xChannelSelector="R"
            yChannelSelector="G"
          />
        </filter>
      </defs>
    </svg>
  );
}
