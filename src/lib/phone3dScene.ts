import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { PhoneItem } from '../types/navigation';
import { CONDITION_MEANINGS } from '../types/navigation';
import { formatInr, formatPhoneAge } from '../data/samplePhones';

export interface BarScreenPose {
  x: number;
  y: number;
  h: number;
  rz: number;
  ry: number;
  rx: number;
  z: number;
  op: number;
  sx: number;
  sy: number;
  shadow: number;
}

// Authentic modern flagship smartphone proportions (width = 1.0, height = 1.98)
export const PHONE_ASPECT_HEIGHT = 1.98;

export function detectSoftwareWebGL(): boolean {
  if (typeof document === 'undefined') return true;
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export function cubicBezierY(x1: number, y1: number, x2: number, y2: number, t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  if (clamped === 0 || clamped === 1) return clamped;
  let s = clamped;
  for (let i = 0; i < 5; i++) {
    const inv = 1 - s;
    const x = 3 * inv * inv * s * x1 + 3 * inv * s * s * x2 + s * s * s;
    const dx =
      3 * inv * inv * x1 + 6 * inv * s * (x2 - x1) + 3 * s * s * (1 - x2);
    if (Math.abs(dx) < 1e-5) break;
    s = Math.max(0, Math.min(1, s - (x - clamped) / dx));
  }
  const inv = 1 - s;
  return 3 * inv * inv * s * y1 + 3 * inv * s * s * y2 + s * s * s;
}

function createRoundedRectShape(w: number, h: number, r: number): THREE.Shape {
  const shape = new THREE.Shape();
  const hw = w / 2;
  const hh = h / 2;
  const cr = Math.min(r, hw * 0.45, hh * 0.45);
  shape.moveTo(-hw + cr, -hh);
  shape.lineTo(hw - cr, -hh);
  shape.quadraticCurveTo(hw, -hh, hw, -hh + cr);
  shape.lineTo(hw, hh - cr);
  shape.quadraticCurveTo(hw, hh, hw - cr, hh);
  shape.lineTo(-hw + cr, hh);
  shape.quadraticCurveTo(-hw, hh, -hw, hh - cr);
  shape.lineTo(-hw, -hh + cr);
  shape.quadraticCurveTo(-hw, -hh, -hw + cr, -hh);
  return shape;
}

function createRoundedPlaneGeometry(w: number, h: number, r: number): THREE.ShapeGeometry {
  const shape = createRoundedRectShape(w, h, r);
  const geo = new THREE.ShapeGeometry(shape, 14);
  const pos = geo.attributes.position;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    uv[i * 2] = (pos.getX(i) + w / 2) / w;
    uv[i * 2 + 1] = (pos.getY(i) + h / 2) / h;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}

export function getBestPhotoForSide(phone: PhoneItem, side: 'front' | 'back'): {
  url: string | null;
  kind: 'unit' | 'reference' | 'none';
} {
  const unitMatch = phone.unitPhotos?.find((p) => p.side === side && p.url);
  if (unitMatch) return { url: unitMatch.url, kind: 'unit' };
  const refMatch = phone.referencePhotos?.find((p) => p.side === side && p.url);
  if (refMatch) return { url: refMatch.url, kind: 'reference' };
  if (side === 'front' && phone.frontPhotoUrl) {
    return { url: phone.frontPhotoUrl, kind: 'reference' };
  }
  if (side === 'back' && phone.backPhotoUrl) {
    return { url: phone.backPhotoUrl, kind: 'reference' };
  }
  return { url: null, kind: 'none' };
}

export type HeroViewPreset = 'front' | 'back' | 'angle';

function hasAnyPhotoForSide(phone: PhoneItem, side: 'front' | 'back'): boolean {
  return Boolean(getBestPhotoForSide(phone, side).url);
}

export function resolveFeaturedHeroPhones(phones: PhoneItem[], limit = 5): PhoneItem[] {
  const safeLimit = Math.max(1, limit);
  const scored = phones.map((phone, index) => {
    const hasFront = hasAnyPhotoForSide(phone, 'front');
    const hasBack = hasAnyPhotoForSide(phone, 'back');
    const hasPhoto = hasFront || hasBack;
    const isAvailable = phone.status === 'Available';
    let score = 0;
    if (hasPhoto && isAvailable) score = 4;
    else if (hasPhoto) score = 3;
    else if (isAvailable) score = 2;
    else score = 1;
    return { phone, score, index };
  });

  scored.sort((a, b) => (b.score !== a.score ? b.score - a.score : a.index - b.index));
  return scored.slice(0, safeLimit).map((entry) => entry.phone);
}

export function getPreferredHeroView(phone: PhoneItem): HeroViewPreset {
  const hasFront = hasAnyPhotoForSide(phone, 'front');
  const hasBack = hasAnyPhotoForSide(phone, 'back');
  if (!hasFront && hasBack) return 'back';
  return 'angle';
}

function mixTowardDark(hex: string, ratio = 0.72): string {
  const clean = hex.replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return '#1e1612';
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const tr = 30;
  const tg = 22;
  const tb = 18;
  const mr = Math.round(r * (1 - ratio) + tr * ratio);
  const mg = Math.round(g * (1 - ratio) + tg * ratio);
  const mb = Math.round(b * (1 - ratio) + tb * ratio);
  return `rgb(${mr}, ${mg}, ${mb})`;
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function wrapTextLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      line = candidate;
    } else {
      if (line) lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/**
 * Detects uniform light studio margins around a centered studio phone photo so the
 * actual phone display / back glass maps tightly edge-to-edge onto our 3D phone mesh.
 * Real handheld/used photos on non-uniform backgrounds are left 100% uncropped!
 */
interface StudioBounds {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  tightStudioCrop: boolean;
}

const _boundsCache = new Map<string, StudioBounds>();

function detectStudioSubjectBounds(img: HTMLImageElement, urlKey: string): StudioBounds {
  const cached = _boundsCache.get(urlKey);
  if (cached) return cached;

  const iw = img.naturalWidth;
  const ih = img.naturalHeight;
  const fallback: StudioBounds = { sx: 0, sy: 0, sw: iw, sh: ih, tightStudioCrop: false };

  try {
    const pw = 128;
    const ph = Math.max(96, Math.round((pw * ih) / Math.max(1, iw)));
    const probe = document.createElement('canvas');
    probe.width = pw;
    probe.height = ph;
    const pctx = probe.getContext('2d', { willReadFrequently: true });
    if (!pctx) return fallback;
    pctx.drawImage(img, 0, 0, pw, ph);
    const data = pctx.getImageData(0, 0, pw, ph).data;

    const getRgb = (x: number, y: number): [number, number, number] => {
      const idx = (y * pw + x) * 4;
      return [data[idx], data[idx + 1], data[idx + 2]];
    };

    // Sample top-left & top-right corners to verify clean studio sweep
    const corners: [number, number][] = [
      [3, 3],
      [pw - 4, 3],
      [3, ph - 4],
      [pw - 4, ph - 4],
    ];
    let rSum = 0;
    let gSum = 0;
    let bSum = 0;
    for (const [cx, cy] of corners) {
      const [r, g, b] = getRgb(cx, cy);
      rSum += r;
      gSum += g;
      bSum += b;
    }
    const bgR = rSum / 4;
    const bgG = gSum / 4;
    const bgB = bSum / 4;
    const bgBrightness = (bgR + bgG + bgB) / 3;

    // Only crop if outer corners are uniform bright studio sweep (> 190 luminance, low spread)
    if (bgBrightness < 190) {
      _boundsCache.set(urlKey, fallback);
      return fallback;
    }
    for (const [cx, cy] of corners) {
      const [r, g, b] = getRgb(cx, cy);
      if (Math.abs(r - bgR) + Math.abs(g - bgG) + Math.abs(b - bgB) > 28) {
        _boundsCache.set(urlKey, fallback);
        return fallback;
      }
    }

    const isForeground = (x: number, y: number) => {
      const [r, g, b] = getRgb(x, y);
      const diff = Math.abs(r - bgR) + Math.abs(g - bgG) + Math.abs(b - bgB);
      return diff > 36;
    };

    let minX = pw;
    let maxX = 0;
    let minY = ph;
    let maxY = 0;

    for (let y = 2; y < ph - 2; y++) {
      for (let x = 2; x < pw - 2; x++) {
        if (isForeground(x, y)) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }

    const fracW = (maxX - minX) / pw;
    const fracH = (maxY - minY) / ph;
    if (fracW < 0.25 || fracW > 0.92 || fracH < 0.4 || fracH > 0.96) {
      _boundsCache.set(urlKey, fallback);
      return fallback;
    }

    // Trim 1.2% inside detected bezel so studio background anti-aliasing never fringes onto the 3D frame
    const padX = (maxX - minX) * 0.015;
    const padY = (maxY - minY) * 0.012;
    const sx = Math.max(0, Math.round(((minX + padX) / pw) * iw));
    const sy = Math.max(0, Math.round(((minY + padY) / ph) * ih));
    const sw = Math.min(iw - sx, Math.round(((maxX - minX - padX * 2) / pw) * iw));
    const sh = Math.min(ih - sy, Math.round(((maxY - minY - padY * 2) / ph) * ih));

    const tight: StudioBounds = { sx, sy, sw, sh, tightStudioCrop: true };
    _boundsCache.set(urlKey, tight);
    return tight;
  } catch {
    return fallback;
  }
}

/**
 * Draws the phone's actual/reference HD image crisply onto the 3D smartphone panel.
 */
function drawPhoneFaceHD(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  urlKey: string,
  W: number,
  H: number,
): void {
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const bounds = detectStudioSubjectBounds(img, urlKey);
  ctx.fillStyle = '#1a1411';
  ctx.fillRect(0, 0, W, H);

  if (bounds.tightStudioCrop) {
    // Tightly map detected phone body onto our 3D smartphone face with cover fit
    const scale = Math.max(W / bounds.sw, H / bounds.sh);
    const dw = bounds.sw * scale;
    const dh = bounds.sh * scale;
    ctx.drawImage(
      img,
      bounds.sx,
      bounds.sy,
      bounds.sw,
      bounds.sh,
      (W - dw) / 2,
      (H - dh) / 2,
      dw,
      dh,
    );
  } else {
    // Landscape or mismatched aspect ratio photo (e.g. tabletop shot): frame cleanly on a warm matte card
    const imgAspect = img.naturalWidth / Math.max(1, img.naturalHeight);
    if (imgAspect > 0.78) {
      ctx.fillStyle = '#231a14';
      ctx.fillRect(0, 0, W, H);

      const padX = Math.round(W * 0.06);
      const cardY = Math.round(H * 0.14);
      const cardW = W - padX * 2;
      const cardH = Math.round(H * 0.62);

      ctx.fillStyle = '#f3ede2';
      roundRectPath(ctx, padX, cardY, cardW, cardH, 28);
      ctx.fill();

      ctx.save();
      roundRectPath(ctx, padX + 16, cardY + 16, cardW - 32, cardH - 32, 18);
      ctx.clip();
      const innerW = cardW - 32;
      const innerH = cardH - 32;
      const scale = Math.min(innerW / img.naturalWidth, innerH / img.naturalHeight);
      const dw = img.naturalWidth * scale;
      const dh = img.naturalHeight * scale;
      ctx.drawImage(
        img,
        padX + 16 + (innerW - dw) / 2,
        cardY + 16 + (innerH - dh) / 2,
        dw,
        dh,
      );
      ctx.restore();

      ctx.strokeStyle = 'rgba(245, 239, 230, 0.22)';
      ctx.lineWidth = 3;
      roundRectPath(ctx, padX, cardY, cardW, cardH, 28);
      ctx.stroke();

      ctx.fillStyle = 'rgba(245, 239, 230, 0.85)';
      ctx.textAlign = 'center';
      ctx.font = `600 ${Math.round(W * 0.036)}px "JetBrains Mono", monospace`;
      ctx.fillText('ACTUAL REFERENCE VIEW', W / 2, Math.round(H * 0.83));

      ctx.fillStyle = 'rgba(235, 162, 120, 0.9)';
      ctx.font = `500 ${Math.round(W * 0.03)}px "JetBrains Mono", monospace`;
      ctx.fillText('DRAG TO INSPECT 3D FRAME', W / 2, Math.round(H * 0.875));
    } else {
      // Portrait handheld / studio photo: contain cleanly so zero unit scratches or edges are lost
      const scale = Math.min(W / img.naturalWidth, H / img.naturalHeight);
      const dw = img.naturalWidth * scale;
      const dh = img.naturalHeight * scale;
      ctx.drawImage(img, (W - dw) / 2, (H - dh) / 2, dw, dh);
    }
  }
}

function buildFrontCanvasTexture(
  phone: PhoneItem,
  loadedImage: HTMLImageElement | null,
  frontUrl: string | null,
  maxAniso: number,
  isSoftwareGl: boolean,
): THREE.CanvasTexture {
  const W = isSoftwareGl ? 512 : 1024;
  const H = Math.round(W * PHONE_ASPECT_HEIGHT);
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    if (loadedImage && loadedImage.naturalWidth > 0 && frontUrl) {
      drawPhoneFaceHD(ctx, loadedImage, frontUrl, W, H);
    } else {
      const accent = phone.accentHex || '#9c4221';
      const grad = ctx.createLinearGradient(0, 0, W, H);
      grad.addColorStop(0, '#211813');
      grad.addColorStop(0.52, mixTowardDark(accent, 0.58));
      grad.addColorStop(1, '#16100d');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);

      ctx.strokeStyle = 'rgba(245,239,230,0.22)';
      ctx.lineWidth = 4;
      roundRectPath(ctx, 44, 44, W - 88, H - 88, 44);
      ctx.stroke();

      ctx.fillStyle = 'rgba(245,239,230,0.78)';
      ctx.font = `500 ${Math.round(W * 0.04)}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'center';
      ctx.fillText(phone.brand.toUpperCase(), W / 2, H * 0.28);

      ctx.fillStyle = '#fffdf9';
      ctx.font = `700 ${Math.round(W * 0.105)}px "Barlow Condensed", system-ui, sans-serif`;
      const titleLines = wrapTextLines(ctx, phone.name, W - 140);
      titleLines.slice(0, 3).forEach((ln, idx) => {
        ctx.fillText(ln, W / 2, H * 0.4 + idx * Math.round(W * 0.105));
      });

      ctx.fillStyle = '#eba278';
      ctx.font = `600 ${Math.round(W * 0.07)}px "JetBrains Mono", monospace`;
      ctx.fillText(formatInr(phone.priceInr), W / 2, H * 0.64);

      const hasBack = hasAnyPhotoForSide(phone, 'back');
      ctx.fillStyle = 'rgba(245,239,230,0.78)';
      ctx.font = `500 ${Math.round(W * 0.034)}px "JetBrains Mono", monospace`;
      ctx.fillText(hasBack ? 'View back for photo' : 'Photo coming soon', W / 2, H * 0.78);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(16, maxAniso);
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

function buildBackCanvasTexture(
  phone: PhoneItem,
  loadedBackImage: HTMLImageElement | null,
  backUrl: string | null,
  maxAniso: number,
  isSoftwareGl: boolean,
): THREE.CanvasTexture {
  const W = isSoftwareGl ? 512 : 1024;
  const H = Math.round(W * PHONE_ASPECT_HEIGHT);
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    if (loadedBackImage && loadedBackImage.naturalWidth > 0 && backUrl) {
      drawPhoneFaceHD(ctx, loadedBackImage, backUrl, W, H);
    } else {
      const accent = phone.accentHex || '#9c4221';
      const ink = '#fffdf9';

      const bgGrad = ctx.createLinearGradient(0, 0, W, H);
      bgGrad.addColorStop(0, mixTowardDark(accent, 0.35));
      bgGrad.addColorStop(1, mixTowardDark(accent, 0.72));
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, W, H);

      ctx.fillStyle = ink;
      ctx.textAlign = 'center';
      ctx.font = `700 ${Math.round(W * 0.09)}px "Barlow Condensed", system-ui, sans-serif`;
      ctx.fillText('GETSETMOBILES', W / 2, H * 0.14);

      ctx.fillStyle = 'rgba(245,239,230,0.82)';
      ctx.font = `500 ${Math.round(W * 0.035)}px "JetBrains Mono", monospace`;
      ctx.fillText(`${phone.name.toUpperCase()}`, W / 2, H * 0.185);

      const cardX = W * 0.09;
      const cardW = W * 0.82;
      const cardY = H * 0.23;
      const cardH = H * 0.56;

      ctx.fillStyle = 'rgba(255, 253, 249, 0.96)';
      roundRectPath(ctx, cardX, cardY, cardW, cardH, 28);
      ctx.fill();

      ctx.fillStyle = '#231a14';
      ctx.textAlign = 'left';
      ctx.font = `700 ${Math.round(W * 0.072)}px "Barlow Condensed", system-ui, sans-serif`;
      ctx.fillText('VERIFIED SPECS', cardX + 36, cardY + 72);

      ctx.fillStyle = '#5c4d41';
      ctx.font = `400 ${Math.round(W * 0.032)}px "JetBrains Mono", monospace`;
      ctx.fillText(
        `${formatInr(phone.priceInr)} · Age: ${formatPhoneAge(phone.ageMonths)}`,
        cardX + 36,
        cardY + 118,
      );

      ctx.fillStyle = '#9c4221';
      ctx.fillRect(cardX + 36, cardY + 142, cardW - 72, 3);

      const specRows: [string, string][] = [
        ['Memory', phone.ramGb !== undefined ? `${phone.ramGb} GB RAM` : 'Not provided'],
        ['Storage', phone.storageGb !== undefined ? `${phone.storageGb} GB` : 'Not provided'],
        ['Display', phone.displayInches !== undefined ? `${phone.displayInches}"` : 'Not provided'],
        ['Camera', phone.cameraMp !== undefined ? `${phone.cameraMp} MP` : 'Not provided'],
        ['Battery', phone.batteryMah !== undefined ? `${phone.batteryMah} mAh` : 'Not provided'],
        ['Warranty', phone.warranty || 'Not provided'],
      ];

      const rowStart = cardY + 216;
      const rowStep = H * 0.068;
      specRows.forEach(([label, value], i) => {
        const ry = rowStart + i * rowStep;
        ctx.fillStyle = '#231a14';
        ctx.font = `${i < 2 ? '700' : '500'} ${Math.round(W * 0.036)}px "JetBrains Mono", monospace`;
        ctx.textAlign = 'left';
        ctx.fillText(label, cardX + 36, ry);
        ctx.textAlign = 'right';
        ctx.fillText(value.slice(0, 16), cardX + cardW - 36, ry);

        ctx.fillStyle = 'rgba(35, 26, 20, 0.14)';
        ctx.fillRect(cardX + 36, ry + 22, cardW - 72, 1.5);
      });

      ctx.fillStyle = 'rgba(245,239,230,0.88)';
      ctx.textAlign = 'center';
      ctx.font = `500 ${Math.round(W * 0.034)}px "JetBrains Mono", monospace`;
      const condDesc = phone.conditionMeaning || CONDITION_MEANINGS[phone.condition];
      const condLines = wrapTextLines(ctx, condDesc, W * 0.78);
      condLines.slice(0, 2).forEach((ln, idx) => {
        ctx.fillText(ln, W / 2, H * 0.855 + idx * Math.round(W * 0.044));
      });
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(16, maxAniso);
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

function buildContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(
      size / 2,
      size / 2,
      14,
      size / 2,
      size / 2,
      size / 2,
    );
    grad.addColorStop(0, 'rgba(35, 26, 20, 0.38)');
    grad.addColorStop(0.55, 'rgba(35, 26, 20, 0.16)');
    grad.addColorStop(1, 'rgba(35, 26, 20, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

export interface CompositePhoneSlot {
  group: THREE.Group;
  frontMat: THREE.MeshPhysicalMaterial;
  backMat: THREE.MeshPhysicalMaterial;
  frameMat: THREE.MeshStandardMaterial;
  shadowMesh: THREE.Mesh;
  shadowMat: THREE.MeshBasicMaterial;
  assignedKey: string;
}

function createCompositePhoneRig(
  sharedGeos: {
    chassisGeo: THREE.ExtrudeGeometry;
    faceGeo: THREE.ShapeGeometry;
    buttonGeo: THREE.BoxGeometry;
    portGeo: THREE.BoxGeometry;
    shadowGeo: THREE.PlaneGeometry;
  },
  shadowTex: THREE.CanvasTexture,
  sharedMetalTrimMat: THREE.MeshStandardMaterial,
): CompositePhoneSlot {
  const group = new THREE.Group();

  const frameMat = new THREE.MeshStandardMaterial({
    color: 0xd1d5db,
    metalness: 0.88,
    roughness: 0.22,
    transparent: true,
    opacity: 1,
  });

  const chassis = new THREE.Mesh(sharedGeos.chassisGeo, frameMat);
  group.add(chassis);

  // Front HD screen panel (+Z)
  const frontMat = new THREE.MeshPhysicalMaterial({
    transparent: true,
    opacity: 1,
    roughness: 0.12,
    metalness: 0.02,
    clearcoat: 0.72,
    clearcoatRoughness: 0.1,
    envMapIntensity: 0.32,
  });
  const frontMesh = new THREE.Mesh(sharedGeos.faceGeo, frontMat);
  frontMesh.position.z = 0.05;
  group.add(frontMesh);

  // Back HD panel (-Z, rotated PI on Y so facing -Z cleanly)
  const backMat = new THREE.MeshPhysicalMaterial({
    transparent: true,
    opacity: 1,
    roughness: 0.16,
    metalness: 0.02,
    clearcoat: 0.65,
    clearcoatRoughness: 0.14,
    envMapIntensity: 0.32,
  });
  const backMesh = new THREE.Mesh(sharedGeos.faceGeo, backMat);
  backMesh.rotation.y = Math.PI;
  backMesh.position.z = -0.05;
  group.add(backMesh);

  // Tactile side power & volume buttons
  const powerBtn = new THREE.Mesh(sharedGeos.buttonGeo, sharedMetalTrimMat);
  powerBtn.position.set(0.514, 0.16, 0);
  group.add(powerBtn);

  const volBtn = new THREE.Mesh(sharedGeos.buttonGeo, sharedMetalTrimMat);
  volBtn.scale.set(1, 1.9, 1);
  volBtn.position.set(0.514, 0.44, 0);
  group.add(volBtn);

  // Bottom USB-C port
  const port = new THREE.Mesh(sharedGeos.portGeo, sharedMetalTrimMat);
  port.position.set(0, -PHONE_ASPECT_HEIGHT / 2 - 0.002, 0);
  group.add(port);

  // Soft contact shadow ellipse underneath
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    opacity: 0.65,
    depthWrite: false,
  });
  const shadowMesh = new THREE.Mesh(sharedGeos.shadowGeo, shadowMat);
  shadowMesh.renderOrder = -1;

  return {
    group,
    frontMat,
    backMat,
    frameMat,
    shadowMesh,
    shadowMat,
    assignedKey: '',
  };
}

export interface Phone3DStageController {
  setFeaturedPhones: (phones: PhoneItem[]) => void;
  renderFrame: (
    poses: Array<{ pose: BarScreenPose; phone: PhoneItem }>,
    stageW: number,
    stageH: number,
  ) => void;
  raycastPhones: (clientX: number, clientY: number) => number | null;
  dispose: () => void;
  isSupported: () => boolean;
}

const _raycaster = new THREE.Raycaster();
const _pointerNdc = new THREE.Vector2();

export function createPhone3DStage(
  canvas: HTMLCanvasElement,
  onContextLost?: () => void,
): Phone3DStageController {
  const isSoftwareGl = detectSoftwareWebGL();
  let supported = true;
  let renderer: THREE.WebGLRenderer | null = null;
  let pmremEnvTex: THREE.Texture | null = null;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 1, 10, 8000);

  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !isSoftwareGl,
      alpha: true,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    const maxDpr = isSoftwareGl ? 1 : 2;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
  } catch {
    supported = false;
  }

  const maxAniso = renderer ? renderer.capabilities.getMaxAnisotropy() : 1;

  if (renderer) {
    try {
      const pmrem = new THREE.PMREMGenerator(renderer);
      const envScene = new RoomEnvironment();
      pmremEnvTex = pmrem.fromScene(envScene, 0.04).texture;
      scene.environment = pmremEnvTex;
      envScene.dispose();
      pmrem.dispose();
    } catch {
      // Fall back to directional + hemisphere lights cleanly
    }

    const hemi = new THREE.HemisphereLight(0xfff7ec, 0x3e2c21, 0.92);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff3e0, 1.35);
    keyLight.position.set(-1.2, 1.6, 2.2);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xf2c99b, 0.85);
    rimLight.position.set(1.5, 0.4, -1.6);
    scene.add(rimLight);
  }

  // Authentic slim metallic smartphone chassis (1.0 x 1.98)
  const chassisShape = createRoundedRectShape(1.0, PHONE_ASPECT_HEIGHT, 0.125);
  const chassisGeo = new THREE.ExtrudeGeometry(chassisShape, {
    depth: 0.074,
    bevelEnabled: true,
    bevelThickness: 0.011,
    bevelSize: 0.011,
    bevelSegments: 3,
    curveSegments: 16,
  });
  chassisGeo.center();

  const faceGeo = createRoundedPlaneGeometry(0.955, PHONE_ASPECT_HEIGHT - 0.045, 0.105);
  const buttonGeo = new THREE.BoxGeometry(0.022, 0.13, 0.03);
  const portGeo = new THREE.BoxGeometry(0.16, 0.016, 0.032);
  const shadowGeo = new THREE.PlaneGeometry(1.5, PHONE_ASPECT_HEIGHT * 0.34);

  const sharedGeos = {
    chassisGeo,
    faceGeo,
    buttonGeo,
    portGeo,
    shadowGeo,
  };

  const shadowTex = buildContactShadowTexture();
  const sharedMetalTrimMat = new THREE.MeshStandardMaterial({
    color: 0x594538,
    metalness: 0.9,
    roughness: 0.24,
  });

  const pool: CompositePhoneSlot[] = [];
  for (let i = 0; i < 6; i++) {
    const slot = createCompositePhoneRig(sharedGeos, shadowTex, sharedMetalTrimMat);
    slot.group.visible = false;
    slot.shadowMesh.visible = false;
    scene.add(slot.group);
    scene.add(slot.shadowMesh);
    pool.push(slot);
  }

  interface CachedPhoneTextures {
    sig: string;
    frontTex: THREE.CanvasTexture;
    backTex: THREE.CanvasTexture;
    accentHex: string;
  }
  const texCache = new Map<number, CachedPhoneTextures>();
  const loadedImages = new Map<string, HTMLImageElement>();
  let currentFeatured: PhoneItem[] = [];
  let cachedW = 0;
  let cachedH = 0;

  function syncSize(stageW: number, stageH: number): { vw: number; vh: number } {
    const vw = Math.max(240, Math.round(stageW));
    const vh = Math.max(240, Math.round(stageH));
    const D = Math.max(920, Math.min(2400, 1480 * Math.min(vw / 1280, vh / 760)));

    if (renderer && (vw !== cachedW || vh !== cachedH)) {
      cachedW = vw;
      cachedH = vh;
      renderer.setSize(vw, vh, false);
      camera.aspect = vw / Math.max(1, vh);
      camera.fov = (2 * Math.atan(vh / 2 / D) * 180) / Math.PI;
      camera.near = 10;
      camera.far = 4 * D;
      camera.position.set(0, 0, D);
      camera.updateProjectionMatrix();
    }
    return { vw, vh };
  }

  function primeImage(url: string | null, phoneId: number): HTMLImageElement | null {
    if (!url) return null;
    if (!loadedImages.has(url)) {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.referrerPolicy = 'no-referrer';
      img.onload = () => {
        texCache.delete(phoneId);
      };
      img.src = url;
      loadedImages.set(url, img);
    }
    const imgEl = loadedImages.get(url) ?? null;
    return imgEl && imgEl.complete && imgEl.naturalWidth > 0 ? imgEl : null;
  }

  function ensurePhoneTextures(phone: PhoneItem): CachedPhoneTextures {
    const frontPhoto = getBestPhotoForSide(phone, 'front');
    const backPhoto = getBestPhotoForSide(phone, 'back');
    const readyFront = primeImage(frontPhoto.url, phone.id);
    const readyBack = primeImage(backPhoto.url, phone.id);

    const sig = `${phone.id}|${phone.name}|${phone.priceInr}|${phone.ramGb ?? ''}|${phone.storageGb ?? ''}|${phone.condition}|${phone.status}|f:${frontPhoto.url ?? 'none'}:${readyFront ? 'ok' : 'wait'}|b:${backPhoto.url ?? 'none'}:${readyBack ? 'ok' : 'wait'}`;
    const existing = texCache.get(phone.id);

    if (existing && existing.sig === sig) {
      return existing;
    }

    if (existing) {
      existing.frontTex.dispose();
      existing.backTex.dispose();
    }

    const entry: CachedPhoneTextures = {
      sig,
      frontTex: buildFrontCanvasTexture(phone, readyFront, frontPhoto.url, maxAniso, isSoftwareGl),
      backTex: buildBackCanvasTexture(phone, readyBack, backPhoto.url, maxAniso, isSoftwareGl),
      accentHex: phone.accentHex || '#9c4221',
    };
    texCache.set(phone.id, entry);
    return entry;
  }

  function applySlotPose(
    slot: CompositePhoneSlot,
    pose: BarScreenPose,
    phone: PhoneItem,
    vw: number,
    vh: number,
  ): void {
    if (pose.op <= 0.01) {
      slot.group.visible = false;
      slot.shadowMesh.visible = false;
      return;
    }

    const textures = ensurePhoneTextures(phone);
    if (slot.assignedKey !== textures.sig) {
      slot.frontMat.map = textures.frontTex;
      slot.frontMat.needsUpdate = true;
      slot.backMat.map = textures.backTex;
      slot.backMat.needsUpdate = true;
      slot.frameMat.color.set(textures.accentHex).lerp(new THREE.Color(0xcfc3b4), 0.72);
      slot.assignedKey = textures.sig;
    }

    slot.group.visible = true;
    const scaleBase = pose.h / PHONE_ASPECT_HEIGHT;
    slot.group.position.set(pose.x - vw / 2, vh / 2 - pose.y, pose.z);
    slot.group.scale.set(scaleBase * pose.sx, scaleBase * pose.sy, scaleBase);
    slot.group.rotation.order = 'ZYX';
    slot.group.rotation.set(
      (pose.rx * Math.PI) / 180,
      (pose.ry * Math.PI) / 180,
      (-pose.rz * Math.PI) / 180,
    );
    slot.group.userData.phoneId = phone.id;

    slot.frontMat.opacity = pose.op;
    slot.backMat.opacity = pose.op;
    slot.frameMat.opacity = pose.op;

    const shadowOp = 0.72 * pose.op * pose.shadow;
    if (shadowOp <= 0.01) {
      slot.shadowMesh.visible = false;
    } else {
      slot.shadowMesh.visible = true;
      slot.shadowMesh.position.set(
        pose.x - vw / 2,
        vh / 2 - (pose.y + pose.h * 0.56),
        pose.z - pose.h * 0.16,
      );
      slot.shadowMesh.scale.set(scaleBase * 1.12, scaleBase, 1);
      slot.shadowMesh.rotation.set(0, 0, (-pose.rz * 0.25 * Math.PI) / 180);
      slot.shadowMat.opacity = shadowOp;
    }
  }

  function handleLost(e: Event) {
    e.preventDefault();
    supported = false;
    onContextLost?.();
  }
  function handleRestored() {
    supported = true;
    texCache.clear();
  }
  canvas.addEventListener('webglcontextlost', handleLost);
  canvas.addEventListener('webglcontextrestored', handleRestored);

  if (typeof document !== 'undefined' && document.fonts?.ready) {
    void document.fonts.ready.then(() => {
      texCache.clear();
    });
  }

  return {
    isSupported: () => supported && renderer !== null,
    setFeaturedPhones: (phones: PhoneItem[]) => {
      currentFeatured = phones;
      for (const p of currentFeatured) {
        ensurePhoneTextures(p);
      }
    },
    renderFrame: (poses, stageW, stageH) => {
      if (!supported || !renderer) return;
      const { vw, vh } = syncSize(stageW, stageH);

      for (let i = 0; i < pool.length; i++) {
        const entry = poses[i];
        const slot = pool[i];
        if (entry) {
          applySlotPose(slot, entry.pose, entry.phone, vw, vh);
        } else {
          slot.group.visible = false;
          slot.shadowMesh.visible = false;
        }
      }

      renderer.render(scene, camera);
    },
    raycastPhones: (clientX, clientY) => {
      if (!supported || !renderer) return null;
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      _pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      _pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      _raycaster.setFromCamera(_pointerNdc, camera);
      const visibleGroups = pool
        .filter((s) => s.group.visible)
        .map((s) => s.group);
      const hits = _raycaster.intersectObjects(visibleGroups, true);
      if (hits.length === 0) return null;
      let obj: THREE.Object3D | null = hits[0].object;
      while (obj && obj.userData.phoneId === undefined) {
        obj = obj.parent;
      }
      return typeof obj?.userData?.phoneId === 'number' ? (obj.userData.phoneId as number) : null;
    },
    dispose: () => {
      canvas.removeEventListener('webglcontextlost', handleLost);
      canvas.removeEventListener('webglcontextrestored', handleRestored);
      for (const cached of texCache.values()) {
        cached.frontTex.dispose();
        cached.backTex.dispose();
      }
      texCache.clear();
      shadowTex.dispose();
      pmremEnvTex?.dispose();
      Object.values(sharedGeos).forEach((g) => g.dispose());
      sharedMetalTrimMat.dispose();
      for (const slot of pool) {
        slot.frontMat.dispose();
        slot.backMat.dispose();
        slot.frameMat.dispose();
        slot.shadowMat.dispose();
      }
      renderer?.dispose();
    },
  };
}

export interface Hero3DStageController {
  isSupported: () => boolean;
  isSoftwareRenderer: () => boolean;
  setPhone: (phone: PhoneItem, finishHex?: string) => void;
  setPreset: (preset: HeroViewPreset, immediate?: boolean) => void;
  setTheme: (isDark: boolean) => void;
  setPaused: (paused: boolean) => void;
  resize: (width: number, height: number) => void;
  dispose: () => void;
}

const PRESET_ANGLES: Record<HeroViewPreset, { ry: number; rx: number }> = {
  front: { ry: 0, rx: 0.03 },
  back: { ry: Math.PI - 0.34, rx: 0.06 },
  angle: { ry: -0.44, rx: 0.07 },
};

const _heroColorTmp = new THREE.Color();
const _heroBaseTitaniumLight = new THREE.Color(0xd5c8b8);
const _heroBaseTitaniumDark = new THREE.Color(0x9a8470);

export function createHero3DStage(
  canvas: HTMLCanvasElement,
  callbacks: {
    onContextLost?: () => void;
    onContextRestored?: () => void;
  } = {},
): Hero3DStageController {
  const isSoftwareGl = detectSoftwareWebGL();
  let supported = true;
  let disposed = false;
  let renderer: THREE.WebGLRenderer | null = null;
  let pmremEnvTex: THREE.Texture | null = null;
  let hemi: THREE.HemisphereLight | null = null;
  let keyLight: THREE.DirectionalLight | null = null;
  let rimLight: THREE.DirectionalLight | null = null;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.5, 40);
  camera.position.set(0, 0, 5.1);

  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !isSoftwareGl,
      alpha: true,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    const maxDpr = isSoftwareGl ? 1 : 2;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
  } catch {
    supported = false;
  }

  const maxAniso = renderer ? renderer.capabilities.getMaxAnisotropy() : 1;

  if (renderer) {
    try {
      const pmrem = new THREE.PMREMGenerator(renderer);
      const envScene = new RoomEnvironment();
      pmremEnvTex = pmrem.fromScene(envScene, 0.04).texture;
      scene.environment = pmremEnvTex;
      envScene.dispose();
      pmrem.dispose();
    } catch {
      // Lights alone remain crisp
    }

    hemi = new THREE.HemisphereLight(0xfff7ec, 0x3e2c21, 0.96);
    scene.add(hemi);

    keyLight = new THREE.DirectionalLight(0xfff3e0, 1.38);
    keyLight.position.set(-2.2, 2.8, 3.6);
    scene.add(keyLight);

    rimLight = new THREE.DirectionalLight(0xf2c99b, 0.9);
    rimLight.position.set(2.6, 0.8, -2.4);
    scene.add(rimLight);
  }

  const chassisShape = createRoundedRectShape(1.0, PHONE_ASPECT_HEIGHT, 0.125);
  const chassisGeo = new THREE.ExtrudeGeometry(chassisShape, {
    depth: 0.074,
    bevelEnabled: true,
    bevelThickness: 0.011,
    bevelSize: 0.011,
    bevelSegments: 3,
    curveSegments: 18,
  });
  chassisGeo.center();

  const faceGeo = createRoundedPlaneGeometry(0.955, PHONE_ASPECT_HEIGHT - 0.045, 0.105);
  const buttonGeo = new THREE.BoxGeometry(0.022, 0.13, 0.03);
  const portGeo = new THREE.BoxGeometry(0.16, 0.016, 0.032);
  const shadowGeo = new THREE.PlaneGeometry(1.75, 0.52);
  const sharedGeos = { chassisGeo, faceGeo, buttonGeo, portGeo, shadowGeo };

  const shadowTex = buildContactShadowTexture();
  const sharedMetalTrimMat = new THREE.MeshStandardMaterial({
    color: 0x594538,
    metalness: 0.9,
    roughness: 0.24,
  });

  const phoneSlot = createCompositePhoneRig(sharedGeos, shadowTex, sharedMetalTrimMat);
  phoneSlot.shadowMesh.position.set(0, -1.26, -0.2);
  phoneSlot.shadowMesh.rotation.set(0, 0, 0);
  scene.add(phoneSlot.group);
  scene.add(phoneSlot.shadowMesh);

  interface CachedHeroTex {
    sig: string;
    frontTex: THREE.CanvasTexture;
    backTex: THREE.CanvasTexture;
  }
  const texCache = new Map<number, CachedHeroTex>();
  const loadedImages = new Map<string, HTMLImageElement>();

  let currentPhone: PhoneItem | null = null;
  let currentFinishHex: string | undefined;
  let isDarkTheme = false;
  let isPaused = false;
  let isDragging = false;
  let userHasDragged = false;
  let activePreset: HeroViewPreset = 'angle';
  let curRy = PRESET_ANGLES.angle.ry;
  let curRx = PRESET_ANGLES.angle.rx;
  let targetRy = curRy;
  let targetRx = curRx;
  let swayClock = 0;
  let lastTime = 0;
  let rafId = 0;
  let pacingTimer = 0;
  let cachedW = 0;
  let cachedH = 0;
  let dragStartX = 0;
  let dragStartY = 0;
  let dragBaseRy = 0;
  let dragBaseRx = 0;
  let reducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  const mediaQuery =
    typeof window !== 'undefined' ? window.matchMedia?.('(prefers-reduced-motion: reduce)') : null;

  function applyThemeLights() {
    if (!hemi || !keyLight || !rimLight) return;
    if (isDarkTheme) {
      hemi.color.setHex(0xffeede);
      hemi.groundColor.setHex(0x2a1c15);
      hemi.intensity = 0.86;
      keyLight.color.setHex(0xffe8cc);
      keyLight.intensity = 1.5;
      rimLight.color.setHex(0xe5a270);
      rimLight.intensity = 1.08;
      phoneSlot.shadowMat.opacity = 0.62;
    } else {
      hemi.color.setHex(0xfff7ec);
      hemi.groundColor.setHex(0x4b382b);
      hemi.intensity = 0.96;
      keyLight.color.setHex(0xfff4e4);
      keyLight.intensity = 1.38;
      rimLight.color.setHex(0xf2c99b);
      rimLight.intensity = 0.85;
      phoneSlot.shadowMat.opacity = 0.44;
    }
    applyFrameTint();
  }

  function applyFrameTint() {
    const baseHex = currentFinishHex || currentPhone?.accentHex || '#8f6b53';
    _heroColorTmp.set(baseHex);
    const blendTarget = isDarkTheme ? _heroBaseTitaniumDark : _heroBaseTitaniumLight;
    const blendRatio = currentFinishHex ? 0.25 : 0.65;
    phoneSlot.frameMat.color.copy(_heroColorTmp).lerp(blendTarget, blendRatio);
    phoneSlot.frameMat.needsUpdate = true;
  }

  function scheduleRender() {
    if (disposed || !supported || !renderer || rafId !== 0 || pacingTimer !== 0) return;
    rafId = window.requestAnimationFrame(tick);
  }

  function primeImage(url: string | null, phoneId: number): HTMLImageElement | null {
    if (!url) return null;
    if (!loadedImages.has(url)) {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.referrerPolicy = 'no-referrer';
      img.onload = () => {
        if (disposed) return;
        texCache.delete(phoneId);
        if (currentPhone && currentPhone.id === phoneId) {
          syncPhoneTextures(currentPhone);
          scheduleRender();
        }
      };
      img.src = url;
      loadedImages.set(url, img);
    }
    const imgEl = loadedImages.get(url) ?? null;
    return imgEl && imgEl.complete && imgEl.naturalWidth > 0 ? imgEl : null;
  }

  function syncPhoneTextures(phone: PhoneItem) {
    const frontPhoto = getBestPhotoForSide(phone, 'front');
    const backPhoto = getBestPhotoForSide(phone, 'back');
    const readyFront = primeImage(frontPhoto.url, phone.id);
    const readyBack = primeImage(backPhoto.url, phone.id);

    const sig = `${phone.id}|${phone.name}|${phone.priceInr}|${phone.ramGb ?? ''}|${phone.storageGb ?? ''}|${phone.condition}|f:${frontPhoto.url ?? 'none'}:${readyFront ? 'ok' : 'wait'}|b:${backPhoto.url ?? 'none'}:${readyBack ? 'ok' : 'wait'}`;
    let entry = texCache.get(phone.id);
    if (!entry || entry.sig !== sig) {
      if (entry) {
        entry.frontTex.dispose();
        entry.backTex.dispose();
      }
      entry = {
        sig,
        frontTex: buildFrontCanvasTexture(phone, readyFront, frontPhoto.url, maxAniso, isSoftwareGl),
        backTex: buildBackCanvasTexture(phone, readyBack, backPhoto.url, maxAniso, isSoftwareGl),
      };
      texCache.set(phone.id, entry);
    }
    if (phoneSlot.assignedKey !== sig) {
      phoneSlot.frontMat.map = entry.frontTex;
      phoneSlot.frontMat.needsUpdate = true;
      phoneSlot.backMat.map = entry.backTex;
      phoneSlot.backMat.needsUpdate = true;
      phoneSlot.assignedKey = sig;
    }
    applyFrameTint();
  }

  function renderOnce() {
    if (disposed || !supported || !renderer) return;
    phoneSlot.group.rotation.order = 'YXZ';
    phoneSlot.group.rotation.set(curRx, curRy, 0);
    const floatY = reducedMotion ? 0 : Math.sin(swayClock * 0.9) * 0.035;
    const verticalLift = cachedW < 480 ? 0.24 : 0.16;
    phoneSlot.group.position.set(0, verticalLift + floatY, 0);
    phoneSlot.shadowMesh.position.set(0, verticalLift - 1.18, -0.2);
    phoneSlot.shadowMesh.scale.set(
      1 - Math.abs(Math.sin(curRy)) * 0.16,
      1,
      1,
    );
    renderer.render(scene, camera);
  }

  function tick(now: number) {
    rafId = 0;
    if (disposed || !supported || !renderer) return;

    const dt = lastTime === 0 ? 1 / 60 : Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;

    const shouldSway =
      !reducedMotion &&
      !isSoftwareGl &&
      !isPaused &&
      !isDragging &&
      !userHasDragged &&
      typeof document !== 'undefined' &&
      !document.hidden;

    if (shouldSway) {
      swayClock += dt;
    }

    const presetOffsetRy = shouldSway ? Math.sin(swayClock * 0.55) * 0.11 : 0;
    const presetOffsetRx = shouldSway ? Math.cos(swayClock * 0.42) * 0.025 : 0;
    const desiredRy = isDragging ? targetRy : targetRy + presetOffsetRy;
    const desiredRx = isDragging ? targetRx : targetRx + presetOffsetRx;

    if (reducedMotion) {
      curRy = desiredRy;
      curRx = desiredRx;
    } else {
      const lambda = isDragging ? 18 : 6.5;
      curRy = THREE.MathUtils.damp(curRy, desiredRy, lambda, dt);
      curRx = THREE.MathUtils.damp(curRx, desiredRx, lambda, dt);
    }

    renderOnce();

    const settled =
      Math.abs(curRy - desiredRy) < 0.002 && Math.abs(curRx - desiredRx) < 0.002;
    const keepAnimating = isDragging || shouldSway || !settled;

    if (keepAnimating) {
      if (isSoftwareGl && !isDragging) {
        pacingTimer = window.setTimeout(() => {
          pacingTimer = 0;
          scheduleRender();
        }, 120);
      } else {
        scheduleRender();
      }
    } else {
      lastTime = 0;
    }
  }

  function onPointerDown(e: PointerEvent) {
    if (!supported) return;
    isDragging = true;
    userHasDragged = true;
    dragStartX = e.clientX;
    dragStartY = e.clientY;
    dragBaseRy = targetRy;
    dragBaseRx = targetRx;
    canvas.setPointerCapture?.(e.pointerId);
    scheduleRender();
  }

  function onPointerMove(e: PointerEvent) {
    if (!isDragging) return;
    const dx = e.clientX - dragStartX;
    const dy = e.clientY - dragStartY;
    targetRy = dragBaseRy + dx * 0.0085;
    targetRx = Math.max(-0.42, Math.min(0.42, dragBaseRx + dy * 0.005));
    scheduleRender();
  }

  function onPointerUp(e: PointerEvent) {
    if (!isDragging) return;
    isDragging = false;
    canvas.releasePointerCapture?.(e.pointerId);
    scheduleRender();
  }

  function onVisibilityChange() {
    if (typeof document !== 'undefined' && !document.hidden) {
      lastTime = 0;
      scheduleRender();
    }
  }

  function onReducedMotionChange(ev: MediaQueryListEvent) {
    reducedMotion = ev.matches;
    scheduleRender();
  }

  function onContextLost(e: Event) {
    e.preventDefault();
    supported = false;
    callbacks.onContextLost?.();
  }

  function onContextRestored() {
    supported = true;
    texCache.clear();
    if (currentPhone) syncPhoneTextures(currentPhone);
    callbacks.onContextRestored?.();
    scheduleRender();
  }

  canvas.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerUp);
  canvas.addEventListener('webglcontextlost', onContextLost);
  canvas.addEventListener('webglcontextrestored', onContextRestored);
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onVisibilityChange);
  }
  mediaQuery?.addEventListener?.('change', onReducedMotionChange);

  if (typeof document !== 'undefined' && document.fonts?.ready) {
    void document.fonts.ready.then(() => {
      if (disposed) return;
      texCache.clear();
      if (currentPhone) {
        syncPhoneTextures(currentPhone);
        scheduleRender();
      }
    });
  }

  applyThemeLights();

  return {
    isSupported: () => supported && renderer !== null,
    isSoftwareRenderer: () => isSoftwareGl,
    setPhone: (phone, finishHex) => {
      currentPhone = phone;
      currentFinishHex = finishHex;
      syncPhoneTextures(phone);
      scheduleRender();
    },
    setPreset: (preset, immediate = false) => {
      activePreset = preset;
      userHasDragged = false;
      targetRy = PRESET_ANGLES[activePreset].ry;
      targetRx = PRESET_ANGLES[activePreset].rx;
      if (immediate || reducedMotion) {
        curRy = targetRy;
        curRx = targetRx;
        renderOnce();
      } else {
        scheduleRender();
      }
    },
    setTheme: (isDark) => {
      isDarkTheme = isDark;
      applyThemeLights();
      scheduleRender();
    },
    setPaused: (paused) => {
      isPaused = paused;
      if (!paused) {
        lastTime = 0;
        scheduleRender();
      }
    },
    resize: (width, height) => {
      if (!renderer || disposed) return;
      const vw = Math.max(240, Math.round(width));
      const vh = Math.max(240, Math.round(height));
      if (vw === cachedW && vh === cachedH) return;
      cachedW = vw;
      cachedH = vh;
      renderer.setSize(vw, vh, false);
      camera.aspect = vw / vh;
      const dist = vw < 480 ? 6.2 : 5.35;
      camera.position.set(0, 0.02, dist);
      camera.updateProjectionMatrix();
      scheduleRender();
    },
    dispose: () => {
      disposed = true;
      if (rafId) window.cancelAnimationFrame(rafId);
      if (pacingTimer) window.clearTimeout(pacingTimer);
      canvas.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      canvas.removeEventListener('webglcontextrestored', onContextRestored);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibilityChange);
      }
      mediaQuery?.removeEventListener?.('change', onReducedMotionChange);
      for (const cached of texCache.values()) {
        cached.frontTex.dispose();
        cached.backTex.dispose();
      }
      texCache.clear();
      shadowTex.dispose();
      pmremEnvTex?.dispose();
      Object.values(sharedGeos).forEach((g) => g.dispose());
      sharedMetalTrimMat.dispose();
      phoneSlot.frontMat.dispose();
      phoneSlot.backMat.dispose();
      phoneSlot.frameMat.dispose();
      phoneSlot.shadowMat.dispose();
      renderer?.dispose();
    },
  };
}
