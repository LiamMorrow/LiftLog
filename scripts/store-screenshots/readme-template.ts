const screen = { width: 600, height: 1304 };
const gap = 40;

export function getReadmeImageSize(screenCount: number) {
  return { width: screenCount * screen.width + (screenCount - 1) * gap, height: screen.height };
}

export function renderReadmePage(captureUrls: string[]): string {
  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <style>
      body {
        display: flex;
        gap: ${gap}px;
        margin: 0;
      }
      img {
        box-sizing: border-box;
        flex: none;
        width: ${screen.width}px;
        height: ${screen.height}px;
        border: 2px solid rgb(128 128 128 / 0.45);
        border-radius: 76px;
      }
    </style>
  </head>
  <body>
    ${captureUrls.map((url) => `<img src="${url}" />`).join("\n")}
  </body>
</html>`;
}
