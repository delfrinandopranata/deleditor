/** A new Logo block lands at its natural width up to this, so a wide wordmark is not left at a 40 px square. */
export const LOGO_DEFAULT_WIDTH_PX = 160;

/** An inline image lands at its natural width up to this, so a few of them still share one line. */
export const INLINE_IMAGE_DEFAULT_WIDTH_PX = 120;

const MEASURE_TIMEOUT_MS = 5000;

export interface ImageSize {
  width: number;
  height: number;
}

/** Whole-pixel size at `min(natural width, maxWidth)`, keeping the picture's proportions. */
export const fitWithinWidth = (natural: ImageSize, maxWidth: number): ImageSize => {
  const width = Math.min(natural.width, maxWidth);

  return { width, height: Math.max(1, Math.round((width * natural.height) / natural.width)) };
};

/** The picture's own pixel size, or null when it cannot be read, so the caller inserts it unsized. */
export const measureImage = (src: string): Promise<ImageSize | null> =>
  new Promise((resolve) => {
    const image = new Image();
    const timer = window.setTimeout(() => resolve(null), MEASURE_TIMEOUT_MS);

    image.onload = () => {
      window.clearTimeout(timer);
      resolve(image.naturalWidth > 0 ? { width: image.naturalWidth, height: image.naturalHeight } : null);
    };
    image.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    image.src = src;
  });
