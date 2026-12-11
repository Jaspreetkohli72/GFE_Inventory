"use client";

import jsQR from "jsqr";
import {
  BarcodeFormat,
  BinaryBitmap,
  DecodeHintType,
  GlobalHistogramBinarizer,
  HTMLCanvasElementLuminanceSource,
  HybridBinarizer,
  InvertedLuminanceSource,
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

async function loadImageSource(file: File): Promise<LoadedSource> {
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
      // Fallback to <img> element below
    }
  }

  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () =>
        reject(
          new Error(
            "Could not load this image format. Try taking a photo directly with Snap Photo."
          )
        );
      el.src = url;
    });

    if (typeof img.decode === "function") {
      await img.decode().catch(() => {});
    }

    return {
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
      drawTo: (ctx, sx, sy, sw, sh, dw, dh) => {
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, dw, dh);
      },
      cleanup: () => URL.revokeObjectURL(url),
    };
  } catch (err) {
    URL.revokeObjectURL(url);
    throw err;
  }
}

function renderPassToCanvas(
  src: LoadedSource,
  maxDim: number,
  cropRatio = 1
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
    src.drawTo(ctx, sx, sy, sw, sh, dw, dh);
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

function tryZxingOnCanvas(canvas: HTMLCanvasElement): string | null {
  const reader = getZxingReader();
  const luminance = new HTMLCanvasElementLuminanceSource(canvas);

  const sources = [
    luminance,
    new InvertedLuminanceSource(luminance),
  ];

  for (const source of sources) {
    try {
      const result = reader.decodeWithState(
        new BinaryBitmap(new HybridBinarizer(source))
      );
      if (result?.getText()?.trim()) return result.getText().trim();
    } catch {
      // try GlobalHistogramBinarizer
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

export async function decodeCodeFromPhoto(file: File): Promise<string> {
  const src = await loadImageSource(file);

  try {
    // Pass 1: Fast 900px full frame (handles most QR & barcodes in ~50-120ms)
    const canvas900 = renderPassToCanvas(src, 900, 1);

    if (typeof window !== "undefined" && "BarcodeDetector" in window) {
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
        const hits = await new Detector().detect(canvas900);
        const nativeHit = hits.find((h) => h.rawValue?.trim())?.rawValue?.trim();
        if (nativeHit) return nativeHit;
      } catch {
        // continue
      }
    }

    const qr1 = tryJsQrOnCanvas(canvas900);
    if (qr1) return qr1;

    const zx1 = tryZxingOnCanvas(canvas900);
    if (zx1) return zx1;

    // Pass 2: Center 60% crop at 750px (great for smaller labels inside a wide camera frame)
    const canvasCrop = renderPassToCanvas(src, 750, 0.6);
    const qr2 = tryJsQrOnCanvas(canvasCrop);
    if (qr2) return qr2;

    const zx2 = tryZxingOnCanvas(canvasCrop);
    if (zx2) return zx2;

    // Pass 3: Higher resolution 1400px pass only if photo was large & dense
    if (Math.max(src.width, src.height) > 1200) {
      const canvas1400 = renderPassToCanvas(src, 1400, 1);
      const qr3 = tryJsQrOnCanvas(canvas1400);
      if (qr3) return qr3;

      const zx3 = tryZxingOnCanvas(canvas1400);
      if (zx3) return zx3;
    }

    throw new Error(
      "Could not detect a QR code or barcode in that photo. Try filling the frame with the code in bright light."
    );
  } finally {
    src.cleanup();
  }
}
