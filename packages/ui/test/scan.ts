import jsQR from "jsqr";
import { page } from "vite-plus/test/browser";
import { settled } from "./app.tsx";

const ATTEMPTS = 5;

/** Reads the QR code off the screen, the way a phone's camera does. */
export async function scan(element: HTMLElement): Promise<string | undefined> {
  return read(await photograph(element));
}

/**
 * The browser measures the element first, and then takes a picture of that place. If the page moved
 * in between, such as when a panel above went away, the picture shows something else. The
 * retries can go once Vitest measures and captures an element in one step.
 */
async function photograph(element: HTMLElement): Promise<string> {
  const place = (): string => JSON.stringify(element.getBoundingClientRect());
  for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
    await settled();
    const before = place();
    const picture = await page.elementLocator(element).screenshot({ save: false });
    if (place() === before) return picture;
  }
  throw new Error(`The element kept moving during ${ATTEMPTS} pictures. Wait for it to settle.`);
}

async function read(base64: string): Promise<string | undefined> {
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
