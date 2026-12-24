"use client";

import QRCode from "qrcode";

export interface PrintableQrItem {
  qrCode: string;
  title: string;
  subtitle?: string;
}

export async function printMultipleQrLabels(
  items: PrintableQrItem[],
  heading: string,
  preOpenedWindow?: Window | null
): Promise<void> {
  if (items.length === 0) {
    preOpenedWindow?.close();
    return;
  }

  // Use pre-opened window if caller awaited async data, otherwise open synchronously
  const win =
    preOpenedWindow || window.open("", "_blank", "width=820,height=900");
  if (!win) {
    throw new Error(
      "Popup blocked by browser. Please allow popups for this site to print QR labels."
    );
  }

  if (!preOpenedWindow) {
    win.document.write(
      `<!doctype html><html><head><title>${escapeHtml(heading)}</title></head><body style="font-family:system-ui,sans-serif;padding:24px;color:#0f172a;">Generating ${items.length} QR label(s)...</body></html>`
    );
  }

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

  const cardsHtml = rendered
    .map(
      (r) => `
      <div class="card">
        <img src="${r.dataUrl}" alt="${escapeHtml(r.qrCode)}" />
        <div class="label">
          <h3>${escapeHtml(r.title)}</h3>
          ${r.subtitle ? `<p class="sub">${escapeHtml(r.subtitle)}</p>` : ""}
          <p class="code">${escapeHtml(r.qrCode)}</p>
        </div>
      </div>`
    )
    .join("");

  win.document.open();
  win.document.write(`<!doctype html>
<html>
  <head>
    <title>${escapeHtml(heading)}</title>
    <style>
      * { box-sizing: border-box; }
      body { font-family: system-ui, -apple-system, sans-serif; margin: 20px; color: #0f172a; background: #fff; }
      h1 { font-size: 16px; margin: 0; }
      .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(175px, 1fr)); gap: 12px; }
      .card { border: 2px solid #0f172a; border-radius: 10px; padding: 12px; text-align: center; break-inside: avoid; page-break-inside: avoid; display: flex; flex-direction: column; align-items: center; }
      img { width: 145px; height: 145px; display: block; margin: 0 auto 10px; }
      .label { width: 100%; border-top: 1px solid #cbd5e1; padding-top: 8px; }
      h3 { margin: 0 0 3px; font-size: 13px; font-weight: 700; line-height: 1.25; word-break: break-word; }
      .sub { margin: 0 0 2px; font-size: 10px; color: #475569; }
      .code { margin: 0; font-family: monospace; font-size: 10px; color: #334155; }
      @media print {
        .no-print { display: none !important; }
        body { margin: 6mm; }
        .grid { grid-template-columns: repeat(4, 1fr); gap: 8px; }
      }
    </style>
  </head>
  <body>
    <div class="no-print" style="margin-bottom:14px;display:flex;justify-content:space-between;align-items:center;">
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
