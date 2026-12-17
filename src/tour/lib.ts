import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const damp = (current: number, target: number, lambda: number, dt: number) =>
  lerp(current, target, 1 - Math.exp(-lambda * dt));
export const TAU = Math.PI * 2;

export function makeRng(seed = 7) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function canvasTexture(
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  repeat?: [number, number],
) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d")!;
  draw(ctx, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (repeat) t.repeat.set(repeat[0], repeat[1]);
  t.anisotropy = 8;
  return t;
}

/* ------------------------------------------------------------------ */
/*  Procedural surface textures                                        */
/* ------------------------------------------------------------------ */

export const textures = {
  oak(repeat: [number, number] = [2, 2], base = "#a9845d") {
    return canvasTexture(
      512,
      512,
      (ctx, w, h) => {
        const rnd = makeRng(11);
        ctx.fillStyle = base;
        ctx.fillRect(0, 0, w, h);
        const planks = 5;
        for (let i = 0; i < planks; i++) {
          const y = (i * h) / planks;
          const shade = 0.92 + rnd() * 0.16;
          ctx.fillStyle = `rgba(${Math.round(120 * shade)},${Math.round(86 * shade)},${Math.round(54 * shade)},0.18)`;
          ctx.fillRect(0, y, w, h / planks);
          ctx.fillStyle = "rgba(38,22,12,0.38)";
          ctx.fillRect(0, y, w, 1.5);
          for (let g = 0; g < 22; g++) {
            const gy = y + rnd() * (h / planks);
            ctx.strokeStyle = `rgba(${rnd() > 0.5 ? "60,36,18" : "225,190,145"},${0.04 + rnd() * 0.08})`;
            ctx.lineWidth = 0.7 + rnd();
            ctx.beginPath();
            const bend = rnd() * 30 - 15;
            ctx.moveTo(-10, gy);
            ctx.bezierCurveTo(w * 0.3, gy + bend, w * 0.6, gy - bend, w + 10, gy + rnd() * 6 - 3);
            ctx.stroke();
          }
          if (rnd() > 0.4) {
            ctx.strokeStyle = "rgba(45,28,14,0.24)";
            ctx.lineWidth = 1.2;
            ctx.beginPath();
            ctx.ellipse(rnd() * w, y + rnd() * (h / planks), 22 + rnd() * 28, 8 + rnd() * 9, 0, 0, TAU);
            ctx.stroke();
          }
        }
      },
      repeat,
    );
  },

  marble(
    base = "#ebe5db",
    vein = "#9d9588",
    secondary = "#d2c9bb",
    repeat: [number, number] = [2, 2],
    seed = 5,
  ) {
    return canvasTexture(
      512,
      512,
      (ctx, w, h) => {
        const rnd = makeRng(seed);
        ctx.fillStyle = base;
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 900; i++) {
          ctx.fillStyle = `rgba(255,255,255,${rnd() * 0.035})`;
          ctx.fillRect(rnd() * w, rnd() * h, 30 + rnd() * 70, 20 + rnd() * 50);
        }
        for (let v = 0; v < 14; v++) {
          ctx.strokeStyle = v % 3 === 0 ? vein : secondary;
          ctx.globalAlpha = 0.08 + rnd() * 0.2;
          ctx.lineWidth = 0.6 + rnd() * 2.4;
          let x = rnd() * w,
            y = -20;
          ctx.beginPath();
          ctx.moveTo(x, y);
          while (y < h + 20) {
            x += rnd() * 65 - 32;
            y += 28 + rnd() * 34;
            ctx.lineTo(x, y);
          }
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      },
      repeat,
    );
  },

  stoneFloor(base = "#cbc2b3", line = "#b3a999", tiles = 4, repeat: [number, number] = [3, 3]) {
    return canvasTexture(
      512,
      512,
      (ctx, w, h) => {
        const rnd = makeRng(23);
        ctx.fillStyle = base;
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 5000; i++) {
          ctx.fillStyle = rnd() > 0.5 ? "rgba(255,255,255,0.035)" : "rgba(70,60,50,0.035)";
          ctx.fillRect(rnd() * w, rnd() * h, 2 + rnd() * 4, 2 + rnd() * 4);
        }
        ctx.strokeStyle = line;
        ctx.lineWidth = 2;
        const step = w / tiles;
        for (let i = 0; i <= tiles; i++) {
          ctx.beginPath();
          ctx.moveTo(i * step, 0);
          ctx.lineTo(i * step, h);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(0, i * step);
          ctx.lineTo(w, i * step);
          ctx.stroke();
        }
      },
      repeat,
    );
  },

  wallTiles(base = "#e8e2d8", line = "#cfc6b8", cols = 3, rows = 6, repeat: [number, number] = [1.5, 2]) {
    return canvasTexture(
      512,
      512,
      (ctx, w, h) => {
        const rnd = makeRng(31);
        ctx.fillStyle = base;
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 12; i++) {
          const g = ctx.createLinearGradient(0, (i * h) / rows, w, (i * h) / rows);
          g.addColorStop(0, `rgba(255,255,255,${rnd() * 0.08})`);
          g.addColorStop(1, "rgba(255,255,255,0)");
          ctx.fillStyle = g;
          ctx.fillRect(0, (i * h) / rows, w, h / rows);
        }
        ctx.strokeStyle = line;
        ctx.lineWidth = 2;
        for (let c = 0; c <= cols; c++) {
          ctx.beginPath();
          ctx.moveTo((c * w) / cols, 0);
          ctx.lineTo((c * w) / cols, h);
          ctx.stroke();
        }
        for (let r = 0; r <= rows; r++) {
          ctx.beginPath();
          ctx.moveTo(0, (r * h) / rows);
          ctx.lineTo(w, (r * h) / rows);
          ctx.stroke();
        }
      },
      repeat,
    );
  },

  grass(repeat: [number, number] = [10, 14]) {
    return canvasTexture(
      512,
      512,
      (ctx, w, h) => {
        const rnd = makeRng(57);
        ctx.fillStyle = "#627d46";
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 6; i++) {
          ctx.fillStyle = i % 2 ? "rgba(255,255,200,0.035)" : "rgba(20,50,10,0.045)";
          ctx.fillRect(0, (i * h) / 6, w, h / 6);
        }
        for (let i = 0; i < 11000; i++) {
          const x = rnd() * w;
          const y = rnd() * h;
          const g = 85 + rnd() * 70;
          ctx.strokeStyle = `rgba(${50 + rnd() * 30},${g},${35 + rnd() * 25},${0.25 + rnd() * 0.35})`;
          ctx.lineWidth = 0.8 + rnd();
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x + rnd() * 4 - 2, y - 2 - rnd() * 5);
          ctx.stroke();
        }
      },
      repeat,
    );
  },

  stonePavers(base = "#b9b0a2", joint = "#8d8477", repeat: [number, number] = [5, 8]) {
    return canvasTexture(
      512,
      512,
      (ctx, w, h) => {
        const rnd = makeRng(88);
        ctx.fillStyle = joint;
        ctx.fillRect(0, 0, w, h);
        const rows = 8;
        const cols = 4;
        for (let r = 0; r < rows; r++) {
          for (let c = -1; c < cols + 1; c++) {
            const off = r % 2 ? 0.5 : 0;
            const x = ((c + off) * w) / cols;
            const y = (r * h) / rows;
            const v = rnd() * 18 - 9;
            ctx.fillStyle = shade(base, v);
            ctx.fillRect(x + 3, y + 3, w / cols - 6, h / rows - 6);
            for (let n = 0; n < 30; n++) {
              ctx.fillStyle = rnd() > 0.5 ? "rgba(255,255,255,0.07)" : "rgba(50,45,35,0.06)";
              ctx.fillRect(x + 4 + rnd() * (w / cols - 10), y + 4 + rnd() * (h / rows - 10), 2 + rnd() * 4, 2 + rnd() * 3);
            }
          }
        }
      },
      repeat,
    );
  },

  woodSlats(base = "#5b3b28", dark = "#2e1e15", repeat: [number, number] = [4, 1]) {
    return canvasTexture(
      512,
      512,
      (ctx, w, h) => {
        const rnd = makeRng(93);
        ctx.fillStyle = dark;
        ctx.fillRect(0, 0, w, h);
        const count = 14;
        for (let i = 0; i < count; i++) {
          const x = (i * w) / count;
          ctx.fillStyle = shade(base, rnd() * 18 - 9);
          ctx.fillRect(x + 3, 0, w / count - 8, h);
          for (let g = 0; g < 8; g++) {
            ctx.strokeStyle = `rgba(25,14,8,${0.08 + rnd() * 0.08})`;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(x + 4 + rnd() * 20, 0);
            ctx.lineTo(x + 4 + rnd() * 20, h);
            ctx.stroke();
          }
        }
      },
      repeat,
    );
  },

  rug(a = "#5f6a55", b = "#c8b79b", c = "#3c3c36", style = 0) {
    return canvasTexture(512, 512, (ctx, w, h) => {
      ctx.fillStyle = a;
      ctx.fillRect(0, 0, w, h);
      if (style === 0) {
        ctx.strokeStyle = b;
        ctx.lineWidth = 26;
        ctx.strokeRect(26, 26, w - 52, h - 52);
        ctx.strokeStyle = c;
        ctx.lineWidth = 6;
        ctx.strokeRect(52, 52, w - 104, h - 104);
        for (let i = 0; i < 9; i++) {
          ctx.save();
          ctx.translate(w / 2, h / 2);
          ctx.rotate((i * Math.PI) / 9);
          ctx.fillStyle = i % 2 ? b : c;
          ctx.beginPath();
          ctx.ellipse(0, 100, 16, 74, 0, 0, TAU);
          ctx.fill();
          ctx.restore();
        }
      } else if (style === 1) {
        ctx.strokeStyle = c;
        ctx.lineWidth = 12;
        for (let i = 0; i < 8; i++) {
          ctx.strokeRect(30 + i * 28, 30 + i * 28, w - 60 - i * 56, h - 60 - i * 56);
        }
        ctx.fillStyle = b;
        ctx.beginPath();
        ctx.arc(w / 2, h / 2, 54, 0, TAU);
        ctx.fill();
      } else {
        for (let i = 0; i < 7; i++) {
          const g = ctx.createLinearGradient(0, (i * h) / 7, w, (i * h + 24) / 7);
          g.addColorStop(0, i % 2 ? b : a);
          g.addColorStop(1, i % 2 ? a : b);
          ctx.fillStyle = g;
          ctx.fillRect(-20, (i * h) / 7, w + 40, 26);
        }
        ctx.strokeStyle = c;
        ctx.lineWidth = 20;
        ctx.strokeRect(0, 0, w, h);
      }
    });
  },

  solar() {
    return canvasTexture(
      256,
      160,
      (ctx, w, h) => {
        ctx.fillStyle = "#0d1b2e";
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = "rgba(140,180,230,0.55)";
        ctx.lineWidth = 2;
        for (let i = 1; i < 6; i++) {
          ctx.beginPath();
          ctx.moveTo((i * w) / 6, 0);
          ctx.lineTo((i * w) / 6, h);
          ctx.stroke();
        }
        for (let i = 1; i < 4; i++) {
          ctx.beginPath();
          ctx.moveTo(0, (i * h) / 4);
          ctx.lineTo(w, (i * h) / 4);
          ctx.stroke();
        }
        const g = ctx.createLinearGradient(0, 0, w, h);
        g.addColorStop(0, "rgba(70,110,170,0.35)");
        g.addColorStop(0.5, "rgba(255,255,255,0.05)");
        g.addColorStop(1, "rgba(35,60,110,0.25)");
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = "#b7c1cc";
        ctx.lineWidth = 5;
        ctx.strokeRect(2, 2, w - 4, h - 4);
      },
      [1, 1],
    );
  },

  screenFrame() {
    return canvasTexture(
      1280,
      720,
      (ctx, w, h) => {
        const rnd = makeRng(120);
        const sky = ctx.createLinearGradient(0, 0, 0, h);
        sky.addColorStop(0, "#0d1c31");
        sky.addColorStop(0.34, "#3e4e63");
        sky.addColorStop(0.58, "#d08e63");
        sky.addColorStop(0.72, "#f0c08a");
        ctx.fillStyle = sky;
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = "rgba(255,236,205,0.95)";
        ctx.beginPath();
        ctx.arc(w * 0.66, h * 0.58, 62, 0, TAU);
        ctx.fill();
        // distant dunes / hills
        for (let layer = 0; layer < 4; layer++) {
          ctx.fillStyle = ["#6e5550", "#8b6048", "#b47b53", "#3e2f2c"][layer];
          ctx.beginPath();
          ctx.moveTo(0, h);
          let x = 0;
          ctx.lineTo(0, h * (0.62 + layer * 0.07));
          while (x < w) {
            x += 60 + rnd() * 80;
            ctx.quadraticCurveTo(x - 40, h * (0.56 + layer * 0.08) + rnd() * 50, x, h * (0.63 + layer * 0.075) + rnd() * 30);
          }
          ctx.lineTo(w, h);
          ctx.fill();
        }
        // tiny traveller silhouette
        ctx.fillStyle = "#1a1412";
        ctx.fillRect(w * 0.34, h * 0.78, 10, 34);
        ctx.beginPath();
        ctx.arc(w * 0.34 + 5, h * 0.775, 8, 0, TAU);
        ctx.fill();
        ctx.fillStyle = "#f4e6ce";
        ctx.font = "500 30px Georgia, serif";
        ctx.fillText("THE LONG WAY HOME", 70, 105);
        ctx.font = "17px Helvetica, Arial, sans-serif";
        ctx.fillStyle = "rgba(244,230,206,0.72)";
        ctx.fillText("A film by the residents", 72, 138);
        ctx.fillStyle = "rgba(0,0,0,0.5)";
        ctx.fillRect(0, h - 46, w, 46);
      },
      [1, 1],
    );
  },

  painting(kind = 0) {
    return canvasTexture(512, 640, (ctx, w, h) => {
      const rnd = makeRng(40 + kind * 13);
      if (kind === 0) {
        const g = ctx.createLinearGradient(0, 0, 0, h);
        g.addColorStop(0, "#d8c4a8");
        g.addColorStop(0.55, "#b98d68");
        g.addColorStop(1, "#4f463c");
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = "#f3e6cf";
        ctx.beginPath();
        ctx.arc(w * 0.58, h * 0.36, 84, 0, TAU);
        ctx.fill();
        for (let i = 0; i < 5; i++) {
          ctx.fillStyle = `rgba(60,48,38,${0.3 + i * 0.1})`;
          ctx.beginPath();
          ctx.moveTo(0, h);
          ctx.quadraticCurveTo(w * (0.2 + i * 0.14), h * (0.64 - i * 0.05), w, h);
          ctx.fill();
        }
      } else if (kind === 1) {
        ctx.fillStyle = "#ece3d4";
        ctx.fillRect(0, 0, w, h);
        ctx.lineWidth = 22;
        for (let i = 0; i < 6; i++) {
          ctx.strokeStyle = ["#6e4b34", "#a7784e", "#33402f", "#bfa27a", "#3f3b36", "#8a6648"][i];
          ctx.beginPath();
          ctx.moveTo(70 + rnd() * 80, 80 + i * 86);
          ctx.bezierCurveTo(200, 40 + i * 96, 300, 140 + i * 82, 444, 70 + i * 88);
          ctx.stroke();
        }
        ctx.strokeStyle = "#baa06e";
        ctx.lineWidth = 10;
        ctx.strokeRect(24, 24, w - 48, h - 48);
      } else {
        ctx.fillStyle = "#232a26";
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 42; i++) {
          const x = rnd() * w;
          const y = rnd() * h;
          const r = 6 + rnd() * 44;
          ctx.fillStyle = ["rgba(190,160,110,0.24)", "rgba(120,140,120,0.2)", "rgba(240,230,210,0.15)"][i % 3];
          ctx.beginPath();
          ctx.arc(x, y, r, 0, TAU);
          ctx.fill();
        }
        ctx.fillStyle = "rgba(225,205,165,0.8)";
        for (let i = 0; i < 26; i++) ctx.fillRect(rnd() * w, rnd() * h, 2, 18 + rnd() * 40);
      }
    });
  },

  omSymbol() {
    return canvasTexture(512, 512, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = "rgba(0,0,0,0)";
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "#c9a25b";
      ctx.lineWidth = 16;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.arc(w * 0.42, h * 0.38, 48, Math.PI * 0.9, Math.PI * 2.15);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(w * 0.58, h * 0.38, 48, Math.PI * 1.05, Math.PI * 2.35);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(w * 0.5, h * 0.3);
      ctx.quadraticCurveTo(w * 0.34, h * 0.55, w * 0.4, h * 0.7);
      ctx.quadraticCurveTo(w * 0.46, h * 0.8, w * 0.58, h * 0.7);
      ctx.quadraticCurveTo(w * 0.68, h * 0.6, w * 0.58, h * 0.52);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(w * 0.66, h * 0.38, 30, 0, Math.PI * 1.2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(w * 0.6, h * 0.22, 12, 0, TAU);
      ctx.fillStyle = "#c9a25b";
      ctx.fill();
    });
  },

  /**
   * Equirectangular sky for a time of day. The sun/moon disc is drawn at the exact
   * bearing of the scene's key light so the sky and the shadows always agree.
   */
  skyFor(mode: "day" | "afternoon" | "night", dir: [number, number, number] = [-17.5, 25.5, 20.5]) {
    return canvasTexture(
      1024,
      512,
      (ctx, w, h) => {
        const stops: Record<string, [number, string][]> = {
          day: [[0, "#1f5fa8"], [0.26, "#4d8ecb"], [0.44, "#a8cbe6"], [0.495, "#dceaf4"], [0.515, "#9aa08c"], [0.62, "#6d7360"], [1, "#3f463a"]],
          afternoon: [[0, "#5b86b4"], [0.28, "#9dbcd4"], [0.44, "#e2cdb2"], [0.5, "#f0c795"], [0.53, "#c08d63"], [0.62, "#6f6a5c"], [1, "#37392f"]],
          night: [[0, "#03050d"], [0.28, "#080e20"], [0.44, "#152039"], [0.5, "#26314c"], [0.54, "#141a26"], [0.66, "#0c1016"], [1, "#05070a"]],
        };
        const g = ctx.createLinearGradient(0, 0, 0, h);
        for (const [o, c] of stops[mode]) g.addColorStop(o, c);
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);

        const rnd = makeRng(mode === "night" ? 404 : mode === "day" ? 202 : 101);
        if (mode === "night") {
          // star field, denser towards the zenith, with a faint galactic band
          for (let i = 0; i < 620; i++) {
            const x = rnd() * w;
            const y = Math.pow(rnd(), 1.35) * h * 0.49;
            const r = rnd() * 1.15 + 0.25;
            ctx.globalAlpha = 0.25 + rnd() * 0.75;
            ctx.fillStyle = rnd() > 0.86 ? "#cfe0ff" : rnd() > 0.7 ? "#ffe6c4" : "#ffffff";
            ctx.beginPath();
            ctx.arc(x, y, r, 0, TAU);
            ctx.fill();
          }
          ctx.globalAlpha = 1;
          for (let i = 0; i < 150; i++) {
            const x = rnd() * w;
            const y = h * 0.1 + Math.sin(x / w * 6.1) * 40 + rnd() * 70;
            const cg = ctx.createRadialGradient(x, y, 1, x, y, 46);
            cg.addColorStop(0, "rgba(150,175,225,0.055)");
            cg.addColorStop(1, "rgba(150,175,225,0)");
            ctx.fillStyle = cg;
            ctx.fillRect(x - 46, y - 46, 92, 92);
          }
        } else {
          const cloud = mode === "day" ? "rgba(255,255,255," : "rgba(255,238,214,";
          for (let i = 0; i < 30; i++) {
            const x = rnd() * w;
            const y = 26 + rnd() * (mode === "day" ? 170 : 150);
            const rw = 60 + rnd() * 130;
            const rh = 16 + rnd() * 26;
            const cg = ctx.createRadialGradient(x, y, 2, x, y, rw);
            cg.addColorStop(0, cloud + (mode === "day" ? 0.5 : 0.34) + ")");
            cg.addColorStop(0.55, cloud + "0.12)");
            cg.addColorStop(1, cloud + "0)");
            ctx.fillStyle = cg;
            ctx.save();
            ctx.translate(x, y);
            ctx.scale(1, rh / rw);
            ctx.beginPath();
            ctx.arc(0, 0, rw, 0, TAU);
            ctx.fill();
            ctx.restore();
          }
        }

        // key light disc, positioned from its real world direction
        const [dx, dy, dz] = dir;
        const len = Math.hypot(dx, dy, dz) || 1;
        const u = Math.atan2(dz, dx) / TAU + 0.5;
        const v = Math.asin(Math.max(-1, Math.min(1, dy / len))) / Math.PI + 0.5;
        const sxp = u * w;
        const syp = (1 - v) * h;
        const halo = mode === "night" ? 120 : mode === "day" ? 190 : 240;
        const haloCol = mode === "night" ? "170,196,255" : mode === "day" ? "255,248,225" : "255,206,140";
        const hg = ctx.createRadialGradient(sxp, syp, 2, sxp, syp, halo);
        hg.addColorStop(0, `rgba(${haloCol},${mode === "night" ? 0.4 : 0.72})`);
        hg.addColorStop(0.35, `rgba(${haloCol},${mode === "night" ? 0.1 : 0.2})`);
        hg.addColorStop(1, `rgba(${haloCol},0)`);
        ctx.fillStyle = hg;
        ctx.fillRect(sxp - halo, syp - halo, halo * 2, halo * 2);
        ctx.fillStyle = mode === "night" ? "#eef3ff" : mode === "day" ? "#fffdf4" : "#ffe9c0";
        ctx.beginPath();
        ctx.arc(sxp, syp, mode === "night" ? 13 : 15, 0, TAU);
        ctx.fill();
        if (mode === "night") {
          ctx.fillStyle = "rgba(196,208,232,0.55)";
          for (const [mx, my, mr] of [[-4, -3, 3.2], [4, 2, 2.4], [1, -6, 1.8]] as number[][]) {
            ctx.beginPath();
            ctx.arc(sxp + mx, syp + my, mr, 0, TAU);
            ctx.fill();
          }
        }
        // haze along the horizon
        const hz = ctx.createLinearGradient(0, h * 0.4, 0, h * 0.56);
        const hazeCol = mode === "night" ? "40,54,84" : mode === "day" ? "226,238,247" : "244,206,160";
        hz.addColorStop(0, `rgba(${hazeCol},0)`);
        hz.addColorStop(0.62, `rgba(${hazeCol},${mode === "night" ? 0.5 : 0.62})`);
        hz.addColorStop(1, `rgba(${hazeCol},0)`);
        ctx.fillStyle = hz;
        ctx.fillRect(0, h * 0.4, w, h * 0.16);
      },
      [1, 1],
    );
  },
};

export function shade(hex: string, delta: number) {
  const n = parseInt(hex.replace("#", ""), 16);
  const r = clamp(((n >> 16) & 255) + delta, 0, 255);
  const g = clamp(((n >> 8) & 255) + delta, 0, 255);
  const b = clamp((n & 255) + delta, 0, 255);
  return `rgb(${r},${g},${b})`;
}

/* ------------------------------------------------------------------ */
/*  Shared material palette                                            */
/* ------------------------------------------------------------------ */

export function createMaterials() {
  const std = (o: THREE.MeshStandardMaterialParameters) =>
    new THREE.MeshStandardMaterial({ envMapIntensity: 0.55, ...o });
  const phys = (o: THREE.MeshPhysicalMaterialParameters) =>
    new THREE.MeshPhysicalMaterial({ envMapIntensity: 0.8, ...o });

  const mats = {
    plaster: std({ color: 0xf0ebe1, roughness: 0.93 }),
    plasterBright: std({ color: 0xf7f3ec, roughness: 0.92 }),
    ceiling: std({ color: 0xfaf8f4, roughness: 0.96 }),
    exterior: std({ color: 0xece5d8, roughness: 0.86 }),
    exteriorAccent: std({ color: 0xd9cfbf, roughness: 0.82 }),
    basalt: std({ color: 0x4b4a46, roughness: 0.7 }),
    concrete: std({ color: 0xa8a39a, roughness: 0.9 }),
    stone: std({ color: 0xcfc7b9, roughness: 0.82 }),
    stoneDark: std({ color: 0x6c675f, roughness: 0.78 }),
    trim: std({ color: 0x3a332c, roughness: 0.6 }),
    charcoal: std({ color: 0x22211f, roughness: 0.8 }),
    black: std({ color: 0x0f0f10, roughness: 0.5 }),
    walnut: std({ map: textures.oak([2, 1], "#5f402d"), roughness: 0.58 }),
    walnutDark: std({ map: textures.oak([2, 1], "#3b291e"), roughness: 0.56 }),
    teak: std({ map: textures.oak([2, 3], "#9a6a40"), roughness: 0.62 }),
    oak: std({ map: textures.oak([2, 2], "#b48d63"), roughness: 0.6 }),
    fluted: std({ map: textures.woodSlats("#5d3d2a", "#2a1a12"), roughness: 0.66 }),
    flutedLight: std({ map: textures.woodSlats("#a27a55", "#5a3e2b"), roughness: 0.7 }),
    flutedDark: std({ map: textures.woodSlats("#2b2521", "#141211"), roughness: 0.78 }),
    brass: std({ color: 0xc19b58, metalness: 0.85, roughness: 0.26 }),
    brassDark: std({ color: 0x8a6c3d, metalness: 0.8, roughness: 0.36 }),
    chrome: std({ color: 0xd6d8da, metalness: 0.95, roughness: 0.12 }),
    steel: std({ color: 0xb9bcc0, metalness: 0.8, roughness: 0.32 }),
    iron: std({ color: 0x2b2b2d, metalness: 0.65, roughness: 0.48 }),
    rubber: std({ color: 0x151515, roughness: 0.92 }),
    whitePlastic: std({ color: 0xf2f1ee, roughness: 0.45 }),
    ceramic: std({ color: 0xf6f4ef, roughness: 0.18, metalness: 0.0 }),
    white: std({ color: 0xf3f0e9, roughness: 0.7 }),
    linen: std({ color: 0xd8ccb9, roughness: 0.96 }),
    linenLight: std({ color: 0xeee7db, roughness: 0.96 }),
    linenWhite: std({ color: 0xf6f2eb, roughness: 0.95 }),
    olive: std({ color: 0x5a6047, roughness: 0.95 }),
    oliveLight: std({ color: 0x8a8d72, roughness: 0.95 }),
    terracotta: std({ color: 0xa65c3d, roughness: 0.86 }),
    rust: std({ color: 0x8a4a32, roughness: 0.92 }),
    leatherCognac: std({ color: 0x8b552f, roughness: 0.6 }),
    leatherCharcoal: std({ color: 0x2e2c2b, roughness: 0.62 }),
    velvetOlive: std({ color: 0x4c5240, roughness: 0.98 }),
    velvetCamel: std({ color: 0xb28b63, roughness: 0.97 }),
    velvetCream: std({ color: 0xe2d5c1, roughness: 0.97 }),
    sofaGrey: std({ color: 0xaaa196, roughness: 0.96 }),
    cushionBrown: std({ color: 0x7b5e45, roughness: 0.95 }),
    tvBlack: phys({ color: 0x050607, roughness: 0.18, clearcoat: 0.7 }),
    screenGlow: new THREE.MeshBasicMaterial({ toneMapped: false }),
    glass: phys({
      color: 0xcfe1e6,
      roughness: 0.06,
      metalness: 0,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
    glassDark: phys({
      color: 0x1a2329,
      roughness: 0.08,
      metalness: 0.1,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
    mirror: std({ color: 0xe4ebee, metalness: 1, roughness: 0.04, envMapIntensity: 1.4 }),
    chromeLamp: std({ color: 0xfff1d6, roughness: 0.35, emissive: 0xffcf8f, emissiveIntensity: 1.6 }),
    bulb: new THREE.MeshBasicMaterial({ color: 0xfff2d6, toneMapped: false }),
    ledWarm: new THREE.MeshBasicMaterial({ color: 0xffd9a0, toneMapped: false }),
    ledCool: new THREE.MeshBasicMaterial({ color: 0x9fe6ff, toneMapped: false }),
    soil: std({ color: 0x3c2c20, roughness: 0.98 }),
    bark: std({ color: 0x54402f, roughness: 0.95 }),
    leaf: std({ color: 0x3f5b33, roughness: 0.9 }),
    leafLight: std({ color: 0x6d8a4c, roughness: 0.9 }),
    hedge: std({ color: 0x35502f, roughness: 0.95 }),
    water: phys({
      color: 0x4d7a86,
      roughness: 0.08,
      metalness: 0.1,
      transparent: true,
      opacity: 0.72,
      clearcoat: 1,
    }),
  };
  return mats;
}

export type Mats = ReturnType<typeof createMaterials>;

/* ------------------------------------------------------------------ */
/*  Geometry helpers                                                   */
/* ------------------------------------------------------------------ */

const geoCache = new Map<string, THREE.BufferGeometry>();
export function rboxGeo(w: number, h: number, d: number, r = 0.05, seg = 2) {
  const rr = Math.min(r, w / 2 - 0.002, h / 2 - 0.002, d / 2 - 0.002);
  const key = `r|${w.toFixed(3)}|${h.toFixed(3)}|${d.toFixed(3)}|${rr.toFixed(3)}|${seg}`;
  if (!geoCache.has(key)) geoCache.set(key, new RoundedBoxGeometry(w, h, d, seg, Math.max(0.002, rr)));
  return geoCache.get(key)!;
}
export function boxGeo(w: number, h: number, d: number) {
  const key = `b|${w.toFixed(3)}|${h.toFixed(3)}|${d.toFixed(3)}`;
  if (!geoCache.has(key)) geoCache.set(key, new THREE.BoxGeometry(w, h, d));
  return geoCache.get(key)!;
}

export function mesh(
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  mat: THREE.Material | THREE.Material[],
  x = 0,
  y = 0,
  z = 0,
  opts: { cast?: boolean; receive?: boolean; rx?: number; ry?: number; rz?: number; name?: string } = {},
) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  if (opts.rx) m.rotation.x = opts.rx;
  if (opts.ry) m.rotation.y = opts.ry;
  if (opts.rz) m.rotation.z = opts.rz;
  m.castShadow = opts.cast ?? true;
  m.receiveShadow = opts.receive ?? true;
  if (opts.name) m.name = opts.name;
  parent.add(m);
  return m;
}

/** Box with centre coordinates. */
export function box(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  mat: THREE.Material | THREE.Material[],
  x: number,
  y: number,
  z: number,
  opts: { cast?: boolean; receive?: boolean; ry?: number; rx?: number; rz?: number; name?: string } = {},
) {
  return mesh(parent, boxGeo(w, h, d), mat, x, y, z, opts);
}

/** Rounded box with centre coordinates (soft furniture edges). */
export function rbox(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  mat: THREE.Material | THREE.Material[],
  x: number,
  y: number,
  z: number,
  r = 0.05,
  opts: { cast?: boolean; receive?: boolean; ry?: number; rx?: number; rz?: number; name?: string } = {},
) {
  return mesh(parent, rboxGeo(w, h, d, r), mat, x, y, z, opts);
}

export function cyl(
  parent: THREE.Object3D,
  rTop: number,
  rBot: number,
  h: number,
  mat: THREE.Material | THREE.Material[],
  x: number,
  y: number,
  z: number,
  opts: { cast?: boolean; receive?: boolean; rx?: number; ry?: number; rz?: number; seg?: number } = {},
) {
  const s = opts.seg ?? 20;
  return mesh(parent, new THREE.CylinderGeometry(rTop, rBot, h, s), mat, x, y, z, opts);
}

export function ball(
  parent: THREE.Object3D,
  r: number,
  mat: THREE.Material | THREE.Material[],
  x: number,
  y: number,
  z: number,
  opts: { sx?: number; sy?: number; sz?: number; cast?: boolean; receive?: boolean; seg?: number } = {},
) {
  const m = mesh(parent, new THREE.SphereGeometry(r, opts.seg ?? 18, opts.seg ? Math.max(8, opts.seg - 4) : 14), mat, x, y, z, {
    cast: opts.cast,
    receive: opts.receive,
  });
  m.scale.set(opts.sx ?? 1, opts.sy ?? 1, opts.sz ?? 1);
  return m;
}

export function planeMesh(
  parent: THREE.Object3D,
  w: number,
  h: number,
  mat: THREE.Material | THREE.Material[],
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
) {
  const m = mesh(parent, new THREE.PlaneGeometry(w, h), mat, x, y, z, { rx, ry, rz, cast: false });
  return m;
}

/** Emissive strip/panel used for cove lights. */
export function stripLight(
  parent: THREE.Object3D,
  w: number,
  d: number,
  x: number,
  y: number,
  z: number,
  mat: THREE.Material = materialCache.ledWarm,
  ry = 0,
) {
  return box(parent, w, 0.02, d, mat, x, y, z, { cast: false, receive: false, ry });
}

export const materialCache = createMaterials();

/** A point light with a soft falloff. Used sparingly. */
export function pointLight(
  parent: THREE.Object3D,
  color: number,
  intensity: number,
  distance: number,
  x: number,
  y: number,
  z: number,
  decay = 2,
) {
  const l = new THREE.PointLight(color, intensity, distance, decay);
  l.position.set(x, y, z);
  parent.add(l);
  return l;
}

export function group(parent: THREE.Object3D, x = 0, y = 0, z = 0, ry = 0, name = "") {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = ry;
  if (name) g.name = name;
  parent.add(g);
  return g;
}
