import { KodaMark } from "./KodaMark";

interface CoverPlaceholderProps {
  size?: "sm" | "md" | "lg";
  round?: boolean;
}

const MARK_SIZE: Record<NonNullable<CoverPlaceholderProps["size"]>, number> = {
  sm: 20,
  md: 36,
  lg: 48,
};

export function CoverPlaceholder({
  size = "md",
  round = false,
}: CoverPlaceholderProps) {
  return (
    <div
      className={`cover-placeholder cover-placeholder--${size} ${
        round ? "cover-placeholder--round" : ""
      }`}
      aria-hidden="true"
    >
      <div className="cover-placeholder__halo" />
      <KodaMark size={MARK_SIZE[size]} className="cover-placeholder__mark" />
    </div>
  );
}
