import jsQR from "jsqr";
import { page } from "vite-plus/test/browser";
import { settled } from "./app.tsx";

/** Reads the QR code off the screen, the way a phone's camera does. */
export async function scan(element: HTMLElement): Promise<string | undefined> {
  await settled();
  const { base64 } = await page.elementLocator(element).screenshot({ base64: true });
  const image = new Image();
  image.src = `data:image/png;base64,${base64}`;
  await image.decode();
  const canvas = new OffscreenCanvas(image.width, image.height);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("No canvas");
  context.drawImage(image, 0, 0);
  const { data, width, height } = context.getImageData(0, 0, image.width, image.height);
  return jsQR(data, width, height)?.data;
}
