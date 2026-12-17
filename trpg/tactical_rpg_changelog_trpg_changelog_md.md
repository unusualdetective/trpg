# Tactical RPG — Changelog

## Latest Updates

### Gameplay, Classes & Combat
- **Gaucho — Steadfast Trait Rework:** Grants **Move +1**, and at the end of the turn grants **+1 Speed grad** per **Overflow** point for each adjacent enemy unit with **Surrounded**.
- **Wu Xing & Elemental Preview:** Added live elemental affinity breakdowns (Zodiac, Amulet, `Wu Xing`, liquid submergence, and `Inverted Cycle`) to the attack confirmation banner, plus dynamic `Wu Xing (Creation/Destruction)` multipliers in unit status modals.
- **PvE Rewards & Leader Defeat Rule:** Every PvE victory now guarantees at least **1 Gear Coupon**. If an enemy squad loses because its Party Leader is removed from the field, coupon rolls are skipped only for enemy units that were still alive at that moment.

### Visuals, Camera & UI
- **Isometric Depth Sorting:** Unified terrain and unit rendering into a single back-to-front diagonal pass so units on further tiles or behind elevated terrain, walls, and obstacles render properly behind foreground objects.
- **Sprite Tile Ring Indicator:** Replaced the directional facing triangle on sprite-rendered units with a flat circular ring on their tile (white by default, yellow when active or highlighted).
- **Camera Centering:** Fixed isometric projection math and centered the camera on turn start, after finishing movement, right before choosing facing, and on action targets (or the midpoint between multiple targets).
- **In-Game Changelog:** Added a Changelog viewer inside **Options** that loads `./trpg/CHANGELOG.md` directly from GitHub Pages.