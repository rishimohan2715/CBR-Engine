/**
 * Layer E — Deterministic XML Preset Interpolation.
 *
 * Renders a verified DevelopSettings record into a valid Adobe Camera Raw (crs)
 * develop preset. The output opens as a preset in Lightroom Classic's Presets
 * panel and applies cleanly in Camera Raw. Pure string work — isomorphic.
 */

import type { CropState, CurvePoint, DevelopSettings, PresetResponse } from "./types";
import { isIdentityCurve, normalizePoints } from "./curve";

/** Escape a string for safe inclusion inside XML text/attribute content. */
function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/** Camera Raw stores Exposure2012 as a signed 2-decimal float string. */
function fmtExposure(ev: number): string {
  const fixed = ev.toFixed(2);
  // Camera Raw is happy with an explicit leading '+' on positive values.
  return ev > 0 ? `+${fixed}` : fixed;
}

/** Generate an uppercase, hyphen-free UUID for the preset identity. */
function presetUuid(): string {
  const uuid =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Date.now().toString(16)}-${Math.random().toString(16).slice(2)}`;
  return uuid.replace(/-/g, "").toUpperCase();
}

export interface XmpOptions {
  /** Preset group shown in Lightroom's panel. */
  group?: string;
  /** Camera Raw process version. 11.0 = current (Exposure2012 family). */
  processVersion?: string;
  /** crs schema version stamp. */
  crsVersion?: string;
  /** Tone-curve control points; identity curves are omitted from the XMP. */
  curvePoints?: CurvePoint[];
  /** Crop window + straighten angle; full-frame no-angle crops are omitted. */
  crop?: CropState;
}

/**
 * Our per-region Blending/Balance model has no exact Camera Raw equivalent
 * (Lightroom stores a single shared Blending + Balance). We collapse the three
 * regions into those single values so the exported preset stays valid and
 * roughly representative: Blending = average mask width, Balance = average
 * center shift. The per-region wheel hues/sats/lums themselves still export 1:1.
 */
function gradeBlending(s: DevelopSettings): number {
  return Math.round((s.shadowBlending + s.midtoneBlending + s.highlightBlending) / 3);
}
function gradeBalance(s: DevelopSettings): number {
  return Math.round((s.shadowBalance + s.midtoneBalance + s.highlightBalance) / 3);
}

/**
 * crs HSL mixer attributes. Our hsl*{Hue,Sat,Lum} fields share Lightroom's
 * -100..100 range and 8-band split (Red/Orange/Yellow/Green/Aqua/Blue/Purple/
 * Magenta), so they map 1:1 to crs:{Hue,Saturation,Luminance}Adjustment* and the
 * downloaded preset matches the live preview.
 */
function hslAttributes(s: DevelopSettings): string {
  const bands = [
    "Red",
    "Orange",
    "Yellow",
    "Green",
    "Aqua",
    "Blue",
    "Purple",
    "Magenta",
  ] as const;
  return bands
    .map((band) => {
      const hue = s[`hsl${band}Hue` as keyof DevelopSettings];
      const sat = s[`hsl${band}Sat` as keyof DevelopSettings];
      const lum = s[`hsl${band}Lum` as keyof DevelopSettings];
      return (
        `\n    crs:HueAdjustment${band}="${hue}"` +
        `\n    crs:SaturationAdjustment${band}="${sat}"` +
        `\n    crs:LuminanceAdjustment${band}="${lum}"`
      );
    })
    .join("");
}

/** True when the crop is the untouched full frame with no rotation. */
function isFullFrame(crop: CropState): boolean {
  return (
    Math.abs(crop.x) < 1e-4 &&
    Math.abs(crop.y) < 1e-4 &&
    Math.abs(crop.w - 1) < 1e-4 &&
    Math.abs(crop.h - 1) < 1e-4 &&
    Math.abs(crop.angle) < 1e-4 &&
    (crop.rotation ?? 0) === 0
  );
}

/** crs crop attributes (normalized edges, Lightroom convention). */
function cropAttributes(crop: CropState | undefined): string {
  if (!crop) return "";
  const cropBlock = isFullFrame(crop) ? "" : `
    crs:HasCrop="True"
    crs:CropTop="${crop.y.toFixed(6)}"
    crs:CropLeft="${crop.x.toFixed(6)}"
    crs:CropBottom="${(crop.y + crop.h).toFixed(6)}"
    crs:CropRight="${(crop.x + crop.w).toFixed(6)}"
    crs:CropAngle="${(crop.angle + (crop.rotation ?? 0)).toFixed(4)}"
    crs:CropConstrainToWarp="0"`;
  const vertical = crop.perspectiveVertical ?? 0;
  const horizontal = crop.perspectiveHorizontal ?? 0;
  const aspect = crop.perspectiveAspect ?? 0;
  const scale = crop.perspectiveScale ?? 100;
  const offsetX = crop.perspectiveX ?? 0;
  const offsetY = crop.perspectiveY ?? 0;
  const perspectiveBlock =
    vertical === 0 && horizontal === 0 && aspect === 0 && scale === 100 && offsetX === 0 && offsetY === 0
      ? ""
      : `
    crs:PerspectiveVertical="${vertical.toFixed(2)}"
    crs:PerspectiveHorizontal="${horizontal.toFixed(2)}"
    crs:PerspectiveAspect="${aspect.toFixed(2)}"
    crs:PerspectiveScale="${scale.toFixed(2)}"
    crs:PerspectiveX="${offsetX.toFixed(2)}"
    crs:PerspectiveY="${offsetY.toFixed(2)}"`;
  return cropBlock + perspectiveBlock;
}

/** ToneCurvePV2012 rdf:Seq (applied to the composite; identity omitted). */
function toneCurveElement(points: CurvePoint[] | undefined): string {
  if (!points || isIdentityCurve(points)) return "";
  const items = normalizePoints(points)
    .map((p) => `     <rdf:li>${Math.round(p.x)}, ${Math.round(p.y)}</rdf:li>`)
    .join("\n");
  return `
   <crs:ToneCurvePV2012>
    <rdf:Seq>
${items}
    </rdf:Seq>
   </crs:ToneCurvePV2012>`;
}

/**
 * Interpolate develop settings into the crs preset template. Every numeric
 * field is stamped as an explicit attribute so the preset is fully specified
 * and deterministic.
 */
export function buildXmp(
  presetName: string,
  settings: DevelopSettings,
  options: XmpOptions = {}
): string {
  const {
    group = "AI Presets",
    processVersion = "11.0",
    crsVersion = "15.4",
    curvePoints,
    crop,
  } = options;

  const name = escapeXml(presetName);
  const groupName = escapeXml(group);
  const uuid = presetUuid();
  const hasCurve = curvePoints !== undefined && !isIdentityCurve(curvePoints);

  return `<x:xmpmeta xmlns:x="adobe:ns:meta/" x:xmptk="Adobe XMP Core 5.6-c145">
 <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
  <rdf:Description rdf:about=""
    xmlns:crs="http://ns.adobe.com/camera-raw-settings/1.0/"
    crs:PresetType="Normal"
    crs:Cluster=""
    crs:UUID="${uuid}"
    crs:SupportsAmount="false"
    crs:SupportsColor="true"
    crs:SupportsMonochrome="true"
    crs:SupportsHighDynamicRange="true"
    crs:SupportsNormalDynamicRange="true"
    crs:SupportsSceneReferred="true"
    crs:SupportsOutputReferred="true"
    crs:CameraModelRestriction=""
    crs:Copyright=""
    crs:ContactInfo=""
    crs:Version="${crsVersion}"
    crs:ProcessVersion="${processVersion}"
    crs:WhiteBalance="Custom"
    crs:Temperature="${settings.temperature}"
    crs:Tint="${settings.tint}"
    crs:Exposure2012="${fmtExposure(settings.exposure)}"
    crs:Contrast2012="${settings.contrast}"
    crs:Highlights2012="${settings.highlights}"
    crs:Shadows2012="${settings.shadows}"
    crs:Whites2012="${settings.whites}"
    crs:Blacks2012="${settings.blacks}"
    crs:Saturation="${settings.saturation}"
    crs:Vibrance="${settings.vibrance}"
    crs:Texture="${settings.texture}"
    crs:Clarity2012="${settings.clarity}"
    crs:Dehaze="${settings.dehaze}"
    crs:PostCropVignetteAmount="${settings.vignetteAmount}"
    crs:Sharpness="${settings.sharpness}"
    crs:LuminanceSmoothing="${settings.luminanceNR}"
    crs:ColorNoiseReduction="${settings.colorNR}"
    crs:GrainAmount="${settings.grainAmount}"
    crs:GrainSize="${settings.grainSize}"
    crs:GrainFrequency="${settings.grainRoughness}"
    crs:SplitToningShadowHue="${settings.shadowHue}"
    crs:SplitToningShadowSaturation="${settings.shadowSat}"
    crs:SplitToningHighlightHue="${settings.highlightHue}"
    crs:SplitToningHighlightSaturation="${settings.highlightSat}"
    crs:SplitToningBalance="${gradeBalance(settings)}"
    crs:ColorGradeMidtoneHue="${settings.midtoneHue}"
    crs:ColorGradeMidtoneSat="${settings.midtoneSat}"
    crs:ColorGradeMidtoneLum="${settings.midtoneLum}"
    crs:ColorGradeShadowLum="${settings.shadowLum}"
    crs:ColorGradeHighlightLum="${settings.highlightLum}"
    crs:ColorGradeGlobalHue="${settings.globalHue}"
    crs:ColorGradeGlobalSat="${settings.globalSat}"
    crs:ColorGradeGlobalLum="${settings.globalLum}"
    crs:ColorGradeBlending="${gradeBlending(settings)}"${hslAttributes(settings)}
    crs:ParametricShadows="0"
    crs:ParametricDarks="0"
    crs:ParametricLights="0"
    crs:ParametricHighlights="0"
    crs:ParametricShadowSplit="25"
    crs:ParametricMidtoneSplit="50"
    crs:ParametricHighlightSplit="75"
    crs:ToneCurveName2012="${hasCurve ? "Custom" : "Linear"}"${cropAttributes(crop)}
    crs:HasSettings="True">${toneCurveElement(curvePoints)}
   <crs:Name>
    <rdf:Alt>
     <rdf:li xml:lang="x-default">${name}</rdf:li>
    </rdf:Alt>
   </crs:Name>
   <crs:ShortName>
    <rdf:Alt>
     <rdf:li xml:lang="x-default"></rdf:li>
    </rdf:Alt>
   </crs:ShortName>
   <crs:SortName>
    <rdf:Alt>
     <rdf:li xml:lang="x-default"></rdf:li>
    </rdf:Alt>
   </crs:SortName>
   <crs:Group>
    <rdf:Alt>
     <rdf:li xml:lang="x-default">${groupName}</rdf:li>
    </rdf:Alt>
   </crs:Group>
   <crs:Description>
    <rdf:Alt>
     <rdf:li xml:lang="x-default"></rdf:li>
    </rdf:Alt>
   </crs:Description>
  </rdf:Description>
 </rdf:RDF>
</x:xmpmeta>
<?xpacket end="w"?>`;
}

/** Convenience: build the XMP straight from a full PresetResponse. */
export function buildXmpFromResponse(
  response: PresetResponse,
  options?: XmpOptions
): string {
  return buildXmp(response.presetName, response.settings, options);
}

/** Turn an arbitrary preset name into a safe `.xmp` file name. */
export function toXmpFileName(presetName: string): string {
  const base = presetName
    .trim()
    .replace(/[^a-z0-9-_ ]/gi, "")
    .replace(/\s+/g, "_")
    .slice(0, 60);
  return `${base || "ai_preset"}.xmp`;
}
