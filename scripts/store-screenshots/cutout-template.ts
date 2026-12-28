import type { Cutout } from "./devices.ts";

export function renderPageWithoutCutout(captureUrl: string, cutout: Cutout): string {
  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <style>
      body {
        margin: 0;
      }
      img {
        display: block;
      }
      div {
        position: absolute;
        left: ${cutout.left}px;
        top: ${cutout.top}px;
        width: ${cutout.width}px;
        height: ${cutout.height}px;
        background: #fcfdf6;
      }
    </style>
  </head>
  <body>
    <img src="${captureUrl}" />
    <div></div>
  </body>
</html>`;
}
