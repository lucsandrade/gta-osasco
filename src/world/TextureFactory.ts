import * as THREE from 'three';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  repeatX = 1,
  repeatY = 1,
  anisotropy = 4,
  srgb = true
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export class TextureFactory {
  public readonly asphalt: THREE.CanvasTexture;
  public readonly calcadao: THREE.CanvasTexture;
  public readonly sidewalk: THREE.CanvasTexture;
  public readonly urbanGround: THREE.CanvasTexture;
  public readonly grass: THREE.CanvasTexture;
  public readonly facadeCommercial: THREE.CanvasTexture;
  public readonly facadeResidential: THREE.CanvasTexture;
  public readonly facadeTower: THREE.CanvasTexture;
  public readonly facadeCivic: THREE.CanvasTexture;
  public readonly facadeMall: THREE.CanvasTexture;
  public readonly facadeCommercialEmissive: THREE.CanvasTexture;
  public readonly facadeTowerEmissive: THREE.CanvasTexture;
  public readonly lightPool: THREE.CanvasTexture;
  private signCache = new Map<string, THREE.CanvasTexture>();
  private streetSignCache = new Map<string, THREE.CanvasTexture>();

  constructor(maxAnisotropy: number) {
    const aniso = Math.min(maxAnisotropy || 4, 8);
    this.asphalt = this.buildAsphalt(aniso);
    this.calcadao = this.buildCalcadao(aniso);
    this.sidewalk = this.buildSidewalk(aniso);
    this.urbanGround = this.buildUrbanGround(aniso);
    this.grass = this.buildGrass(aniso);
    this.lightPool = this.buildLightPool();

    const comm = this.buildCommercialFacade(aniso);
    this.facadeCommercial = comm.albedo;
    this.facadeCommercialEmissive = comm.emissive;

    this.facadeResidential = this.buildResidentialFacade(aniso);

    const tower = this.buildTowerFacade(aniso);
    this.facadeTower = tower.albedo;
    this.facadeTowerEmissive = tower.emissive;

    this.facadeCivic = this.buildCivicFacade(aniso);
    this.facadeMall = this.buildMallFacade(aniso);
  }

  private buildLightPool(): THREE.CanvasTexture {
    const [c, ctx] = makeCanvas(128, 128);
    const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
    g.addColorStop(0, 'rgba(255, 224, 152, 0.92)');
    g.addColorStop(0.38, 'rgba(255, 200, 118, 0.42)');
    g.addColorStop(1, 'rgba(255, 190, 95, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private buildAsphalt(aniso: number): THREE.CanvasTexture {
    const [c, ctx] = makeCanvas(512, 512);
    ctx.fillStyle = '#383e47';
    ctx.fillRect(0, 0, 512, 512);

    // Subtle darkened tire tracks for realism
    ctx.fillStyle = 'rgba(22,26,32,0.18)';
    ctx.fillRect(92, 0, 86, 512);
    ctx.fillRect(334, 0, 86, 512);

    // Crisp fine mineral aggregate grain
    let seed = 1337;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < 16000; i++) {
      const x = rand() * 512;
      const y = rand() * 512;
      const v = Math.floor(42 + rand() * 38);
      ctx.fillStyle = `rgba(${v},${v + 3},${v + 8},0.28)`;
      ctx.fillRect(x, y, 2, 2);
    }
    // Very faint surface tar micro-cracks
    ctx.strokeStyle = 'rgba(24,28,34,0.22)';
    ctx.lineWidth = 1.2;
    for (let k = 0; k < 5; k++) {
      let cx = rand() * 512;
      let cy = rand() * 512;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      for (let s = 0; s < 7; s++) {
        cx += (rand() - 0.5) * 32;
        cy += rand() * 26;
        ctx.lineTo(cx, cy);
      }
      ctx.stroke();
    }
    return finalizeTexture(c, 1, 1, aniso);
  }

  private buildCalcadao(aniso: number): THREE.CanvasTexture {
    // Rich 512px Portuguese stone (pedra portuguesa) warm cream + charcoal mosaic wave
    const [c, ctx] = makeCanvas(512, 512);
    ctx.fillStyle = '#ddd3c0';
    ctx.fillRect(0, 0, 512, 512);

    // Draw individual subtle stone shading
    let seed = 404;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let y = 0; y < 512; y += 16) {
      for (let x = 0; x < 512; x += 16) {
        const wave = Math.sin((x / 512) * Math.PI * 4) * 18;
        const relY = ((y - wave) % 128 + 128) % 128;
        const isDark = relY >= 32 && relY < 62;
        if (isDark) {
          const v = Math.floor(68 + rand() * 24);
          ctx.fillStyle = `rgb(${v},${v + 2},${v + 7})`;
        } else {
          const r = Math.floor(214 + rand() * 18);
          const g = Math.floor(204 + rand() * 18);
          const b = Math.floor(184 + rand() * 18);
          ctx.fillStyle = `rgb(${r},${g},${b})`;
        }
        ctx.fillRect(x + 1, y + 1, 14, 14);
      }
    }
    // Crisp light mortar grid
    ctx.strokeStyle = 'rgba(250,245,235,0.28)';
    ctx.lineWidth = 1.5;
    for (let i = 0; i <= 512; i += 16) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 512);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(512, i);
      ctx.stroke();
    }
    return finalizeTexture(c, 1, 1, aniso);
  }

  private buildSidewalk(aniso: number): THREE.CanvasTexture {
    const [c, ctx] = makeCanvas(512, 512);
    ctx.fillStyle = '#d4cec2';
    ctx.fillRect(0, 0, 512, 512);
    const step = 64;
    let seed = 777;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let gx = 0; gx < 8; gx++) {
      for (let gy = 0; gy < 8; gy++) {
        const shade = Math.floor((rand() - 0.5) * 16);
        ctx.fillStyle = `rgb(${212 + shade},${206 + shade},${194 + shade})`;
        ctx.fillRect(gx * step + 2, gy * step + 2, step - 4, step - 4);
      }
    }
    ctx.strokeStyle = '#aba396';
    ctx.lineWidth = 2.5;
    for (let i = 0; i <= 512; i += step) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 512);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(512, i);
      ctx.stroke();
    }
    return finalizeTexture(c, 1, 1, aniso);
  }

  private buildUrbanGround(aniso: number): THREE.CanvasTexture {
    const [c, ctx] = makeCanvas(256, 256);
    ctx.fillStyle = '#ccc6ba';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = 'rgba(120,115,105,0.16)';
    ctx.lineWidth = 2;
    ctx.strokeRect(0, 0, 128, 128);
    ctx.strokeRect(128, 128, 128, 128);
    return finalizeTexture(c, 95, 95, aniso);
  }

  private buildGrass(aniso: number): THREE.CanvasTexture {
    const [c, ctx] = makeCanvas(256, 256);
    ctx.fillStyle = '#6f9d5f';
    ctx.fillRect(0, 0, 256, 256);
    let seed = 420;
    const rand = () => {
      seed = (seed * 48271) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < 1600; i++) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(134,174,104,0.35)' : 'rgba(84,122,68,0.28)';
      ctx.fillRect(rand() * 256, rand() * 256, 3, 6);
    }
    return finalizeTexture(c, 1, 1, aniso);
  }

  private buildCommercialFacade(aniso: number): {
    albedo: THREE.CanvasTexture;
    emissive: THREE.CanvasTexture;
  } {
    const [c, ctx] = makeCanvas(256, 256);
    const [ce, ectx] = makeCanvas(256, 256);

    // Clean warm stucco neutral base (tinted per building via vertex/material color)
    ctx.fillStyle = '#f2f0ec';
    ctx.fillRect(0, 0, 256, 256);
    ectx.fillStyle = '#000000';
    ectx.fillRect(0, 0, 256, 256);

    // Floor ledges
    ctx.fillStyle = '#ddd8ce';
    for (const y of [62, 126, 190]) {
      ctx.fillRect(0, y, 256, 6);
    }

    // Upper floor windows (clean mullions, sky-tinted reflective glass)
    for (const row of [0, 1, 2]) {
      const wy = row * 64 + 14;
      for (let col = 0; col < 4; col++) {
        const wx = col * 64 + 14;
        // Frame
        ctx.fillStyle = '#d3d7dc';
        ctx.fillRect(wx - 3, wy - 3, 42, 40);
        // Glass
        const grad = ctx.createLinearGradient(wx, wy, wx, wy + 34);
        grad.addColorStop(0, '#4f6d8a');
        grad.addColorStop(1, '#31465c');
        ctx.fillStyle = grad;
        ctx.fillRect(wx, wy, 36, 34);
        // Mullion
        ctx.fillStyle = '#d3d7dc';
        ctx.fillRect(wx + 17, wy, 2, 34);
        // Subtle diagonal sky reflection
        ctx.fillStyle = 'rgba(215,235,255,0.2)';
        ctx.beginPath();
        ctx.moveTo(wx, wy + 22);
        ctx.lineTo(wx + 24, wy);
        ctx.lineTo(wx + 32, wy);
        ctx.lineTo(wx + 8, wy + 34);
        ctx.closePath();
        ctx.fill();

        if ((row + col) % 2 === 0) {
          ectx.fillStyle = '#ffd59a';
          ectx.fillRect(wx + 2, wy + 2, 32, 30);
        }
      }
    }

    // Ground floor shopfront vitrine
    ctx.fillStyle = '#cbc4b8';
    ctx.fillRect(0, 196, 256, 60);
    for (let s = 0; s < 2; s++) {
      const sx = s * 128 + 10;
      ctx.fillStyle = '#404854';
      ctx.fillRect(sx - 2, 204, 112, 48);
      const vGrad = ctx.createLinearGradient(sx, 206, sx, 250);
      vGrad.addColorStop(0, '#3a4f66');
      vGrad.addColorStop(1, '#263442');
      ctx.fillStyle = vGrad;
      ctx.fillRect(sx, 206, 108, 44);
      // Warm interior vitrine glow band
      ctx.fillStyle = 'rgba(255,228,175,0.24)';
      ctx.fillRect(sx + 6, 212, 96, 28);
      ectx.fillStyle = '#ffdfa6';
      ectx.fillRect(sx + 4, 210, 100, 34);
    }

    return {
      albedo: finalizeTexture(c, 1, 1, aniso),
      emissive: finalizeTexture(ce, 1, 1, aniso),
    };
  }

  private buildResidentialFacade(aniso: number): THREE.CanvasTexture {
    const [c, ctx] = makeCanvas(256, 256);
    ctx.fillStyle = '#f3f1ed';
    ctx.fillRect(0, 0, 256, 256);

    for (let row = 0; row < 4; row++) {
      const y = row * 64;
      // Floor slab
      ctx.fillStyle = '#dcd7cd';
      ctx.fillRect(0, y + 58, 256, 6);
      for (let col = 0; col < 2; col++) {
        const x = col * 128 + 18;
        // Balcony recess + railing
        ctx.fillStyle = '#5c728a';
        ctx.fillRect(x, y + 12, 62, 34);
        ctx.fillStyle = '#ece9e3';
        ctx.fillRect(x - 4, y + 36, 70, 18);
        ctx.fillStyle = 'rgba(70,80,92,0.28)';
        for (let bx = x; bx < x + 64; bx += 8) {
          ctx.fillRect(bx, y + 36, 2, 16);
        }
        // Side window
        ctx.fillStyle = '#475c73';
        ctx.fillRect(x + 74, y + 16, 24, 26);
        ctx.strokeStyle = '#d9dde0';
        ctx.lineWidth = 2;
        ctx.strokeRect(x + 74, y + 16, 24, 26);
      }
    }
    return finalizeTexture(c, 1, 1, aniso);
  }

  private buildTowerFacade(aniso: number): {
    albedo: THREE.CanvasTexture;
    emissive: THREE.CanvasTexture;
  } {
    const [c, ctx] = makeCanvas(256, 256);
    const [ce, ectx] = makeCanvas(256, 256);

    ctx.fillStyle = '#ebeff2';
    ctx.fillRect(0, 0, 256, 256);
    ectx.fillStyle = '#000000';
    ectx.fillRect(0, 0, 256, 256);

    // Clean horizontal ribbon windows (modern São Paulo corporate/residential tower)
    for (let row = 0; row < 6; row++) {
      const y = row * 42 + 8;
      ctx.fillStyle = '#d1d8df';
      ctx.fillRect(0, y - 4, 256, 4);
      const grad = ctx.createLinearGradient(0, y, 0, y + 26);
      grad.addColorStop(0, '#5a7e9e');
      grad.addColorStop(1, '#395570');
      ctx.fillStyle = grad;
      ctx.fillRect(0, y, 256, 24);

      for (let col = 0; col < 8; col++) {
        const vx = col * 32;
        ctx.fillStyle = '#e5eaf0';
        ctx.fillRect(vx, y, 3, 24);
        if (((row * 7 + col * 3) % 5) === 0) {
          ectx.fillStyle = '#ffe0a8';
          ectx.fillRect(vx + 5, y + 4, 22, 16);
        }
      }
    }

    return {
      albedo: finalizeTexture(c, 1, 1, aniso),
      emissive: finalizeTexture(ce, 1, 1, aniso),
    };
  }

  private buildCivicFacade(aniso: number): THREE.CanvasTexture {
    const [c, ctx] = makeCanvas(256, 256);
    ctx.fillStyle = '#f2efe8';
    ctx.fillRect(0, 0, 256, 256);
    // Clean vertical architectural pilasters
    for (let x = 0; x < 256; x += 32) {
      ctx.fillStyle = '#ded8cc';
      ctx.fillRect(x, 0, 10, 256);
      ctx.fillStyle = '#48627d';
      ctx.fillRect(x + 12, 24, 18, 210);
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      ctx.fillRect(x + 14, 28, 6, 200);
    }
    ctx.fillStyle = '#d3cdc0';
    ctx.fillRect(0, 0, 256, 16);
    ctx.fillRect(0, 120, 256, 8);
    ctx.fillRect(0, 236, 256, 20);
    return finalizeTexture(c, 1, 1, aniso);
  }

  private buildMallFacade(aniso: number): THREE.CanvasTexture {
    const [c, ctx] = makeCanvas(256, 256);
    ctx.fillStyle = '#ede7dd';
    ctx.fillRect(0, 0, 256, 256);
    // Horizontal limestone bands + glazed atrium bays
    for (let y = 0; y < 256; y += 64) {
      ctx.fillStyle = '#d8d0c3';
      ctx.fillRect(0, y, 256, 18);
      ctx.fillStyle = '#4f7391';
      ctx.fillRect(10, y + 22, 108, 34);
      ctx.fillRect(138, y + 22, 108, 34);
      ctx.fillStyle = 'rgba(220,240,255,0.22)';
      ctx.fillRect(16, y + 24, 34, 30);
      ctx.fillRect(144, y + 24, 34, 30);
    }
    return finalizeTexture(c, 1, 1, aniso);
  }

  public getShopSignTexture(text: string, accentHex = '#1e3a5f'): THREE.CanvasTexture {
    const key = `${text}|${accentHex}`;
    const cached = this.signCache.get(key);
    if (cached) return cached;

    const [c, ctx] = makeCanvas(512, 96);
    const isSuaLoja = /SUA LOJA AQUI/i.test(text);

    ctx.fillStyle = isSuaLoja ? '#f8fafc' : accentHex;
    ctx.fillRect(0, 0, 512, 96);

    ctx.strokeStyle = isSuaLoja ? '#0284c7' : '#ffffff';
    ctx.lineWidth = 6;
    ctx.strokeRect(5, 5, 502, 86);

    ctx.fillStyle = isSuaLoja ? '#0f172a' : '#ffffff';
    ctx.font = '800 38px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const label = text.length > 22 ? text.slice(0, 21) + '…' : text;
    ctx.fillText(label, 256, isSuaLoja ? 40 : 50);

    if (isSuaLoja) {
      ctx.fillStyle = '#0284c7';
      ctx.font = '700 20px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText('ESPAÇO COMERCIAL • OSASCO', 256, 72);
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    this.signCache.set(key, tex);
    return tex;
  }

  public getStreetSignTexture(streetName: string): THREE.CanvasTexture {
    const clean = streetName.replace(/^Avenida\s+/i, 'Av. ').replace(/^Rua\s+/i, 'R. ');
    const cached = this.streetSignCache.get(clean);
    if (cached) return cached;

    const [c, ctx] = makeCanvas(512, 128);
    // Authentic blue Brazilian street-name sign ("placa azul de esquina")
    ctx.fillStyle = '#0e4a8c';
    ctx.fillRect(0, 0, 512, 128);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 8;
    ctx.strokeRect(8, 8, 496, 112);

    ctx.fillStyle = '#dbeafe';
    ctx.font = '700 20px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('OSASCO • CENTRO', 256, 36);

    ctx.fillStyle = '#ffffff';
    const fontSize = clean.length > 24 ? 30 : clean.length > 18 ? 36 : 42;
    ctx.font = `800 ${fontSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
    ctx.textBaseline = 'middle';
    const display = clean.length > 28 ? clean.slice(0, 27) + '…' : clean;
    ctx.fillText(display, 256, 78);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    this.streetSignCache.set(clean, tex);
    return tex;
  }

  public getLandmarkBannerTexture(title: string, subtitle: string, bg: string, fg = '#ffffff'): THREE.CanvasTexture {
    const [c, ctx] = makeCanvas(768, 160);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 768, 160);
    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.lineWidth = 6;
    ctx.strokeRect(8, 8, 752, 144);
    ctx.fillStyle = fg;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '800 50px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(title, 384, 66);
    ctx.globalAlpha = 0.88;
    ctx.font = '600 26px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(subtitle, 384, 118);
    ctx.globalAlpha = 1;
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  }
}
