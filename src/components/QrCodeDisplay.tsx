"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Download, Printer } from "lucide-react";

interface QrCodeDisplayProps {
  value: string;
  title: string;
  subtitle?: string;
  size?: number;
}

export function QrCodeDisplay({
  value,
  title,
  subtitle,
  size = 180,
}: QrCodeDisplayProps) {
  const [dataUrl, setDataUrl] = useState<string>("");

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(value, {
      width: size * 2,
      margin: 2,
      color: { dark: "#0f172a", light: "#ffffff" },
    })
      .then((url) => {
        if (active) setDataUrl(url);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [value, size]);

  const handleDownload = () => {
    if (!dataUrl) return;
    const link = document.createElement("a");
    link.href = dataUrl;
    link.download = `${value}.png`;
    link.click();
  };

  const handlePrint = () => {
    if (!dataUrl) return;
    const win = window.open("", "_blank", "width=420,height=520");
    if (!win) return;
    win.document.write(`<!doctype html>
<html>
  <head>
    <title>${title} — ${value}</title>
    <style>
      body { font-family: system-ui, sans-serif; display:flex; align-items:center; justify-content:center; min-height:100vh; margin:0; }
      .label { border:2px dashed #94a3b8; padding:20px 28px; text-align:center; border-radius:12px; }
      img { width:220px; height:220px; display:block; margin:0 auto 10px; }
      h2 { margin:0 0 4px; font-size:18px; }
      p { margin:0; color:#475569; font-size:13px; font-family:monospace; }
    </style>
  </head>
  <body>
    <div class="label">
      <img src="${dataUrl}" alt="${value}" />
      <h2>${title}</h2>
      ${subtitle ? `<p style="margin-bottom:4px;font-family:sans-serif;">${subtitle}</p>` : ""}
      <p>${value}</p>
    </div>
    <script>window.onload = () => { window.print(); };</script>
  </body>
</html>`);
    win.document.close();
  };

  return (
    <div className="flex flex-col items-center gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
      {dataUrl ? (
        <img
          src={dataUrl}
          alt={`QR code for ${value}`}
          width={size}
          height={size}
          className="rounded-lg border border-slate-100 bg-white p-1"
        />
      ) : (
        <div
          style={{ width: size, height: size }}
          className="animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800"
        />
      )}
      <div className="text-center">
        <p className="text-sm font-semibold text-slate-900 dark:text-white">
          {title}
        </p>
        {subtitle && (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {subtitle}
          </p>
        )}
        <p className="mt-0.5 font-mono text-xs text-slate-600 dark:text-slate-300">
          {value}
        </p>
      </div>
      <div className="flex w-full gap-2">
        <button
          type="button"
          onClick={handlePrint}
          className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700"
        >
          <Printer className="h-3.5 w-3.5" />
          Print
        </button>
        <button
          type="button"
          onClick={handleDownload}
          className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-slate-900 dark:bg-amber-500 px-3 py-2 text-xs font-medium text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-amber-400"
        >
          <Download className="h-3.5 w-3.5" />
          Save PNG
        </button>
      </div>
    </div>
  );
}
