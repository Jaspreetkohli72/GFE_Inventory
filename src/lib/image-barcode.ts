"use client";

import jsQR from "jsqr";
import {
  BarcodeFormat,
  BinaryBitmap,
  DecodeHintType,
  GlobalHistogramBinarizer,
  HTMLCanvasElementLuminanceSource,
  HybridBinarizer,
  MultiFormatReader,
} from "@zxing/library";

interface LoadedSource {
  width: number;
  height: number;
  drawTo: (
    ctx: CanvasRenderingContext2D,
    sx: number,
    sy: number,
    sw: number,
    sh: number,
    dw: number,
    dh: number
  ) => void;
  cleanup: () => void;
}

/**
 * Prefer native <img> decoding first because iOS Safari/PWA reliably applies
 * EXIF orientation and handles large HEIC->JPEG camera captures via <img>,
 * whereas createImageBitmap() can fail or drop orientation on some iOS versions.
 */
async function loadImageSource(file: File): Promise<LoadedSource> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("img_load_failed"));
      el.src = url;
    });

    if (typeof img.decode === "function") {
      await img.decode().catch(() => {});
    }

    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;
    if (w > 0 && h > 0) {
      return {
        width: w,
        height: h,
        drawTo: (ctx, sx, sy, sw, sh, dw, dh) => {
          ctx.drawImage(img, sx, sy, sw, sh, 0, 0, dw, dh);
        },
        cleanup: () => URL.revokeObjectURL(url),
      };
    }
  } catch {
    URL.revokeObjectURL(url);
  }

  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file);
      if (bitmap.width > 0 && bitmap.height > 0) {
        return {
          width: bitmap.width,
          height: bitmap.height,
          drawTo: (ctx, sx, sy, sw, sh, dw, dh) => {
            ctx.drawImage(bitmap, sx, sy, sw, sh, 0, 0, dw, dh);
          },
          cleanup: () => bitmap.close(),
        };
      }
      bitmap.close();
    } catch {
      // fall through
    }
  }

  throw new Error(
    "Could not open that image format on this device. Try taking a fresh photo with Snap Photo."
  );
}

function renderPassToCanvas(
  src: LoadedSource,
  maxDim: number,
  cropRatio = 1,
  boostContrast = false
): HTMLCanvasElement {
  const sw = Math.max(1, Math.round(src.width * cropRatio));
  const sh = Math.max(1, Math.round(src.height * cropRatio));
  const sx = Math.round((src.width - sw) / 2);
  const sy = Math.round((src.height - sh) / 2);

  const scale = Math.min(1, maxDim / Math.max(sw, sh));
  const dw = Math.max(1, Math.round(sw * scale));
  const dh = Math.max(1, Math.round(sh * scale));

  const canvas = document.createElement("canvas");
  canvas.width = dw;
  canvas.height = dh;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (ctx) {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, dw, dh);
    if (boostContrast && "filter" in ctx) {
      ctx.filter = "grayscale(100%) contrast(160%)";
    }
    src.drawTo(ctx, sx, sy, sw, sh, dw, dh);
    ctx.filter = "none";
  }
  return canvas;
}

function tryJsQrOnCanvas(canvas: HTMLCanvasElement): string | null {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const result = jsQR(imageData.data, imageData.width, imageData.height, {
    inversionAttempts: "attemptBoth",
  });
  return result?.data?.trim() || null;
}

let sharedReader: MultiFormatReader | null = null;

function getZxingReader(): MultiFormatReader {
  if (sharedReader) return sharedReader;
  const reader = new MultiFormatReader();
  const hints = new Map<DecodeHintType, unknown>();
  hints.set(DecodeHintType.TRY_HARDER, true);
  hints.set(DecodeHintType.POSSIBLE_FORMATS, [
    BarcodeFormat.QR_CODE,
    BarcodeFormat.CODE_128,
    BarcodeFormat.CODE_39,
    BarcodeFormat.CODE_93,
    BarcodeFormat.EAN_13,
    BarcodeFormat.EAN_8,
    BarcodeFormat.UPC_A,
    BarcodeFormat.UPC_E,
    BarcodeFormat.ITF,
    BarcodeFormat.DATA_MATRIX,
    BarcodeFormat.CODABAR,
  ]);
  reader.setHints(hints);
  sharedReader = reader;
  return reader;
}

function tryZxingOnCanvas(
  canvas: HTMLCanvasElement,
  tryRotated = false
): string | null {
  const reader = getZxingReader();
  const base = new HTMLCanvasElementLuminanceSource(canvas);
  const sources = tryRotated ? [base, base.rotateCounterClockwise()] : [base];

  for (const source of sources) {
    try {
      const result = reader.decodeWithState(
        new BinaryBitmap(new HybridBinarizer(source))
      );
      if (result?.getText()?.trim()) return result.getText().trim();
    } catch {
      // try histogram binarizer
    }

    try {
      const result = reader.decodeWithState(
        new BinaryBitmap(new GlobalHistogramBinarizer(source))
      );
      if (result?.getText()?.trim()) return result.getText().trim();
    } catch {
      // continue
    }
  }

  return null;
}

async function tryNativeDetector(
  canvas: HTMLCanvasElement
): Promise<string | null> {
  if (typeof window === "undefined" || !("BarcodeDetector" in window)) {
    return null;
  }
  try {
    const Detector = (
      window as unknown as {
        BarcodeDetector: new () => {
          detect: (
            img: ImageBitmapSource
          ) => Promise<Array<{ rawValue?: string }>>;
        };
      }
    ).BarcodeDetector;
    const hits = await new Detector().detect(canvas);
    return hits.find((h) => h.rawValue?.trim())?.rawValue?.trim() || null;
  } catch {
    return null;
  }
}

export async function decodeCodeFromPhoto(file: File): Promise<string> {
  const src = await loadImageSource(file);

  try {
    // Pass 1: 900px full frame
    const cFull = renderPassToCanvas(src, 900, 1);
    const hit1 =
      (await tryNativeDetector(cFull)) ||
      tryJsQrOnCanvas(cFull) ||
      tryZxingOnCanvas(cFull, true);
    if (hit1) return hit1;

    // Pass 2: 50% center crop (preserves detail for small barcodes/QRs in 12MP+ photos)
    const cMid = renderPassToCanvas(src, 900, 0.5);
    const hit2 =
      (await tryNativeDetector(cMid)) ||
      tryJsQrOnCanvas(cMid) ||
      tryZxingOnCanvas(cMid, true);
    if (hit2) return hit2;

    // Pass 3: 32% tight center crop with contrast boost (for glare / distant labels)
    const cTight = renderPassToCanvas(src, 800, 0.32, true);
    const hit3 = tryJsQrOnCanvas(cTight) || tryZxingOnCanvas(cTight, true);
    if (hit3) return hit3;

    throw new Error(
      `Could not detect a QR code or barcode (${src.width}x${src.height}). Move closer so the label fills the center of the photo.`
    );
  } finally {
    src.cleanup();
  }
}
