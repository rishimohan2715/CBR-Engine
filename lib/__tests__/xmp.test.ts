import { describe, expect, it } from "vitest";
import { buildXmp } from "../xmp";
import {
  DEFAULT_CROP,
  DEFAULT_CURVE_POINTS,
  DEFAULT_DEVELOP_SETTINGS,
} from "../defaults";

describe("buildXmp — curve/crop/grade emission", () => {
  it("emits tone curve, crop, and averaged per-region grade tags when set", () => {
    const xml = buildXmp(
      "Test",
      {
        ...DEFAULT_DEVELOP_SETTINGS,
        // Per-region blending 60/30/30 -> average 40; balance 30/0/0 -> average 10.
        shadowBlending: 60,
        midtoneBlending: 30,
        highlightBlending: 30,
        shadowBalance: 30,
        midtoneBalance: 0,
        highlightBalance: 0,
      },
      {
        curvePoints: [
          { x: 0, y: 10 },
          { x: 128, y: 100 },
          { x: 255, y: 250 },
        ],
        crop: { x: 0.1, y: 0.05, w: 0.5, h: 0.888888, angle: 3.5 },
      }
    );
    for (const needle of [
      'crs:ColorGradeBlending="40"',
      'crs:SplitToningBalance="10"',
      'crs:ToneCurveName2012="Custom"',
      "<crs:ToneCurvePV2012>",
      "<rdf:li>128, 100</rdf:li>",
      'crs:HasCrop="True"',
      'crs:CropTop="0.050000"',
      'crs:CropLeft="0.100000"',
      'crs:CropBottom="0.938888"',
      'crs:CropRight="0.600000"',
      'crs:CropAngle="3.5000"',
    ]) {
      expect(xml).toContain(needle);
    }
  });

  it("omits curve and crop blocks when neutral", () => {
    const xml = buildXmp("Test", DEFAULT_DEVELOP_SETTINGS, {
      curvePoints: DEFAULT_CURVE_POINTS,
      crop: DEFAULT_CROP,
    });
    expect(xml).not.toContain("ToneCurvePV2012");
    expect(xml).not.toContain("HasCrop");
    expect(xml).toContain('crs:ToneCurveName2012="Linear"');
  });

  it("still emits the core develop attributes", () => {
    const xml = buildXmp("Test", DEFAULT_DEVELOP_SETTINGS);
    expect(xml).toContain('crs:Temperature="6500"');
    expect(xml).toContain('crs:Exposure2012="0.00"');
    expect(xml).toContain("<x:xmpmeta");
    expect(xml).toContain("camera-raw-settings");
  });
});
