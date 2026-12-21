import { APP_NAME } from "@/lib/config";

/**
 * The full logo, switching to the dark version in dark mode. Under 40px
 * tall, use the mark instead (the icons in app/ already do).
 */
export function Logo({ height = 32, swoosh = "orange" }: { height?: number; swoosh?: "orange" | "pine" }) {
  const width = Math.round((height * 4380) / 1120);
  return (
    <picture>
      <source srcSet={`/brand/logo-${swoosh}-dark.svg`} media="(prefers-color-scheme: dark)" />
      <img src={`/brand/logo-${swoosh}.svg`} alt={APP_NAME} width={width} height={height} />
    </picture>
  );
}
