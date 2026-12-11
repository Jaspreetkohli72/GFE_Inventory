"use client";

import QRCode from "qrcode";

export interface PrintableQrItem {
  qrCode: string;
  title: string;
  subtitle?: string;
}

export async function printMultipleQrLabels(
  items: PrintableQrItem[],
  heading: string
): Promise<void> {
  if (items.length === 0) return;

  const rendered = await Promise.all(
    items.map(async (item) => ({
      ...item,
      dataUrl: await QRCode.toDataURL(item.qrCode, {
        width: 360,
        margin: 2,
        color: { dark: "#0f172a", light: "#ffffff" },
      }),
    }))
  );

  const win = window.open("", "_blank", "width=820,height=900");
  if (!win) return;

  const cardsHtml = rendered
    .map(
      (r) => `
      <div class="card">
        <img src="${r.dataUrl}" alt="${r.qrCode}" />
        <h3>${escapeHtml(r.title)}</h3>
        ${r.subtitle ? `<p class="sub">${escapeHtml(r.subtitle)}</p>` : ""}
        <p class="code">${escapeHtml(r.qrCode)}</p>
      </div>`
    )
    .join("");

  win.document.write(`<!doctype html>
<html>
  <head>
    <title>${escapeHtml(heading)}</title>
    <style>
      body { font-family: system-ui, -apple-system, sans-serif; margin: 20px; color: #0f172a; }
      h1 { font-size: 16px; margin: 0 0 16px; }
      .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); gap: 14px; }
      .card { border: 2px dashed #94a3b8; border-radius: 12px; padding: 14px; text-align: center; break-inside: avoid; }
      img { width: 150px; height: 150px; display: block; margin: 0 auto 8px; }
      h3 { margin: 0 0 2px; font-size: 14px; }
      .sub { margin: 0 0 2px; font-size: 11px; color: #475569; }
      .code { margin: 0; font-family: monospace; font-size: 11px; color: #334155; }
      @media print { .no-print { display: none; } body { margin: 8px; } }
    </style>
  </head>
  <body>
    <div class="no-print" style="margin-bottom:12px;display:flex;justify-content:space-between;align-items:center;">
      <h1>${escapeHtml(heading)} (${rendered.length} labels)</h1>
      <button onclick="window.print()" style="padding:8px 14px;border-radius:8px;border:none;background:#0f172a;color:#fff;font-weight:600;cursor:pointer;">Print Labels</button>
    </div>
    <div class="grid">${cardsHtml}</div>
    <script>window.onload = () => { window.print(); };</script>
  </body>
</html>`);
  win.document.close();
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
