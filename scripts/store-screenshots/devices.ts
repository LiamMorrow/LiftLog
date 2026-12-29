export interface Cutout {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface Device {
  name: string;
  captureFolder: string;
  canvas: { width: number; height: number };
  caption: { top: number; maxWidth: number; fontSize: number; lineHeight: number };
  app: { top: number; width: number; cornerRadius: number; widthByScreenshot?: Record<string, number> };
  cutout?: Cutout;
}

export const devices: Device[] = [
  {
    name: "iphone",
    captureFolder: "iPhone 18 Pro",
    canvas: { width: 1206, height: 2622 },
    caption: { top: 112, maxWidth: 1120, fontSize: 240, lineHeight: 250 },
    app: { top: 493, width: 1080, cornerRadius: 137, widthByScreenshot: { "post-workout": 1107 } },
    cutout: { left: 457, top: 38, width: 292, height: 118 },
  },
  {
    name: "iphone-duo",
    captureFolder: "iPhone Duo",
    canvas: { width: 1398, height: 2034 },
    caption: { top: 52, maxWidth: 1300, fontSize: 180, lineHeight: 190 },
    app: { top: 290, width: 1252, cornerRadius: 110 },
    cutout: { left: 1195, top: 84, width: 119, height: 119 },
  },
  {
    name: "ipad",
    captureFolder: "iPad Pro 13-inch (M5)",
    canvas: { width: 2064, height: 2752 },
    caption: { top: 82, maxWidth: 1900, fontSize: 250, lineHeight: 260 },
    app: { top: 420, width: 1880, cornerRadius: 50 },
  },
  {
    name: "android",
    captureFolder: "Pixel_9",
    canvas: { width: 2160, height: 3840 },
    caption: { top: 165, maxWidth: 2000, fontSize: 370, lineHeight: 385 },
    app: { top: 720, width: 1790, cornerRadius: 134 },
  },
];
