#!/usr/bin/env python3
"""Generate quantized skyline_1e1.json and calibrated 25-stack metadata (data/stacks.json)
for Delight Terrace (Casa Delight Phase 2, Kai Tak Site 1E1, Towers 1 & 2, 5/F-32/F).

Also renders visual calibration overlays (/tmp/stage_a_work/qa_stacks_t1.png & t2)
so every stack's observation points & outward normal can be visually verified against P033/P045.
"""
import json
import math
from pathlib import Path
from PIL import Image, ImageDraw

MASSING_SRC = Path("/tmp/stage_a_work/towers_massing.json")
OUT_SKYLINE = Path("/home/antigravity/labnnine/flat-3d-studio/data/skyline_1e1.json")
OUT_STACKS = Path("/home/antigravity/labnnine/flat-3d-studio/data/stacks.json")
QA_DIR = Path("/tmp/stage_a_work")

P033_IMG = Path("/tmp/brochure_p033.png")
P045_IMG = Path("/tmp/brochure_p045.png")

SCALE_PX_PER_M = 28.04
ANGLE_UNIT_L_DEG = 28.50
T1_ORIGIN_PX = (855.5, 995.5)

CA = math.cos(math.radians(ANGLE_UNIT_L_DEG))
SA = math.sin(math.radians(ANGLE_UNIT_L_DEG))


def p033_to_world(u: float, v: float):
    dx = (u - T1_ORIGIN_PX[0]) / SCALE_PX_PER_M
    dz = (v - T1_ORIGIN_PX[1]) / SCALE_PX_PER_M
    return dx * CA - dz * SA, dx * SA + dz * CA


def world_to_p033(X: float, Z: float):
    u = T1_ORIGIN_PX[0] + (X * CA + Z * SA) * SCALE_PX_PER_M
    v = T1_ORIGIN_PX[1] + (-X * SA + Z * CA) * SCALE_PX_PER_M
    return u, v


def make_p045_transforms(t2_core_xz):
    # t2_core_xz[0] was built from p045 pixel (1075, 595) in extract_towers.py
    x0, z0 = t2_core_xz[0]

    def p045_to_world(u: float, v: float):
        dx = (u - 1075.0) / SCALE_PX_PER_M
        dz = (v - 595.0) / SCALE_PX_PER_M
        return x0 + dx * CA - dz * SA, z0 + dx * SA + dz * CA

    def world_to_p045(X: float, Z: float):
        vx = X - x0
        vz = Z - z0
        dx = vx * CA + vz * SA
        dz = -vx * SA + vz * CA
        return 1075.0 + dx * SCALE_PX_PER_M, 595.0 + dz * SCALE_PX_PER_M

    return p045_to_world, world_to_p045


def point_in_poly(x: float, z: float, poly):
    inside = False
    n = len(poly)
    j = n - 1
    for i in range(n):
        xi, zi = poly[i]
        xj, zj = poly[j]
        if ((zi > z) != (zj > z)) and (x < (xj - xi) * (z - zi) / ((zj - zi) or 1e-12) + xi):
            inside = not inside
        j = i
    return inside


def ray_exit_dist(ox: float, oz: float, nx: float, nz: float, poly, s_min=-0.8, s_max=1.6):
    """Find the outermost intersection s in [s_min, s_max] along (nx, nz) from (ox, oz)."""
    hits = []
    n = len(poly)
    for i in range(n):
        ax, az = poly[i - 1]
        bx, bz = poly[i]
        ex, ez = bx - ax, bz - az
        det = nx * ez - nz * ex
        if abs(det) < 1e-10:
            continue
        rx, rz = ax - ox, az - oz
        s = (rx * ez - rz * ex) / det
        u = (rx * nz - rz * nx) / det
        if s_min <= s <= s_max and -1e-4 <= u <= 1.0 + 1e-4:
            hits.append(s)
    if not hits:
        return None
    return max(hits)


def dist_poly(x: float, z: float, poly):
    best = 1e9
    for i in range(len(poly)):
        ax, az = poly[i - 1]
        bx, bz = poly[i]
        dx, dz = bx - ax, bz - az
        l2 = dx * dx + dz * dz
        t = max(0.0, min(1.0, ((x - ax) * dx + (z - az) * dz) / l2)) if l2 > 0 else 0.0
        best = min(best, math.hypot(x - (ax + t * dx), z - (az + t * dz)))
    return best


def snap_outside_facade(x0: float, z0: float, nx: float, nz: float, poly, clearance=0.22):
    """Find the outer wall exit along (nx, nz) from s=-4.0m..+4.0m and place +clearance outside."""
    step = 0.04
    samples = [round(-4.0 + k * step, 3) for k in range(int(8.0 / step) + 1)]
    inside_flags = [point_in_poly(x0 + s * nx, z0 + s * nz, poly) for s in samples]
    # Find transition where inside becomes sustained outside (>= 0.48m clear ahead = 12 steps)
    best_s = None
    for idx in range(len(samples) - 12):
        if inside_flags[idx] and not any(inside_flags[idx + 1:idx + 13]):
            best_s = samples[idx]
    if best_s is None:
        for idx in range(len(samples) - 4):
            if inside_flags[idx] and not any(inside_flags[idx + 1:idx + 5]):
                best_s = samples[idx]
    if best_s is not None:
        for c in (clearance, clearance + 0.08, clearance + 0.16):
            xp = x0 + (best_s + c) * nx
            zp = z0 + (best_s + c) * nz
            if not point_in_poly(xp, zp, poly) and dist_poly(xp, zp, poly) >= 0.08:
                return [round(xp, 3), round(zp, 3)]
    for s in [0.15 * k for k in range(-20, 25)]:
        xp = x0 + s * nx
        zp = z0 + s * nz
        if not point_in_poly(xp, zp, poly) and 0.08 <= dist_poly(xp, zp, poly) <= 0.48:
            return [round(xp, 3), round(zp, 3)]
    return [round(x0, 3), round(z0, 3)]


def snap_balcony_door(nx: float, nz: float, rail_xz, recess_m=1.45):
    """Anchor living_balcony cleanly ~1.45m recessed behind balcony_rail along -normal."""
    return [round(rail_xz[0] - recess_m * nx, 3), round(rail_xz[1] - recess_m * nz, 3)]


def round_poly(pts, nd=1):
    return [[round(p[0], nd), round(p[1], nd)] for p in pts]


def facing_label(deg):
    d = deg % 360.0
    dirs = [
        (0, "正北 N"), (22.5, "北東北 NNE"), (45, "東北 NE"), (67.5, "東北東 ENE"),
        (90, "正東 E"), (112.5, "東南東 ESE"), (135, "東南 SE"), (157.5, "南東南 SSE"),
        (180, "正南 S"), (202.5, "南西南 SSW"), (225, "西南 SW"), (247.5, "西南西 WSW"),
        (270, "正西 W"), (292.5, "西北西 WNW"), (315, "西北 NW"), (337.5, "北西北 NNW"),
    ]
    best = min(dirs, key=lambda pair: min(abs(d - pair[0]), 360.0 - abs(d - pair[0])))
    return best[1]


# Verified pixel specs on P033 (Tower 1) and P045 (Tower 2).
# Fields: (unit, wing, primaryFacingDeg, bedroomFacingDeg_or_None, layoutType, templateStatus, mirrorX, rail_px, bed1_px, master_px)
T1_SPECS = [
    ("A", "SW翼", 218.04, 308.04, "3BR 一套房", "stage_b_pending", 1, (568, 974), (562, 835), (546, 788)),
    ("B", "SW翼", 308.04, None, "2BR 梗廚", "verified", -1, (762, 756), (854, 782), (916, 748)),
    ("C", "北翼", 246.54, None, "2BR 北翼梗廚", "stage_b_pending", 1, (914, 622), (956, 544), (964, 480)),
    ("D", "北翼", 66.54, None, "2BR 北翼梗廚", "stage_b_pending", -1, (1402, 622), (1362, 560), (1344, 480)),
    ("E", "SE翼", 5.04, None, "2BR 開放式廚房", "stage_b_pending", 1, (1516, 718), (1446, 704), (1388, 678)),
    ("F", "SE翼", 5.04, None, "2BR 開放式廚房", "stage_b_pending", -1, (1704, 804), (1654, 796), (1600, 772)),
    ("G", "SE翼", 5.04, None, "2BR 開放式廚房", "stage_b_pending", 1, (1784, 844), (1842, 876), (1874, 932)),
    ("H", "SE翼", 185.04, None, "2BR 開放式廚房", "stage_b_pending", -1, (1542, 1276), (1614, 1300), (1672, 1332)),
    ("J", "SE翼", 185.04, None, "2BR 開放式廚房", "stage_b_pending", 1, (1460, 1234), (1418, 1188), (1362, 1158)),
    ("K", "SE翼", 185.04, None, "2BR 梗廚", "verified", -1, (1226, 1146), (1182, 1106), (1134, 1084)),
    ("L", "SW翼", 128.04, None, "2BR 梗廚", "verified", 1, (
        855.5 + 1.335 * CA * SCALE_PX_PER_M + 7.20 * SA * SCALE_PX_PER_M,
        995.5 - 1.335 * SA * SCALE_PX_PER_M + 7.20 * CA * SCALE_PX_PER_M,
    ), None, None),
    ("M", "SW翼", 218.04, 128.04, "3BR 一套房", "stage_b_pending", -1, (630, 1170), (722, 1212), (784, 1320)),
]

T2_SPECS = [
    ("A", "NW翼", 5.04, None, "2BR 開放式廚房", "stage_b_pending", -1, (960, 382), (898, 358), (844, 330)),
    ("B", "NW翼", 5.04, None, "2BR 開放式廚房", "stage_b_pending", 1, (1038, 424), (1094, 442), (1158, 488)),
    ("C", "NE翼", 308.04, None, "2BR 梗廚", "verified", -1, (1306, 428), (1266, 502), (1222, 542)),
    ("D", "NE翼", 308.04, None, "3BR 一套房", "stage_b_pending", 1, (1454, 348), (1522, 316), (1608, 270)),
    ("E", "NE翼", 128.04, None, "3BR 一套房", "stage_b_pending", -1, (1686, 690), (1742, 706), (1818, 666)),
    ("F", "NE翼", 128.04, None, "2BR 梗廚", "verified", 1, (1598, 794), (1528, 818), (1446, 842)),
    ("G", "南翼", 66.54, None, "2BR 東翼梗廚", "stage_b_pending", 1, (1404, 956), (1308, 1034), (1302, 1100)),
    ("H", "南翼", 66.54, None, "2BR 東翼梗廚", "stage_b_pending", -1, (1404, 1280), (1308, 1202), (1302, 1138)),
    ("J", "南翼", 156.54, None, "3BR 一套房", "stage_b_pending", 1, (1282, 1554), (1348, 1528), (1448, 1510)),
    ("K", "南翼", 156.54, None, "3BR 一套連儲物室", "stage_b_pending", -1, (1084, 1554), (1018, 1528), (916, 1510)),
    ("L", "南翼", 246.54, None, "3BR 一套房", "stage_b_pending", 1, (944, 996), (982, 1068), (1000, 1188)),
    ("M", "NW翼", 185.04, None, "2BR 開放式廚房", "stage_b_pending", -1, (874, 820), (944, 800), (1004, 764)),
    ("N", "NW翼", 185.04, None, "2BR 開放式廚房", "stage_b_pending", 1, (794, 778), (774, 704), (708, 676)),
]


def main():
    tm = json.loads(MASSING_SRC.read_text(encoding="utf-8"))
    bx = tm["site"]["bearingXDeg"]
    t1_poly = tm["tower1"]["fullXZ"]
    t2_poly = tm["tower2"]["fullXZ"]
    p045_to_world, world_to_p045 = make_p045_transforms(tm["tower2"]["roofCoreXZ"])

    # 1) Write quantized neutral skyline_1e1.json (NO floor23OtherXZ cutout, 0.1m rounding)
    skyline = {
        "schemaVersion": "2.1-neutral",
        "source": tm["source"],
        "site": {
            "latitudeDeg": tm["site"]["latitudeDeg"],
            "longitudeDeg": tm["site"]["longitudeDeg"],
            "timezoneHours": tm["site"]["timezoneHours"],
            "bearingXDeg": bx,
            "bearingZDeg": tm["site"]["bearingZDeg"],
        },
        "elevationsMpd": tm["elevationsMpd"],
        "localYFrom23F": tm["localYFrom23F"],
        "tower1": {
            "centerXZ": [round(tm["tower1"]["centerXZ"][0], 2), round(tm["tower1"]["centerXZ"][1], 2)],
            "fullXZ": round_poly(t1_poly, 1),
            "roofCoreXZ": round_poly(tm["tower1"]["roofCoreXZ"], 1),
        },
        "tower2": {
            "centerXZ": [round(tm["tower2"]["centerXZ"][0], 2), round(tm["tower2"]["centerXZ"][1], 2)],
            "fullXZ": round_poly(t2_poly, 1),
            "roofCoreXZ": round_poly(tm["tower2"]["roofCoreXZ"], 1),
        },
        "podiumXZ": round_poly(tm["podiumXZ"], 1),
        "estatePhase1": [
            {**{k: v for k, v in b.items() if k != "footprintXZ"}, "footprintXZ": round_poly(b["footprintXZ"], 1)}
            for b in tm["estatePhase1"]
        ],
        "surroundings": [
            {**{k: v for k, v in b.items() if k != "footprintXZ"}, "footprintXZ": round_poly(b["footprintXZ"], 1)}
            for b in tm["surroundings"]
        ],
    }
    OUT_SKYLINE.write_text(json.dumps(skyline, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    # 2) Build 25 stacks
    stacks = []
    warns = 0
    for tower_num, specs, poly, px_to_w in [
        (1, T1_SPECS, t1_poly, p033_to_world),
        (2, T2_SPECS, t2_poly, p045_to_world),
    ]:
        for unit, wing, facing_deg, bed_deg_ovr, ltype, status, mirror_x, rail_px, b1_px, m_px in specs:
            phi = math.radians(facing_deg - bx)
            nx, nz = math.cos(phi), math.sin(phi)
            bed_deg = bed_deg_ovr if bed_deg_ovr is not None else facing_deg
            phi_b = math.radians(bed_deg - bx)
            nbx, nbz = math.cos(phi_b), math.sin(phi_b)

            if tower_num == 1 and unit == "L":
                rx, rz = snap_outside_facade(1.335, 7.20, nx, nz, poly, clearance=0.18)
                liv_xz = [1.335, 5.86]
                b1_xz = snap_outside_facade(3.95, 5.98, nbx, nbz, poly, clearance=0.16)
                mb_xz = snap_outside_facade(5.975, 5.22, nbx, nbz, poly, clearance=0.16)
            else:
                rx0, rz0 = px_to_w(*rail_px)
                rx, rz = snap_outside_facade(rx0, rz0, nx, nz, poly, clearance=0.18)
                liv_xz = snap_balcony_door(nx, nz, [rx, rz], recess_m=1.45)
                bx0, bz0 = px_to_w(*b1_px)
                b1_xz = snap_outside_facade(bx0, bz0, nbx, nbz, poly, clearance=0.16)
                mx0, mz0 = px_to_w(*m_px)
                mb_xz = snap_outside_facade(mx0, mz0, nbx, nbz, poly, clearance=0.16)

            for k, pt in [("balcony_rail", [rx, rz]), ("bedroom1", b1_xz), ("master_bed", mb_xz)]:
                ins = point_in_poly(pt[0], pt[1], poly)
                d = dist_poly(pt[0], pt[1], poly)
                if ins or d < 0.05 or d > 0.55:
                    warns += 1
                    print(f"AUDIT WARN T{tower_num}-{unit} {k}: inside={ins}, dist={d:.3f}m, xz={pt}")

            obs = {
                "living_balcony": {"label": "客廳露台門中心", "xz": liv_xz, "recessM": 1.50, "facingBearingDeg": facing_deg},
                "balcony_rail": {"label": "露台外側欄杆／晾衫位", "xz": [rx, rz], "recessM": 0.0, "facingBearingDeg": facing_deg},
                "bedroom1": {"label": "睡房 1 窗中心", "xz": b1_xz, "recessM": 0.0, "facingBearingDeg": bed_deg},
                "master_bed": {"label": "主人房窗中心", "xz": mb_xz, "recessM": 0.0, "facingBearingDeg": bed_deg},
            }
            lbl = f"{facing_label(facing_deg)} {facing_deg:.0f}°"
            if bed_deg_ovr is not None:
                lbl = f"廳{facing_label(facing_deg)} / 房{facing_label(bed_deg)}"

            stacks.append({
                "id": f"T{tower_num}-{unit}",
                "tower": tower_num,
                "unit": unit,
                "wing": wing,
                "facingBearingDeg": facing_deg,
                "facingLabel": lbl,
                "layoutType": ltype,
                "templateId": "t_2br_enclosed",
                "templateStatus": status,
                "mirrorX": mirror_x,
                "obsPoints": obs,
            })

    stacks_payload = {
        "schemaVersion": "1.0",
        "site": "Kai Tak 1E1 (Delight Terrace 樂啟軒 Towers 1 & 2)",
        "floors": list(range(5, 33)),
        "defaultSelection": {"tower": 1, "floor": 18, "unit": "B"},
        "floor5Mpd": 31.8,
        "floorHeightM": 3.15,
        "floor32CeilingM": 3.50,
        "reference23FMpd": 88.5,
        "stacks": stacks,
    }
    OUT_STACKS.write_text(json.dumps(stacks_payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"Wrote {OUT_SKYLINE} ({OUT_SKYLINE.stat().st_size:,} B)")
    print(f"Wrote {OUT_STACKS} ({OUT_STACKS.stat().st_size:,} B, {len(stacks)} stacks, audit_warns={warns})")

    # 3) Visual QA Overlays for T1 & T2
    for tnum, img_path, w_to_px, poly, out_name in [
        (1, P033_IMG, world_to_p033, t1_poly, QA_DIR / "qa_stacks_t1.png"),
        (2, P045_IMG, world_to_p045, t2_poly, QA_DIR / "qa_stacks_t2.png"),
    ]:
        vis = Image.open(img_path).convert("RGB")
        dr = ImageDraw.Draw(vis)
        dr.polygon([w_to_px(x, z) for x, z in poly], outline=(0, 200, 255), width=2)
        cols = {
            "living_balcony": (0, 220, 220),
            "balcony_rail": (20, 210, 60),
            "bedroom1": (255, 190, 0),
            "master_bed": (235, 40, 180),
        }
        for st in [s for s in stacks if s["tower"] == tnum]:
            phi = math.radians(st["facingBearingDeg"] - bx)
            nx, nz = math.cos(phi), math.sin(phi)
            rx, rz = st["obsPoints"]["balcony_rail"]["xz"]
            pu, pv = w_to_px(rx, rz)
            ax, az = w_to_px(rx + 2.4 * nx, rz + 2.4 * nz)
            dr.line([(pu, pv), (ax, az)], fill=(255, 40, 40), width=4)
            dr.text((ax - 12, az - 10), f"{st['id']}{'✓' if st['templateStatus']=='verified' else ''}", fill=(200, 0, 0))
            for k, col in cols.items():
                px_u, px_v = w_to_px(*st["obsPoints"][k]["xz"])
                r = 6
                dr.ellipse((px_u - r, px_v - r, px_u + r, px_v + r), fill=col, outline=(0, 0, 0))
        vis.save(out_name)
        print(f"Saved {out_name}")


if __name__ == "__main__":
    main()
