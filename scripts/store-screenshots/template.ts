import type { Device } from "./devices.ts";

function renderCaption(caption: string): string {
  return caption
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
}

interface PageOptions {
  device: Device;
  screenshot: string;
  caption: string;
  captureUrl: string;
  fontStylesheetUrls: string[];
}

export function renderPage({ device, screenshot, caption, captureUrl, fontStylesheetUrls }: PageOptions): string {
  const appWidth = device.app.widthByScreenshot?.[screenshot] ?? device.app.width;
  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    ${fontStylesheetUrls.map((url) => `<link rel="stylesheet" href="${url}" />`).join("\n")}
    <style>
      body {
        display: flex;
        justify-content: center;
        position: relative;
        margin: 0;
        height: ${device.canvas.height}px;
        overflow: hidden;
        background: #f3e8d3;
      }
      h1 {
        position: absolute;
        top: ${device.caption.top}px;
        width: ${device.caption.maxWidth}px;
        margin: 0;
        color: #1d4420;
        font: 400 ${device.caption.fontSize}px / ${device.caption.lineHeight}px "Source Sans 3", sans-serif;
        text-align: center;
      }
      strong {
        font-weight: 700;
      }
      img {
        position: absolute;
        top: ${device.app.top}px;
        width: ${appWidth}px;
        border-radius: ${device.app.cornerRadius}px;
        box-shadow:
          0 0.2vw 0.5vw rgb(0 0 0 / 0.08),
          0 1.4vw 2.8vw rgb(0 0 0 / 0.12),
          0 4.2vw 7.4vw rgb(0 0 0 / 0.16);
      }
    </style>
  </head>
  <body>
    <h1>${renderCaption(caption)}</h1>
    <img src="${captureUrl}" />
  </body>
</html>`;
}
