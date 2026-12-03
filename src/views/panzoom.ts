/**
 * Pan and zoom an <svg> by changing its viewBox.
 * Mouse: wheel zooms, dragging empty space pans.
 * Touch: one finger on empty space pans, two fingers pinch-zoom and pan anywhere.
 */

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PanZoomOptions {
  /** Whether a single pointer pressed here may start panning (false: something else handles it). */
  canStartPan(e: PointerEvent): boolean;
  /** Called when a second finger lands, so a drag in progress can be cancelled. */
  onPinchStart?(): void;
  /**
   * A press and release without moving. Use this, not 'click': while panning the svg
   * captures the pointer, so 'click' would only ever see the svg itself.
   */
  onTap?(target: Element, e: PointerEvent): void;
  /** Smallest and largest visible width, in world units. */
  minWidth: number;
  maxWidth: number;
}

export class PanZoom {
  private vb: Rect;
  private readonly pointers = new Map<number, { x: number; y: number }>();
  private mode: 'none' | 'pan' | 'pinch' = 'none';
  private pinchDist = 0;
  private pinchMid = { x: 0, y: 0 };
  private tap: { id: number; x: number; y: number; target: Element } | null = null;
  private anim = 0;

  constructor(
    private readonly svg: SVGSVGElement,
    initial: Rect,
    private readonly opts: PanZoomOptions,
  ) {
    this.vb = { ...initial };
    this.apply();
    svg.addEventListener('pointerdown', this.onDown);
    svg.addEventListener('pointermove', this.onMove);
    svg.addEventListener('pointerup', this.onUp);
    svg.addEventListener('pointercancel', this.onUp);
    svg.addEventListener('wheel', this.onWheel, { passive: false });
  }

  get viewBox(): Readonly<Rect> {
    return this.vb;
  }

  isGesturing(): boolean {
    return this.mode !== 'none';
  }

  /** Show the given world rectangle (plus a margin), letterboxed by the svg's aspect ratio. */
  fit(r: Rect, margin = 0.04): void {
    const mx = r.w * margin;
    const my = r.h * margin;
    this.vb = { x: r.x - mx, y: r.y - my, w: r.w + 2 * mx, h: r.h + 2 * my };
    this.apply();
  }

  /** Convert client (screen) coordinates to world coordinates. */
  toWorld(clientX: number, clientY: number): { x: number; y: number } {
    const ctm = this.svg.getScreenCTM();
    if (!ctm) return { x: 0, y: 0 };
    const p = new DOMPoint(clientX, clientY).matrixTransform(ctm.inverse());
    return { x: p.x, y: p.y };
  }

  zoomBy(factor: number, clientX?: number, clientY?: number): void {
    const rect = this.svg.getBoundingClientRect();
    const cx = clientX ?? rect.left + rect.width / 2;
    const cy = clientY ?? rect.top + rect.height / 2;
    const p = this.toWorld(cx, cy);
    const w = clamp(this.vb.w / factor, this.opts.minWidth, this.opts.maxWidth);
    const k = this.vb.w / w;
    const h = this.vb.h / k;
    this.vb = { x: p.x - (p.x - this.vb.x) / k, y: p.y - (p.y - this.vb.y) / k, w, h };
    this.apply();
  }

  private panByClient(dx: number, dy: number): void {
    const ctm = this.svg.getScreenCTM();
    if (!ctm || ctm.a === 0) return;
    this.vb = { ...this.vb, x: this.vb.x - dx / ctm.a, y: this.vb.y - dy / ctm.d };
    this.apply();
  }

  private apply(): void {
    const { x, y, w, h } = this.vb;
    this.svg.setAttribute('viewBox', `${x} ${y} ${w} ${h}`);
  }

  /** Smoothly move the view so a world point is in the centre. */
  centerOn(x: number, y: number, ms = 350): void {
    cancelAnimationFrame(this.anim);
    const from = { ...this.vb };
    const to = { ...this.vb, x: x - this.vb.w / 2, y: y - this.vb.h / 2 };
    const start = performance.now();
    const step = (now: number): void => {
      const t = Math.min(1, (now - start) / ms);
      const k = 1 - (1 - t) ** 3;
      this.vb = { ...this.vb, x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k };
      this.apply();
      if (t < 1) this.anim = requestAnimationFrame(step);
    };
    this.anim = requestAnimationFrame(step);
  }

  private readonly onDown = (e: PointerEvent): void => {
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    this.tap = this.pointers.size === 1 ? { id: e.pointerId, x: e.clientX, y: e.clientY, target: e.target as Element } : null;
    if (this.pointers.size === 1) cancelAnimationFrame(this.anim);
    if (this.pointers.size === 1) {
      if (e.button === 0 && this.opts.canStartPan(e)) {
        this.mode = 'pan';
        this.svg.setPointerCapture(e.pointerId);
      }
    } else if (this.pointers.size === 2) {
      this.opts.onPinchStart?.();
      this.mode = 'pinch';
      for (const id of this.pointers.keys()) {
        if (this.svg.hasPointerCapture(id) === false) {
          try {
            this.svg.setPointerCapture(id);
          } catch {
            // Pointer may already be gone.
          }
        }
      }
      this.startPinch();
    }
  };

  private readonly onMove = (e: PointerEvent): void => {
    const prev = this.pointers.get(e.pointerId);
    if (!prev) return;
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.tap && Math.hypot(e.clientX - this.tap.x, e.clientY - this.tap.y) > 6) this.tap = null;
    if (this.mode === 'pan' && this.pointers.size === 1) {
      this.panByClient(e.clientX - prev.x, e.clientY - prev.y);
    } else if (this.mode === 'pinch' && this.pointers.size >= 2) {
      const [a, b] = [...this.pointers.values()];
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      this.panByClient(mid.x - this.pinchMid.x, mid.y - this.pinchMid.y);
      if (this.pinchDist > 0) this.zoomBy(dist / this.pinchDist, mid.x, mid.y);
      this.pinchMid = mid;
      this.pinchDist = dist;
    }
  };

  private readonly onUp = (e: PointerEvent): void => {
    this.pointers.delete(e.pointerId);
    const tap = this.tap;
    this.tap = null;
    if (e.type === 'pointerup' && tap && tap.id === e.pointerId && this.pointers.size === 0) this.opts.onTap?.(tap.target, e);
    if (this.mode === 'pinch') {
      // One finger left: keep panning with it.
      this.mode = this.pointers.size === 1 ? 'pan' : this.pointers.size >= 2 ? 'pinch' : 'none';
      if (this.mode === 'pinch') this.startPinch();
    } else if (this.pointers.size === 0) {
      this.mode = 'none';
    }
  };

  private startPinch(): void {
    const [a, b] = [...this.pointers.values()];
    this.pinchMid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    this.pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
  }

  private readonly onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    // Trackpad pinch arrives as ctrl+wheel with small deltas.
    const scale = e.ctrlKey ? 0.01 : 0.0015;
    this.zoomBy(Math.exp(-e.deltaY * scale), e.clientX, e.clientY);
  };
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}
