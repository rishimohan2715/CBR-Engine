"use client";

import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";
import { createEditorGL, type EditorGL, type RenderFrame } from "@/lib/webgl";
import { buildCurveLut, isIdentityCurve } from "@/lib/curve";
import { buildGradientLut, getGradientPreset } from "@/lib/gradients";
import {
  DEFAULT_CROP,
  DEFAULT_DEVELOP_SETTINGS,
  DEFAULT_EFFECTS,
} from "@/lib/defaults";
import type {
  CropState,
  CurvePoint,
  DevelopSettings,
  EffectSettings,
  GradientMapState,
  ImagePreview,
} from "@/lib/types";

export interface EditorCanvasHandle {
  /** Imperative render call — bypasses React state for smooth drag performance. */
  render(settings: DevelopSettings): void;
  /** Export the current rendered frame as a blob in the specified format. */
  capture(type?: string, quality?: number, scale?: number): Promise<Blob>;
}

interface EditorCanvasProps {
  preview: ImagePreview;
  settings: DevelopSettings;
  curvePoints: CurvePoint[];
  crop: CropState;
  /** Optional creative lab effects (baked into the preview/PNG, not the XMP). */
  effects?: EffectSettings;
  /** Optional gradient-map effect (baked into the preview/PNG, not the XMP). */
  gradient?: GradientMapState;
  /** When true, disable the press-and-hold "show original" gesture (crop mode). */
  disableBeforeGesture?: boolean;
  /**
   * When true (default), the preview is capped to fit within the viewport
   * (aspect-preserving) so it never forces page scroll or gets cropped. Crop
   * mode passes false so the canvas fills its wrapper exactly, matching
   * CropOverlay's `absolute inset-0` assumption.
   */
  boundHeight?: boolean;
}

const ZOOM_MIN = 1;
const ZOOM_MAX = 8;
const ZOOM_STEP = 0.5;

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

/**
 * Live WebGL2 develop-preview canvas. The image texture is uploaded once; all
 * settings/curve/crop/effect changes only update uniforms (+ tiny LUTs) and
 * redraw. Press-and-hold to peek the original. Toggle the zoom tool for native
 * pan and zoom on the canvas itself.
 */
const EditorCanvas = forwardRef<EditorCanvasHandle, EditorCanvasProps>(
  function EditorCanvas(
    {
      preview,
      settings,
      curvePoints,
      crop,
      effects = DEFAULT_EFFECTS,
      gradient,
      disableBeforeGesture,
      boundHeight = true,
    },
    ref
  ) {
    const wrapperRef = useRef<HTMLDivElement>(null);
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const glRef = useRef<EditorGL | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [peeking, setPeeking] = useState(false);
    
    // Zoom & Pan state
    const [zoomMode, setZoomMode] = useState(false);
    const [zoom, setZoom] = useState(1);
    const [pan, setPan] = useState({ x: 0, y: 0 });
    
    // Refs for native events and dragging
    const zoomModeRef = useRef(zoomMode);
    zoomModeRef.current = zoomMode;
    const zoomRef = useRef(zoom);
    zoomRef.current = zoom;
    const isPanning = useRef(false);
    const lastPanPos = useRef({ x: 0, y: 0 });

    const curveLut = useMemo(
      () => (isIdentityCurve(curvePoints) ? undefined : buildCurveLut(curvePoints)),
      [curvePoints]
    );

    const gradientLut = useMemo(() => {
      if (!gradient || gradient.preset === "none" || gradient.opacity <= 0) return undefined;
      if (gradient.preset === "custom") {
        if (gradient.customStops.length < 2) return undefined;
        return buildGradientLut({ id: "custom", label: "Custom", stops: gradient.customStops });
      }
      const preset = getGradientPreset(gradient.preset);
      return preset ? buildGradientLut(preset) : undefined;
    }, [gradient]);

    const gradientFrame = useMemo(
      () => ({
        gradientLut,
        gradientMix: gradient ? gradient.opacity / 100 : 0,
        gradientPreserveLuma: gradient?.preserveLuma ?? false,
      }),
      [gradientLut, gradient]
    );

    const frameRef = useRef<RenderFrame>({
      settings,
      curveLut,
      crop,
      effects,
      ...gradientFrame,
    });
    frameRef.current = { settings, curveLut, crop, effects, ...gradientFrame };

    const renderBefore = useCallback(() => {
      glRef.current?.render({
        settings: DEFAULT_DEVELOP_SETTINGS,
        curveLut: undefined,
        crop: DEFAULT_CROP,
        effects: DEFAULT_EFFECTS,
        gradientMix: 0,
      });
    }, []);

    const renderCurrent = useCallback(() => {
      glRef.current?.render(frameRef.current);
    }, []);

    useImperativeHandle(ref, () => ({
      render(next: DevelopSettings) {
        glRef.current?.render({ ...frameRef.current, settings: next });
      },
      async capture(type = "image/png", quality?: number, scale = 1.0) {
        const gl = glRef.current;
        if (!gl) throw new Error("Editor not ready.");
        
        const canvas = canvasRef.current;
        if (!canvas) throw new Error("Canvas not ready.");
        
        const origW = canvas.width;
        const origH = canvas.height;
        
        if (scale !== 1.0) {
          canvas.width = Math.round(origW * scale);
          canvas.height = Math.round(origH * scale);
        }
        
        gl.render(frameRef.current); 
        const blob = await gl.capture(type, quality);
        
        if (scale !== 1.0) {
          canvas.width = origW;
          canvas.height = origH;
          gl.render(frameRef.current);
        }
        
        return blob;
      },
    }));

    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      try {
        const gl = createEditorGL(canvas);
        glRef.current = gl;
        gl.loadTexture(preview.bitmap);
        gl.render(frameRef.current);
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to initialize WebGL.");
      }
      return () => {
        glRef.current?.dispose();
        glRef.current = null;
      };
    }, [preview]);

    useEffect(() => {
      if (peeking) return;
      glRef.current?.render({ settings, curveLut, crop, effects, ...gradientFrame });
    }, [settings, curveLut, crop, effects, gradientFrame, peeking]);

    // Native scroll-to-zoom listener
    useEffect(() => {
      const wrapper = wrapperRef.current;
      if (!wrapper) return;
      const onWheel = (e: WheelEvent) => {
        if (!zoomModeRef.current) return;
        e.preventDefault();
        const dir = e.deltaY < 0 ? 1 : -1;
        setZoom((z) => clamp(Math.round((z + dir * ZOOM_STEP) * 2) / 2, ZOOM_MIN, ZOOM_MAX));
        // Reset pan if zooming all the way out
        if (zoomRef.current <= ZOOM_MIN && dir < 0) {
          setPan({ x: 0, y: 0 });
        }
      };
      wrapper.addEventListener("wheel", onWheel, { passive: false });
      return () => wrapper.removeEventListener("wheel", onWheel);
    }, []);

    const handlePointerDown = useCallback(
      (e: React.PointerEvent<HTMLDivElement>) => {
        if (disableBeforeGesture) return;
        if (zoomMode) {
          if (zoom === 1) {
            setZoom(3); // Quick zoom in
          } else {
            // Start panning
            isPanning.current = true;
            lastPanPos.current = { x: e.clientX, y: e.clientY };
            if (wrapperRef.current) wrapperRef.current.setPointerCapture(e.pointerId);
          }
        } else {
          setPeeking(true);
          renderBefore();
        }
      },
      [disableBeforeGesture, zoomMode, zoom, renderBefore]
    );

    const handlePointerMove = useCallback(
      (e: React.PointerEvent<HTMLDivElement>) => {
        if (!isPanning.current) return;
        const dx = e.clientX - lastPanPos.current.x;
        const dy = e.clientY - lastPanPos.current.y;
        lastPanPos.current = { x: e.clientX, y: e.clientY };
        setPan((p) => ({ x: p.x + dx, y: p.y + dy }));
      },
      []
    );

    const handlePointerUp = useCallback(
      (e: React.PointerEvent<HTMLDivElement>) => {
        if (isPanning.current) {
          isPanning.current = false;
          if (wrapperRef.current) wrapperRef.current.releasePointerCapture(e.pointerId);
        }
        if (peeking) {
          setPeeking(false);
          renderCurrent();
        }
      },
      [peeking, renderCurrent]
    );

    // Toggle zoom tool and reset pan/zoom
    const toggleZoomMode = useCallback(() => {
      setZoomMode((v) => {
        if (v) {
          setZoom(1);
          setPan({ x: 0, y: 0 });
        }
        return !v;
      });
    }, []);

    if (error) {
      return (
        <div className="flex aspect-video items-center justify-center rounded-lg bg-black/40 p-4 text-center text-xs text-red-400">
          {error}
        </div>
      );
    }

    // Use object-fit and contain to avoid 4:3 squishing
    const canvasStyle: React.CSSProperties = boundHeight
      ? { 
          maxWidth: "100%", 
          maxHeight: "85vh", 
          width: "auto", 
          height: "auto",
          objectFit: "contain",
          transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
          transition: isPanning.current ? "none" : "transform 0.2s cubic-bezier(0.2, 0, 0, 1)"
        }
      : { 
          width: "100%", 
          height: "auto",
          objectFit: "contain",
        };

    const cursorClass = zoomMode 
      ? (zoom === 1 ? "cursor-zoom-in" : (isPanning.current ? "cursor-grabbing" : "cursor-grab"))
      : "";

    return (
      <div
        ref={wrapperRef}
        className={[
          "relative rounded-lg overflow-hidden flex justify-center items-center",
        ].join(" ")}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onPointerLeave={handlePointerUp}
      >
        <canvas
          ref={canvasRef}
          className={["block touch-none select-none", cursorClass].join(" ")}
          style={canvasStyle}
        />

        {peeking && (
          <span className="pointer-events-none absolute left-2 top-2 rounded-md bg-black/70 px-2 py-0.5 text-[11px] font-medium text-white z-10">
            Before
          </span>
        )}

        {!disableBeforeGesture && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation(); // prevent zooming if clicking the button
              toggleZoomMode();
            }}
            title="Zoom Tool — Click to zoom, drag to pan"
            className={[
              "absolute bottom-2 right-2 flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold backdrop-blur transition z-10",
              zoomMode
                ? "bg-neon text-black"
                : "bg-black/70 text-gray-200 hover:bg-black/90",
            ].join(" ")}
          >
            🔍 Zoom{zoomMode && zoom > 1 ? ` ${zoom.toFixed(1)}×` : ""}
          </button>
        )}
      </div>
    );
  }
);

export default EditorCanvas;
