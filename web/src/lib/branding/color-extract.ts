import sharp from "sharp";
import type { ExtractedSwatch, ThemeTokens } from "@/db/schema";

type Oklch = { l: number; c: number; h: number };
type Rgb = { r: number; g: number; b: number };

function srgbToLinear(c: number): number {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}

function linearToSrgb(c: number): number {
  const clamped = Math.max(0, Math.min(1, c));
  const v =
    clamped <= 0.0031308
      ? 12.92 * clamped
      : 1.055 * Math.pow(clamped, 1 / 2.4) - 0.055;
  return Math.round(Math.max(0, Math.min(255, v * 255)));
}

export function hexToRgb(hex: string): Rgb {
  const clean = hex.replace("#", "");
  const full =
    clean.length === 3
      ? clean
          .split("")
          .map((ch) => ch + ch)
          .join("")
      : clean;
  const num = parseInt(full, 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

export function rgbToHex({ r, g, b }: Rgb): string {
  const toHex = (n: number) =>
    Math.max(0, Math.min(255, Math.round(n)))
      .toString(16)
      .padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

export function rgbToOklch({ r, g, b }: Rgb): Oklch {
  const lr = srgbToLinear(r);
  const lg = srgbToLinear(g);
  const lb = srgbToLinear(b);

  const l_ = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m_ = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s_ = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);

  const L = 0.2104542553 * l_ + 0.793617785 * m_ - 0.0040720468 * s_;
  const a = 1.9779984951 * l_ - 2.428592205 * m_ + 0.4505937099 * s_;
  const b_ = 0.0259040371 * l_ + 0.7827717662 * m_ - 0.808675766 * s_;

  const C = Math.sqrt(a * a + b_ * b_);
  let H = (Math.atan2(b_, a) * 180) / Math.PI;
  if (H < 0) H += 360;

  return { l: L, c: C, h: Number.isNaN(H) ? 0 : H };
}

export function oklchToRgb({ l, c, h }: Oklch): Rgb {
  const rad = (h * Math.PI) / 180;
  const a = c * Math.cos(rad);
  const b = c * Math.sin(rad);

  const l_ = l + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = l - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = l - 0.0894841775 * a - 1.291485548 * b;

  const l3 = l_ * l_ * l_;
  const m3 = m_ * m_ * m_;
  const s3 = s_ * s_ * s_;

  const lr = +4.0767416621 * l3 - 3.3077115913 * m3 + 0.2309699292 * s3;
  const lg = -1.2684380046 * l3 + 2.6097574011 * m3 - 0.3413193965 * s3;
  const lb = -0.0041960863 * l3 - 0.7034186147 * m3 + 1.707614701 * s3;

  return {
    r: linearToSrgb(lr),
    g: linearToSrgb(lg),
    b: linearToSrgb(lb),
  };
}

export function oklchToHex(oklch: Oklch): string {
  return rgbToHex(oklchToRgb(oklch));
}

function relativeLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  return (
    0.2126 * srgbToLinear(r) +
    0.7152 * srgbToLinear(g) +
    0.0722 * srgbToLinear(b)
  );
}

export function contrastRatio(hex1: string, hex2: string): number {
  const l1 = relativeLuminance(hex1);
  const l2 = relativeLuminance(hex2);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

function pickOnBrand(brandHex: string): string {
  const whiteContrast = contrastRatio(brandHex, "#ffffff");
  const darkContrast = contrastRatio(brandHex, "#12100e");
  return whiteContrast >= darkContrast ? "#ffffff" : "#12100e";
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function hueDistance(h1: number, h2: number): number {
  const d = Math.abs(h1 - h2) % 360;
  return d > 180 ? 360 - d : d;
}

export function generateThemePalettes(
  primaryHex: string,
  accentHex?: string,
): { lightTokens: ThemeTokens; darkTokens: ThemeTokens } {
  const primary = rgbToOklch(hexToRgb(primaryHex));
  const h = primary.h;
  const c = clamp(primary.c, 0.04, 0.22);

  const accentOklch = accentHex
    ? rgbToOklch(hexToRgb(accentHex))
    : { l: 0.55, c: clamp(c, 0.1, 0.18), h: (h + 35) % 360 };

  // Light Mode: crisp off-white tinted by primary hue, WCAG AA brand button
  let lightBrandL = clamp(primary.l, 0.42, 0.56);
  let lightBrandHex = oklchToHex({ l: lightBrandL, c, h });
  while (contrastRatio(lightBrandHex, "#ffffff") < 4.5 && lightBrandL > 0.3) {
    lightBrandL -= 0.02;
    lightBrandHex = oklchToHex({ l: lightBrandL, c, h });
  }

  const lightTokens: ThemeTokens = {
    canvas: oklchToHex({ l: 0.985, c: 0.004, h }),
    surface: "#ffffff",
    tile: oklchToHex({ l: 0.955, c: 0.008, h }),
    line: oklchToHex({ l: 0.89, c: 0.012, h }),
    ink: oklchToHex({ l: 0.18, c: 0.015, h }),
    muted: oklchToHex({ l: 0.48, c: 0.015, h }),
    brand: lightBrandHex,
    brandSoft: oklchToHex({ l: 0.93, c: Math.min(c, 0.05), h }),
    brandInk: oklchToHex({ l: 0.36, c: Math.min(c, 0.16), h }),
    onBrand: pickOnBrand(lightBrandHex),
    accent: oklchToHex({
      l: clamp(accentOklch.l, 0.42, 0.55),
      c: clamp(accentOklch.c, 0.08, 0.18),
      h: accentOklch.h,
    }),
  };

  // Dark Mode: deep tinted dark generalizing DAU's warm dark aesthetic
  const darkBrandL = clamp(Math.max(primary.l, 0.62), 0.60, 0.72);
  const darkBrandHex = oklchToHex({ l: darkBrandL, c: Math.min(c, 0.18), h });

  const darkTokens: ThemeTokens = {
    canvas: oklchToHex({ l: 0.16, c: 0.012, h }),
    surface: oklchToHex({ l: 0.20, c: 0.014, h }),
    tile: oklchToHex({ l: 0.24, c: 0.015, h }),
    line: oklchToHex({ l: 0.30, c: 0.016, h }),
    ink: oklchToHex({ l: 0.95, c: 0.008, h }),
    muted: oklchToHex({ l: 0.70, c: 0.015, h }),
    brand: darkBrandHex,
    brandSoft: oklchToHex({ l: 0.26, c: Math.min(c, 0.06), h }),
    brandInk: oklchToHex({ l: 0.78, c: Math.min(c, 0.16), h }),
    onBrand: pickOnBrand(darkBrandHex),
    accent: oklchToHex({
      l: clamp(accentOklch.l, 0.62, 0.74),
      c: clamp(accentOklch.c, 0.08, 0.18),
      h: accentOklch.h,
    }),
  };

  return { lightTokens, darkTokens };
}

export const DEFAULT_PALETTES = generateThemePalettes("#dc5050", "#2563eb");

export async function extractPaletteFromLogo(buffer: Buffer): Promise<{
  swatches: ExtractedSwatch[];
  primaryHex: string;
  accentHex: string;
}> {
  const { data } = await sharp(buffer)
    .resize(128, 128, { fit: "inside", withoutEnlargement: false })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const chromatic: Array<{ rgb: Rgb; oklch: Oklch }> = [];
  const opaque: Array<{ rgb: Rgb; oklch: Oklch }> = [];

  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    if (a < 128) continue;
    const rgb = { r: data[i], g: data[i + 1], b: data[i + 2] };
    const oklch = rgbToOklch(rgb);
    opaque.push({ rgb, oklch });
    if (oklch.l <= 0.94 && oklch.l >= 0.08 && oklch.c >= 0.04) {
      chromatic.push({ rgb, oklch });
    }
  }

  const samples = chromatic.length >= 20 ? chromatic : opaque;
  if (samples.length === 0) {
    return {
      swatches: [],
      primaryHex: "#dc5050",
      accentHex: "#2563eb",
    };
  }

  // Bucketed quantization in OKLCH (18 hue bins x 3 lightness bands)
  const buckets = new Map<
    string,
    { sumR: number; sumG: number; sumB: number; count: number; sumC: number }
  >();

  for (const s of samples) {
    const hBin = Math.floor(s.oklch.h / 20) % 18;
    const lBin = s.oklch.l < 0.35 ? 0 : s.oklch.l < 0.7 ? 1 : 2;
    const key = `${hBin}-${lBin}`;
    const b = buckets.get(key) ?? {
      sumR: 0,
      sumG: 0,
      sumB: 0,
      count: 0,
      sumC: 0,
    };
    b.sumR += s.rgb.r;
    b.sumG += s.rgb.g;
    b.sumB += s.rgb.b;
    b.sumC += s.oklch.c;
    b.count += 1;
    buckets.set(key, b);
  }

  const swatches: ExtractedSwatch[] = Array.from(buckets.values())
    .map((b) => {
      const avgRgb = {
        r: b.sumR / b.count,
        g: b.sumG / b.count,
        b: b.sumB / b.count,
      };
      const oklch = rgbToOklch(avgRgb);
      const avgC = b.sumC / b.count;
      const salience = b.count * (0.25 + avgC * 2.5);
      return {
        hex: rgbToHex(avgRgb),
        oklch: {
          l: Number(oklch.l.toFixed(3)),
          c: Number(oklch.c.toFixed(3)),
          h: Number(oklch.h.toFixed(1)),
        },
        salience: Math.round(salience),
      };
    })
    .sort((a, b) => b.salience - a.salience)
    .slice(0, 5);

  const primary = swatches[0];
  const primaryHex = primary?.hex ?? "#dc5050";
  const accentSwatch = swatches.find(
    (s) => hueDistance(s.oklch.h, primary.oklch.h) > 25,
  );
  const accentHex =
    accentSwatch?.hex ??
    oklchToHex({
      l: clamp(primary.oklch.l, 0.45, 0.6),
      c: clamp(primary.oklch.c, 0.08, 0.18),
      h: (primary.oklch.h + 35) % 360,
    });

  return { swatches, primaryHex, accentHex };
}
