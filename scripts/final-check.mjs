import { chromium } from "playwright";
import assert from "node:assert/strict";

const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox", "--enable-webgl", "--ignore-gpu-blocklist", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({ viewport: { width: 1100, height: 700 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => { if (message.type() === "error") errors.push(message.text().slice(0, 1800)); });
  await page.goto(process.env.URL || "http://127.0.0.1:4173/", { waitUntil: "domcontentloaded", timeout: 180000 });
  await page.getByRole("button", { name: "Enter walkthrough", exact: true }).click();
  await page.waitForFunction(() => window.__DIKU__?.started, null, { timeout: 180000 });
  await page.waitForTimeout(3000);

  const brightness = await page.evaluate(async () => {
    const engine = window.__DIKU__;
    const gl = engine.renderer.getContext();
    const sample = () => {
      engine.built.update(engine.clock, 0.05, engine.player.x, engine.player.feetY, engine.player.z);
      engine.built.setOcclusionView(engine.camera);
      engine.renderer.render(engine.built.scene, engine.camera);
      const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
      const pixels = new Uint8Array(4 * 64 * 64);
      gl.readPixels(Math.floor(w / 2) - 32, Math.floor(h / 2) - 32, 64, 64, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      let sum = 0, lit = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        const v = (pixels[i] + pixels[i + 1] + pixels[i + 2]) / 3;
        sum += v; if (v > 20) lit++;
      }
      return { mean: sum / (pixels.length / 4), litFraction: lit / (pixels.length / 4) };
    };
    engine.setTimeOfDay("afternoon");
    await new Promise((r) => setTimeout(r, 700));
    const day = sample();
    engine.setTimeOfDay("night");
    await new Promise((r) => setTimeout(r, 2200));
    const night = sample();
    engine.setTimeOfDay("day");
    await new Promise((r) => setTimeout(r, 900));
    return { day, night };
  });
  console.log("BRIGHTNESS", JSON.stringify(brightness));
  assert.ok(brightness.day.mean > 12 && brightness.day.litFraction > 0.5, "Daylight view is not black");
  assert.ok(brightness.night.mean > 9 && brightness.night.litFraction > 0.4, "Night view is not black");

  const systems = await page.evaluate(() => {
    const engine = window.__DIKU__, scene = engine.built.scene;
    const ocean = scene.getObjectByName("beach-crystal-water");
    const boot = scene.getObjectByName("snow-boot-footprints");
    const cove = scene.getObjectByName("warm-cove-ambient-lighting");
    return {
      cinematicPostGone: !("cinematic" in engine),
      animatedGrainGone: !document.querySelector(".cinematic-grain"),
      canvasFilter: getComputedStyle(document.querySelector("canvas")).filter,
      gpuFenceGone: !("gpuFence" in engine),
      waveShader: !!ocean?.material.uniforms.uTime,
      bootPrints: !!boot && boot.count > 0,
      coveLighting: !!cove,
      coveAmbient: scene.getObjectByName("warm-cove-ambient-wash")?.intensity,
      nightCoveAmbient: (() => {
        engine.setTimeOfDay("night");
        const v = scene.getObjectByName("warm-cove-ambient-wash")?.intensity;
        engine.setTimeOfDay("day");
        return v;
      })(),
      trussBraces: scene.getObjectByName("iss-model")?.children.length,
    };
  });
  console.log("SYSTEMS", JSON.stringify(systems));
  assert.equal(systems.cinematicPostGone, true);
  assert.equal(systems.animatedGrainGone, true);
  assert.equal(systems.gpuFenceGone, true);
  assert.equal(systems.canvasFilter, "none");
  assert.ok(systems.waveShader && systems.bootPrints && systems.coveLighting);
  assert.ok(systems.coveAmbient > 0.2 && systems.nightCoveAmbient > 0.55, "Warm cove ambient brightens at night");
  assert.ok(systems.trussBraces > 100, "ISS truss detail is present");

  const beach = await page.evaluate(() => {
    const engine = window.__DIKU__;
    engine.teleport({ x: 56.5, z: 74, floor: 0.8, yaw: -Math.PI / 2, pitch: -0.04 });
    engine.built.update(engine.clock, 0.05, 56.5, 0.8, 74);
    const pose = engine.getLoungePose();
    engine.toggleSit();
    const sitting = engine.getLoungePose().beachSeated;
    const sitSpot = { x: engine.player.x, z: engine.player.z };
    engine.toggleSit();
    const standing = !engine.getLoungePose().beachSeated;
    const built = engine.buildSandcastle();
    return { nearSand: pose.nearSand, nearSeat: pose.nearBeachSeat, sitting, standing, sitSpot, built };
  });
  console.log("SAND", JSON.stringify(beach));
  assert.ok(beach.nearSand && beach.nearSeat, "Sand sitting prompt is available anywhere on sand");
  assert.ok(beach.sitting && beach.standing, "Sit/stand anywhere on sand works");
  assert.ok(Math.abs(beach.sitSpot.x - 56.5) < 0.5, "Sitting keeps the chosen spot");
  assert.ok(beach.built, "Sandcastle builds on dry sand");

  const iss = await page.evaluate(() => {
    const engine = window.__DIKU__;
    engine.setTimeOfDay("night");
    engine.teleport({ x: 0, z: -7.15, floor: 6.45, yaw: 0, pitch: 0.4 });
    engine.built.update(engine.clock, 0.05, 0, 6.45, -7.15);
    engine.openTelescope();
    engine.selectTelescopeTarget(1);
    engine.built.sky.setTelescopeView("iss", engine.camera.fov);
    engine.updateTelescopeCamera(2);
    engine.built.update(engine.clock, 0.05, 0, 6.45, -7.15);
    const model = engine.built.scene.getObjectByName("iss-model");
    return { open: engine.getLoungePose().telescopeOpen, target: engine.getLoungePose().telescopeName, visible: model?.visible, parts: model?.children.length };
  });
  console.log("ISS", JSON.stringify(iss));
  assert.ok(iss.open && iss.target.includes("ISS") && iss.visible, "ISS tracks through telescope");

  console.log("ERRORS", JSON.stringify(errors));
  assert.deepEqual(errors, [], "No browser/shader errors");
} finally {
  await browser.close();
}
