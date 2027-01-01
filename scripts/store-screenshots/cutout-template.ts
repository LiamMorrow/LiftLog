import type { Cutout } from "./devices.ts";

/** Covers the cutout with the colour of the pixel beside it. */
export function renderPageWithoutCutout(captureUrl: string, cutout: Cutout): string {
  const pixel = { left: cutout.left - 8, top: cutout.top + cutout.height / 2 };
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
      .cover {
        position: absolute;
        left: ${cutout.left}px;
        top: ${cutout.top}px;
        width: ${cutout.width}px;
        height: ${cutout.height}px;
        object-fit: fill;
        object-view-box: xywh(${pixel.left}px ${pixel.top}px 1px 1px);
      }
    </style>
  </head>
  <body>
    <img src="${captureUrl}" />
    <img class="cover" src="${captureUrl}" />
  </body>
</html>`;
}
