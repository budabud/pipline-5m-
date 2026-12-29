# Mustang Jewelry Set — Part List

**Character:** Mustang  
**Colorway:** Rose Gold + Pink Sapphire  
**Pipeline:** BC Build Pipeline  
**Diamond library ref:** `01_diamond_library/pave_pink_sapphire_512.dds`  
**Export format:** OBJ + MTL (triangulated, with normals and UVs)  
**Orientation:** front is −Y, down is −Z

---

## Parts

### 1. Necklace — `necklace.obj`

| Detail | Value |
|---|---|
| Style | Heavy oval-link chain with a five-stone pendant |
| Chain radius | 230 mm (≈ 18 in) |
| Link count | 60 interlocking links, each turned 90° to the next |
| Pendant | 5 round pink sapphires in gold cups, hung from the front link by a bail |
| Metal mat | `rg_gold` (Rose Gold: Kd 0.796 0.498 0.388) |
| Stone mat | `pink_saph` (Pink Sapphire: Kd 0.918 0.412 0.631) |
| **Tri count** | **15 430** |
| Verts | 7 735 |

---

### 2. Bracelet Stack — `bracelet_stack.obj`

Three bracelets stacked on the same wrist plane.

| Sub-piece | Style |
|---|---|
| A – Pavé band | Flat-faced band with 36 sapphires facing outwards |
| B – Tennis bracelet | 30 oval sapphires, four prongs each, on a wire base |
| C – Bangle | Solid rounded ring |

| Detail | Value |
|---|---|
| **Tri count** | **14 172** |
| Verts | 7 458 |

---

### 3. Earrings — `earrings.obj`

Drop studs (pair, exported as single mesh).

| Detail | Value |
|---|---|
| Style | Post stud + pavé dome + hanging teardrop |
| Stud dome | Domed stud r=7 mm with 6 sapphires around 1 centre sapphire |
| Drop | Faceted teardrop sapphire in a gold cap, hung from the stud by a free ring |
| **Tri count** | **4 404** |
| Verts | 2 246 |

---

### 4. Ring — `ring.obj`

| Detail | Value |
|---|---|
| Style | Channel band, pavé along the outside, box-set oval centre |
| Shank | 16.5 mm hole (US size 6), 20.8 mm outside, 3.5 mm wide |
| Pavé row | 32 sapphires, all the way round the band |
| Centre stone | Oval pink sapphire in box setting |
| **Tri count** | **5 374** |
| Verts | 2 763 |

---

## Summary

| File | Tris | Verts |
|---|---|---|
| necklace.obj | 15 430 | 7 735 |
| bracelet_stack.obj | 14 172 | 7 458 |
| earrings.obj | 4 404 | 2 246 |
| ring.obj | 5 374 | 2 763 |
| **Total** | **39 380** | **20 202** |

---

## In the game

`mustang_set/fivem/mustang_jewelry` is a finished FiveM resource: optimized, with detail levels and packed textures.
Copy it into the server's resources folder and add `ensure mustang_jewelry`. The command `/mustang_jewelry` shows each
model in front of you. `REPORT.md` in that folder lists the triangles per level.

---

## Materials

```
rg_gold    — Kd 0.796 0.498 0.388, Ks near-white, Ns 250, Ni 1.45
pink_saph  — Kd 0.918 0.412 0.631, Ks near-white, Ns 500, Ni 1.77
```

The materials use plain colours. The diamond library texture above is not in this repository.

---

## Build Notes

- No floating geometry: every stone is held by its own metal setting.
- Hanging links interlock with a gap of about 0.1 mm and do not cut into each other.
- Bracelet stack z-offset: A at +20 mm, B at 0, C at −20 mm.
- Earring pair exported as one mesh; split at x=0 for individual placement.
- Rebuild everything, game files included: `python3 scripts/build_all.py`
