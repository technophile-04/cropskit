import { mockWallet } from "@cropskit/testing";
import { AccountPanel } from "@cropskit/ui";
import { beforeEach, expect, onTestFinished, test, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { connect } from "wagmi/actions";
import { ALICE, hasSlot, render, slot } from "./app.tsx";
import { scan } from "./scan.ts";

const locate = page.elementLocator.bind(page);

beforeEach(async () => {
  await page.viewport(1024, 1200);
  const { config } = render(<AccountPanel />, [mockWallet()]);
  await expect.poll(() => config.state.status).toBe("disconnected");
  const [connector] = config.connectors;
  if (!connector) throw new Error("No connector");
  await connect(config, { connector });
  await page.getByRole("button", { name: "Receive address" }).click();
  await expect.poll(() => hasSlot("receive-qr")).toBe(true);
});

/**
 * Moves the page down while the browser takes a picture, `times` times. As in a browser that already
 * measured the element, the picture is of where it was. Returns how many pictures were taken.
 */
function moveDuringPictures(times: number): () => number {
  const above = document.createElement("div");
  document.body.prepend(above);
  let taken = 0;
  const spy = vi.spyOn(page, "elementLocator").mockImplementation((element) => {
    const locator = locate(element);
    const take = locator.screenshot.bind(locator);
    vi.spyOn(locator, "screenshot").mockImplementation(async () => {
      taken += 1;
      if (taken > times) return take({ save: false });
      const { left, top, width, height } = element.getBoundingClientRect();
      const place = document.createElement("div");
      place.style.cssText = `position: fixed; left: ${left}px; top: ${top}px; width: ${width}px; height: ${height}px`;
      document.body.append(place);
      above.style.height = `${taken * 100}px`;
      const picture = await locate(place).screenshot({ save: false });
      place.remove();
      return picture;
    });
    return locator;
  });
  onTestFinished(() => {
    spy.mockRestore();
    above.remove();
  });
  return () => taken;
}

test("takes another picture when the code moved during the first", async () => {
  const taken = moveDuringPictures(1);
  expect(await scan(slot("receive-qr"))).toBe(ALICE);
  expect(taken()).toBe(2);
});

test("gives up on a code that never stops moving", async () => {
  moveDuringPictures(Infinity);
  await expect(scan(slot("receive-qr"))).rejects.toThrow("kept moving");
});
