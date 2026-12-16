/**
 * Biome ornaments for the crossword board: small hand-drawn vignettes placed in empty
 * clearings of the grid (replacing the generic herbarium / compass / seal decor in 3D journey mode).
 * Three variants per biome; each draws centred at the origin inside a ~90px box.
 */
type Ctx = CanvasRenderingContext2D;

function shadow(ctx: Ctx, w: number, h: number) {
  ctx.save();
  ctx.fillStyle = 'rgba(28, 16, 8, 0.16)';
  ctx.beginPath();
  ctx.ellipse(2, h * 0.42, w * 0.42, h * 0.1, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function leaf(ctx: Ctx, x: number, y: number, len: number, wid: number, ang: number, fill: string) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(len * 0.5, -wid, len, 0);
  ctx.quadraticCurveTo(len * 0.5, wid, 0, 0);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.18)';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(len * 0.92, 0);
  ctx.stroke();
  ctx.restore();
}

function circle(ctx: Ctx, x: number, y: number, r: number, fill: string) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

function star(ctx: Ctx, x: number, y: number, r: number, points: number, fill: string, inner = 0.45) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const a = (i / (points * 2)) * Math.PI * 2 - Math.PI / 2;
    const rr = i % 2 ? r * inner : r;
    const px = x + Math.cos(a) * rr;
    const py = y + Math.sin(a) * rr;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
}

function snowflake(ctx: Ctx, r: number, color: string) {
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const ex = Math.cos(a) * r;
    const ey = Math.sin(a) * r;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(ex, ey);
    for (const t of [0.45, 0.7]) {
      const bx = Math.cos(a) * r * t;
      const by = Math.sin(a) * r * t;
      const bl = r * 0.28 * (1.1 - t);
      ctx.moveTo(bx, by);
      ctx.lineTo(bx + Math.cos(a + 0.7) * bl, by + Math.sin(a + 0.7) * bl);
      ctx.moveTo(bx, by);
      ctx.lineTo(bx + Math.cos(a - 0.7) * bl, by + Math.sin(a - 0.7) * bl);
    }
    ctx.stroke();
  }
}

const ORNAMENTS: Record<string, ((ctx: Ctx) => void)[]> = {
  savanna: [
    (ctx) => {
      // Acacia at sunset
      shadow(ctx, 70, 80);
      circle(ctx, 14, -14, 18, '#F2A040');
      ctx.fillStyle = '#3A2414';
      ctx.fillRect(-3, -6, 5, 34);
      ctx.beginPath();
      ctx.ellipse(-2, -10, 30, 7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(-16, -4, 13, 4, 0.1, 0, Math.PI * 2);
      ctx.fill();
    },
    (ctx) => {
      // Giraffe silhouette
      shadow(ctx, 50, 80);
      ctx.fillStyle = '#C8863A';
      ctx.fillRect(-14, 4, 26, 12);
      ctx.save();
      ctx.translate(8, 6);
      ctx.rotate(-0.35);
      ctx.fillRect(0, -32, 6, 34);
      ctx.restore();
      ctx.beginPath();
      ctx.ellipse(18, -24, 7, 4, 0.3, 0, Math.PI * 2);
      ctx.fill();
      for (const x of [-12, -6, 6, 10]) ctx.fillRect(x, 14, 3, 18);
      ctx.fillStyle = '#7A4A1E';
      for (const [x, y] of [[-8, 8], [0, 10], [6, 6], [10, -10]]) circle(ctx, x, y, 2.4, '#7A4A1E');
    },
    (ctx) => {
      // Tribal shield
      shadow(ctx, 50, 80);
      ctx.fillStyle = '#F2E2C2';
      ctx.beginPath();
      ctx.ellipse(0, 0, 18, 32, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#9A3A1E';
      ctx.beginPath();
      ctx.ellipse(0, 0, 18, 32, 0, -Math.PI / 2, Math.PI / 2);
      ctx.fill();
      ctx.strokeStyle = '#2A1810';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, 0, 18, 32, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, -40);
      ctx.lineTo(0, 40);
      ctx.stroke();
    },
  ],
  mediterranean: [
    (ctx) => {
      // Olive branch
      ctx.strokeStyle = '#6A5A3A';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-30, 18);
      ctx.quadraticCurveTo(0, 0, 30, -18);
      ctx.stroke();
      for (let i = 0; i < 7; i++) {
        const t = i / 7;
        leaf(ctx, -30 + t * 60, 18 - t * 36, 16, 4, (i % 2 ? -0.9 : 0.9) - 0.5, '#7E8E5A');
      }
      circle(ctx, -6, 4, 4, '#3A3A2A');
      circle(ctx, 12, -6, 4, '#4A4A30');
    },
    (ctx) => {
      // Amphora
      shadow(ctx, 40, 80);
      ctx.fillStyle = '#B8623A';
      ctx.beginPath();
      ctx.moveTo(-6, -30);
      ctx.lineTo(6, -30);
      ctx.quadraticCurveTo(22, -8, 10, 22);
      ctx.lineTo(0, 32);
      ctx.lineTo(-10, 22);
      ctx.quadraticCurveTo(-22, -8, -6, -30);
      ctx.fill();
      ctx.strokeStyle = '#1E1A16';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-13, -4);
      ctx.lineTo(13, -4);
      ctx.moveTo(-14, 4);
      ctx.lineTo(14, 4);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(-12, -22, 6, 0.5, 3.6);
      ctx.arc(12, -22, 6, -0.4, 2.6);
      ctx.stroke();
    },
    (ctx) => {
      // Scallop shell
      shadow(ctx, 50, 70);
      ctx.fillStyle = '#F2D6C2';
      ctx.beginPath();
      ctx.moveTo(0, 18);
      ctx.arc(0, 4, 26, Math.PI * 1.05, Math.PI * 1.95);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#C89A82';
      ctx.lineWidth = 1.5;
      for (let i = 0; i < 7; i++) {
        const a = Math.PI * (1.1 + (i / 6) * 0.8);
        ctx.beginPath();
        ctx.moveTo(0, 18);
        ctx.lineTo(Math.cos(a) * 26, 4 + Math.sin(a) * 26);
        ctx.stroke();
      }
      ctx.fillStyle = '#2E7DB5';
      ctx.fillRect(-26, 22, 52, 3);
    },
  ],
  sahara: [
    (ctx) => {
      // Dunes & sun
      circle(ctx, 10, -12, 12, '#F2A040');
      ctx.fillStyle = '#D8A060';
      ctx.beginPath();
      ctx.moveTo(-34, 22);
      ctx.quadraticCurveTo(-12, -6, 8, 22);
      ctx.fill();
      ctx.fillStyle = '#C08040';
      ctx.beginPath();
      ctx.moveTo(-8, 22);
      ctx.quadraticCurveTo(14, 0, 34, 22);
      ctx.fill();
    },
    (ctx) => {
      // Scarab
      shadow(ctx, 40, 70);
      ctx.fillStyle = '#2A6A6A';
      ctx.beginPath();
      ctx.ellipse(0, 4, 14, 18, 0, 0, Math.PI * 2);
      ctx.fill();
      circle(ctx, 0, -16, 7, '#1E4A4A');
      ctx.strokeStyle = '#E8B44A';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, -10);
      ctx.lineTo(0, 22);
      ctx.stroke();
      ctx.strokeStyle = '#1E1A16';
      for (const s of [-1, 1]) for (const y of [-4, 4, 12]) {
        ctx.beginPath();
        ctx.moveTo(s * 12, y);
        ctx.lineTo(s * 22, y + 4);
        ctx.stroke();
      }
      circle(ctx, 0, -26, 6, '#E8B44A');
    },
    (ctx) => {
      // Desert rose star
      star(ctx, 0, 0, 30, 8, '#C9702A', 0.55);
      star(ctx, 0, 0, 16, 8, '#F2C46A', 0.5);
    },
  ],
  silkroad: [
    (ctx) => {
      // Turquoise tile rosette
      ctx.fillStyle = '#2FA3A3';
      ctx.fillRect(-26, -26, 52, 52);
      star(ctx, 0, 0, 22, 8, '#F2EEE0', 0.6);
      star(ctx, 0, 0, 11, 8, '#C2362E', 0.5);
      ctx.strokeStyle = '#1E5A5A';
      ctx.lineWidth = 2;
      ctx.strokeRect(-26, -26, 52, 52);
    },
    (ctx) => {
      // Kite
      ctx.fillStyle = '#C2362E';
      ctx.beginPath();
      ctx.moveTo(0, -30);
      ctx.lineTo(18, -6);
      ctx.lineTo(0, 18);
      ctx.lineTo(-18, -6);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#E8B44A';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, -30);
      ctx.lineTo(0, 18);
      ctx.moveTo(-18, -6);
      ctx.lineTo(18, -6);
      ctx.stroke();
      ctx.strokeStyle = '#2FA3A3';
      ctx.beginPath();
      ctx.moveTo(0, 18);
      ctx.bezierCurveTo(10, 26, -10, 32, 4, 40);
      ctx.stroke();
    },
    (ctx) => {
      // Horse head
      shadow(ctx, 40, 70);
      ctx.fillStyle = '#7A4E2E';
      ctx.beginPath();
      ctx.moveTo(-10, 24);
      ctx.lineTo(-12, -6);
      ctx.quadraticCurveTo(-6, -26, 10, -22);
      ctx.lineTo(20, -8);
      ctx.lineTo(12, -2);
      ctx.lineTo(4, -8);
      ctx.lineTo(8, 24);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#2A1C12';
      ctx.beginPath();
      ctx.moveTo(-12, -6);
      ctx.quadraticCurveTo(-18, 8, -10, 24);
      ctx.lineTo(-8, 24);
      ctx.quadraticCurveTo(-12, 8, -6, -12);
      ctx.fill();
    },
  ],
  orient: [
    (ctx) => {
      // Cherry branch
      ctx.strokeStyle = '#3A2A22';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(-34, 20);
      ctx.quadraticCurveTo(-4, 4, 30, -20);
      ctx.moveTo(0, 6);
      ctx.lineTo(10, 20);
      ctx.stroke();
      for (const [x, y] of [[-20, 12], [-6, 2], [10, -8], [22, -16], [10, 18]]) {
        for (let k = 0; k < 5; k++) {
          const a = (k / 5) * Math.PI * 2;
          circle(ctx, x + Math.cos(a) * 3.4, y + Math.sin(a) * 3.4, 3, '#F6B8C8');
        }
        circle(ctx, x, y, 1.6, '#C2362E');
      }
    },
    (ctx) => {
      // Folding fan
      ctx.fillStyle = '#F2E6D2';
      ctx.beginPath();
      ctx.moveTo(0, 22);
      ctx.arc(0, 22, 36, Math.PI * 1.15, Math.PI * 1.85);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#B8322A';
      ctx.lineWidth = 1;
      for (let i = 0; i <= 8; i++) {
        const a = Math.PI * (1.15 + (i / 8) * 0.7);
        ctx.beginPath();
        ctx.moveTo(0, 22);
        ctx.lineTo(Math.cos(a) * 36, 22 + Math.sin(a) * 36);
        ctx.stroke();
      }
      circle(ctx, 0, 2, 7, '#C2362E');
    },
    (ctx) => {
      // Koi
      ctx.save();
      ctx.rotate(-0.4);
      ctx.fillStyle = '#F6F2EA';
      ctx.beginPath();
      ctx.ellipse(0, 0, 26, 10, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-24, 0);
      ctx.lineTo(-36, -10);
      ctx.lineTo(-34, 10);
      ctx.closePath();
      ctx.fill();
      circle(ctx, 8, -2, 6, '#E8602A');
      circle(ctx, -8, 3, 5, '#E8602A');
      circle(ctx, 18, -2, 1.6, '#1C1C1C');
      ctx.restore();
    },
  ],
  amazon: [
    (ctx) => {
      // Monstera leaf
      ctx.save();
      ctx.rotate(-0.3);
      ctx.fillStyle = '#2E7A3A';
      ctx.beginPath();
      ctx.ellipse(0, 0, 24, 30, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(232, 220, 190, 1)';
      for (const s of [-1, 1]) for (const y of [-16, -4, 8]) {
        ctx.beginPath();
        ctx.ellipse(s * 15, y, 7, 2.6, s * 0.4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = '#1E5A28';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, 36);
      ctx.lineTo(0, -28);
      ctx.stroke();
      ctx.restore();
    },
    (ctx) => {
      // Toucan
      shadow(ctx, 40, 70);
      ctx.fillStyle = '#1C1C1C';
      ctx.beginPath();
      ctx.ellipse(-4, 4, 12, 18, 0.2, 0, Math.PI * 2);
      ctx.fill();
      circle(ctx, 0, -12, 9, '#1C1C1C');
      circle(ctx, 3, -11, 6, '#F6F2EA');
      ctx.fillStyle = '#F29A2A';
      ctx.beginPath();
      ctx.moveTo(6, -16);
      ctx.quadraticCurveTo(32, -18, 30, -8);
      ctx.quadraticCurveTo(16, -6, 6, -8);
      ctx.fill();
      circle(ctx, 4, -14, 1.8, '#2A6AD2');
    },
    (ctx) => {
      // Passion flower
      for (let i = 0; i < 10; i++) leaf(ctx, 0, 0, 24, 6, (i / 10) * Math.PI * 2, i % 2 ? '#C27AE8' : '#E8A0F2');
      circle(ctx, 0, 0, 9, '#6A3A8A');
      circle(ctx, 0, 0, 4, '#F2C22A');
    },
  ],
  cape: [
    (ctx) => {
      // King protea
      for (let i = 0; i < 12; i++) leaf(ctx, 0, 6, 26, 7, Math.PI + 0.2 + (i / 11) * (Math.PI - 0.4), i % 2 ? '#E86A8A' : '#F29AAA');
      ctx.fillStyle = '#F2E6D2';
      ctx.beginPath();
      ctx.ellipse(0, 2, 12, 9, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#4E6A3A';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, 10);
      ctx.lineTo(0, 34);
      ctx.stroke();
    },
    (ctx) => {
      // Lighthouse
      shadow(ctx, 30, 80);
      ctx.fillStyle = '#F4F0E8';
      ctx.beginPath();
      ctx.moveTo(-10, 30);
      ctx.lineTo(-6, -20);
      ctx.lineTo(6, -20);
      ctx.lineTo(10, 30);
      ctx.fill();
      ctx.fillStyle = '#C2362E';
      ctx.fillRect(-9, 10, 18, 8);
      ctx.fillRect(-7, -6, 14, 7);
      ctx.fillStyle = '#FFE08A';
      ctx.fillRect(-5, -28, 10, 8);
      ctx.fillStyle = '#2E3434';
      ctx.beginPath();
      ctx.moveTo(-8, -28);
      ctx.lineTo(0, -36);
      ctx.lineTo(8, -28);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 232, 160, 0.35)';
      ctx.beginPath();
      ctx.moveTo(5, -24);
      ctx.lineTo(40, -36);
      ctx.lineTo(40, -14);
      ctx.fill();
    },
    (ctx) => {
      // Penguin
      shadow(ctx, 30, 70);
      ctx.fillStyle = '#1E2228';
      ctx.beginPath();
      ctx.ellipse(0, 4, 14, 26, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#F4F4F0';
      ctx.beginPath();
      ctx.ellipse(3, 8, 9, 20, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#E8A030';
      ctx.beginPath();
      ctx.moveTo(10, -14);
      ctx.lineTo(20, -12);
      ctx.lineTo(10, -10);
      ctx.fill();
      circle(ctx, 5, -15, 1.8, '#1C1C1C');
    },
  ],
  outback: [
    (ctx) => {
      // Dot painting
      const cols = ['#F2EEE0', '#F2C14E', '#C24A26'];
      for (let ring = 0; ring < 4; ring++) {
        const n = 8 + ring * 6;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2;
          circle(ctx, Math.cos(a) * (6 + ring * 8), Math.sin(a) * (6 + ring * 8), 2.4, cols[ring % 3]);
        }
      }
      circle(ctx, 0, 0, 4, '#C24A26');
    },
    (ctx) => {
      // Boomerang
      shadow(ctx, 60, 60);
      ctx.fillStyle = '#9A5A2E';
      ctx.beginPath();
      ctx.moveTo(-30, 10);
      ctx.quadraticCurveTo(-6, -24, 30, 4);
      ctx.quadraticCurveTo(-4, -12, -26, 18);
      ctx.closePath();
      ctx.fill();
      for (let i = 0; i < 6; i++) circle(ctx, -20 + i * 8, 2 - Math.sin((i / 5) * Math.PI) * 12, 1.6, '#F2EEE0');
    },
    (ctx) => {
      // Gecko
      ctx.fillStyle = '#E8A040';
      ctx.beginPath();
      ctx.ellipse(0, 0, 6, 18, 0, 0, Math.PI * 2);
      ctx.fill();
      circle(ctx, 0, -20, 6, '#E8A040');
      ctx.strokeStyle = '#E8A040';
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, 16);
      ctx.quadraticCurveTo(14, 30, 4, 38);
      for (const [sx, sy] of [[1, -8], [-1, -8], [1, 8], [-1, 8]]) {
        ctx.moveTo(0, sy);
        ctx.lineTo(sx * 14, sy - 6 * Math.sign(sy));
      }
      ctx.stroke();
      for (let i = 0; i < 4; i++) circle(ctx, 0, -10 + i * 7, 1.6, '#7A3A16');
    },
  ],
  pacific: [
    (ctx) => {
      // Pine cone
      shadow(ctx, 30, 70);
      for (let row = 0; row < 6; row++) {
        const w = 14 - Math.abs(row - 2) * 2.4;
        for (let i = -1; i <= 1; i++) {
          ctx.fillStyle = (row + i) % 2 ? '#7A4E2E' : '#8E5E38';
          ctx.beginPath();
          ctx.ellipse(i * w * 0.55, -22 + row * 9, w * 0.4, 5, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    },
    (ctx) => {
      // Salmon
      ctx.save();
      ctx.rotate(-0.2);
      ctx.fillStyle = '#E86A5A';
      ctx.beginPath();
      ctx.ellipse(0, 0, 28, 9, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-26, 0);
      ctx.lineTo(-38, -10);
      ctx.lineTo(-36, 10);
      ctx.fill();
      ctx.fillStyle = '#5A7A8A';
      ctx.beginPath();
      ctx.ellipse(0, -4, 26, 4, 0, 0, Math.PI);
      ctx.fill();
      circle(ctx, 20, -2, 1.6, '#1C1C1C');
      ctx.restore();
    },
    (ctx) => {
      // Fern frond
      ctx.strokeStyle = '#3E6A2E';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-4, 34);
      ctx.quadraticCurveTo(0, 0, 10, -32);
      ctx.stroke();
      for (let i = 0; i < 9; i++) {
        const t = i / 9;
        const x = -4 + t * 14;
        const y = 30 - t * 60;
        const l = 18 * (1 - t * 0.7);
        leaf(ctx, x, y, l, 3, -0.4, '#4E8A3A');
        leaf(ctx, x, y, l, 3, Math.PI + 0.4, '#5A9A44');
      }
    },
  ],
  boreal: [
    (ctx) => snowflake(ctx, 28, '#5A8AB0'),
    (ctx) => {
      // Rune stone
      shadow(ctx, 40, 80);
      ctx.fillStyle = '#8A8E90';
      ctx.beginPath();
      ctx.moveTo(-16, 30);
      ctx.lineTo(-18, -16);
      ctx.quadraticCurveTo(0, -36, 16, -18);
      ctx.lineTo(18, 30);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#2A4A44';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-6, -14);
      ctx.lineTo(-6, 18);
      ctx.moveTo(-6, -6);
      ctx.lineTo(4, -14);
      ctx.moveTo(-6, 2);
      ctx.lineTo(4, -6);
      ctx.moveTo(8, 4);
      ctx.lineTo(8, 22);
      ctx.moveTo(8, 4);
      ctx.lineTo(14, 12);
      ctx.stroke();
    },
    (ctx) => {
      // Spruce with aurora
      ctx.fillStyle = 'rgba(94, 224, 176, 0.45)';
      ctx.beginPath();
      ctx.moveTo(-34, -20);
      ctx.bezierCurveTo(-10, -36, 10, -10, 34, -28);
      ctx.lineTo(34, -18);
      ctx.bezierCurveTo(10, 0, -10, -26, -34, -10);
      ctx.fill();
      ctx.fillStyle = '#24443A';
      for (let i = 0; i < 4; i++) {
        const w = 18 - i * 3.5;
        const y = 26 - i * 11;
        ctx.beginPath();
        ctx.moveTo(-w, y);
        ctx.lineTo(0, y - 16);
        ctx.lineTo(w, y);
        ctx.fill();
      }
      ctx.fillStyle = '#4A3626';
      ctx.fillRect(-2, 26, 4, 8);
    },
  ],
  andes: [
    (ctx) => {
      // Llama
      shadow(ctx, 50, 80);
      ctx.fillStyle = '#EEE4D2';
      ctx.beginPath();
      ctx.ellipse(-4, 6, 18, 10, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(8, -28, 7, 32);
      ctx.beginPath();
      ctx.ellipse(16, -28, 8, 5, 0, 0, Math.PI * 2);
      ctx.fill();
      for (const x of [-16, -10, 4, 9]) ctx.fillRect(x, 12, 3, 18);
      ctx.fillStyle = '#C2362E';
      ctx.fillRect(-14, -2, 20, 5);
      ctx.fillStyle = '#2FA3A3';
      ctx.fillRect(-14, 3, 20, 2);
      circle(ctx, 18, -29, 1.4, '#1C1C1C');
    },
    (ctx) => {
      // Chakana (Andean cross)
      ctx.fillStyle = '#D4A030';
      const s = 9;
      ctx.beginPath();
      const pts: [number, number][] = [
        [-s, -3 * s], [s, -3 * s], [s, -2 * s], [2 * s, -2 * s], [2 * s, -s], [3 * s, -s], [3 * s, s], [2 * s, s], [2 * s, 2 * s],
        [s, 2 * s], [s, 3 * s], [-s, 3 * s], [-s, 2 * s], [-2 * s, 2 * s], [-2 * s, s], [-3 * s, s], [-3 * s, -s], [-2 * s, -s], [-2 * s, -2 * s], [-s, -2 * s],
      ];
      pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.closePath();
      ctx.fill();
      circle(ctx, 0, 0, s * 0.9, '#F2EEE0');
    },
    (ctx) => {
      // Condor
      ctx.fillStyle = '#1E1A16';
      ctx.beginPath();
      ctx.moveTo(-40, -4);
      ctx.quadraticCurveTo(-18, -14, -4, 2);
      ctx.lineTo(4, 2);
      ctx.quadraticCurveTo(18, -14, 40, -4);
      ctx.quadraticCurveTo(16, 6, 6, 10);
      ctx.lineTo(-6, 10);
      ctx.quadraticCurveTo(-16, 6, -40, -4);
      ctx.fill();
      ctx.fillStyle = '#F2EEE0';
      ctx.fillRect(-6, 0, 12, 3);
      for (let i = 0; i < 4; i++) {
        ctx.fillRect(-38 + i * 5, -4 + i * 1.2, 2, 6);
        ctx.fillRect(34 - i * 5, -4 + i * 1.2, 2, 6);
      }
    },
  ],
  antarctica: [
    (ctx) => snowflake(ctx, 30, '#3AB4E8'),
    (ctx) => {
      // Ice crystal cluster
      const cols = ['#D6ECF8', '#AEE6FF', '#BFE0F2'];
      for (let i = 0; i < 5; i++) {
        ctx.save();
        ctx.rotate(-0.6 + i * 0.3);
        ctx.fillStyle = cols[i % 3];
        ctx.beginPath();
        ctx.moveTo(0, 20);
        ctx.lineTo(-6, 0);
        ctx.lineTo(0, -30 + Math.abs(i - 2) * 6);
        ctx.lineTo(6, 0);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(42, 106, 148, 0.6)';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.restore();
      }
    },
    (ctx) => {
      // Emperor penguin chick
      shadow(ctx, 30, 70);
      ctx.fillStyle = '#9AA4AE';
      ctx.beginPath();
      ctx.ellipse(0, 6, 16, 22, 0, 0, Math.PI * 2);
      ctx.fill();
      circle(ctx, 0, -16, 11, '#1E2228');
      ctx.fillStyle = '#F4F4F0';
      ctx.beginPath();
      ctx.ellipse(0, -14, 7, 6, 0, 0, Math.PI * 2);
      ctx.fill();
      circle(ctx, -3, -15, 1.4, '#1C1C1C');
      circle(ctx, 3, -15, 1.4, '#1C1C1C');
    },
  ],
};

export function drawBiomeOrnament(ctx: Ctx, biomeId: string, variant: number): void {
  const set = ORNAMENTS[biomeId];
  if (!set) return;
  ctx.save();
  ctx.globalAlpha = 0.82;
  set[variant % set.length](ctx);
  ctx.restore();
}
