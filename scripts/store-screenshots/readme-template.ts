export const readmeImageSize = { width: 600, height: 1304 };

export function renderReadmePage(captureUrl: string): string {
  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <style>
      body {
        margin: 0;
      }
      img {
        box-sizing: border-box;
        display: block;
        width: ${readmeImageSize.width}px;
        height: ${readmeImageSize.height}px;
        border: 2px solid rgb(128 128 128 / 0.45);
        border-radius: 76px;
      }
    </style>
  </head>
  <body>
    <img src="${captureUrl}" />
  </body>
</html>`;
}
