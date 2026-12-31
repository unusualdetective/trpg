// =========================================================================
// === SHARED MAP MAKING, TERRAIN, LIQUIDS, OBSTACLES & SPAWN ENGINE     ===
// === Path: ./trpg/script/map.js                                        ===
// =========================================================================

// --- 1. Core Grid & Elevation Constants ---
const VALID_GRID_SIZES = [7, 9, 11, 13, 15, 17, 19];
const Z_COORD_MIN = -8;
const Z_COORD_MAX = 8;
const TERRAIN_MIN_Z = -5;
const TERRAIN_MAX_Z = 5;

const ROAD_TILE_TEXTURES = ['stone_road', 'ruined_road', 'dirt_road', 'wood'];
const REGULAR_TILE_TEXTURES = [
    'grass', 'sand', 'stone', 'dirt',
    'stone_road', 'ruined_road', 'dirt_road', 'wood', 'snow'
];
const BRIDGE_MATERIALS = ['stone_road', 'ruined_road', 'dirt_road', 'wood'];
const BRIDGE_LIQUIDS = ['water', 'lava', 'marsh', 'empty', 'none'];
const DYNAMIC_LIGHTING_MODES = [
    'none', 'forest', 'deep_forest', 'desert', 'volcano',
    'mist', 'rain', 'storm', 'snow', 'candy_land', 'underwater', 'airship'
];
const HOUSE_WALLPAPER_STYLES = ['house_wood', 'house_stone', 'house_wood2', 'house_stone2'];

const VALID_SLANT_VECTORS = [
    { dx: 0,  dy: 0 },
    { dx: 1,  dy: 0 },
    { dx: -1, dy: 0 },
    { dx: 0,  dy: 1 },
    { dx: 0,  dy: -1 }
];

const OBSTACLE_TYPES = {
    column: {
        id: 'column',
        name: 'Column',
        blocksMovement: true,
        blocksSight: true,
        blocksTargeting: true,
        blocksProjectiles: true,
        blocksJump: true,
        logicalZ: 4,
        minVisualHeight: 3,
        maxVisualHeight: 5
    },
    tree: {
        id: 'tree',
        name: 'Tree',
        blocksMovement: true,
        blocksSight: true,
        blocksTargeting: true,
        blocksProjectiles: true,
        blocksJump: true,
        logicalZ: 4,
        minVisualHeight: 3,
        maxVisualHeight: 5
    }
};

const COLUMN_VISUAL_TEXTURES = ['square', 'greek_pillar'];
const TREE_VISUAL_TEXTURES = ['tree', 'cactus', 'palm_tree', 'snow_tree', 'boulder'];

const BATTLE_MAPS = {
    grasslands: {
        id: 'grasslands',
        name: 'Grasslands',
        section: 'prairie',
        biome: 'plains',
        hasRoad: false,
        tileset: 'grass',
        battleBackground: 'sky',
        dynamicLighting: 'none',
        desc: 'Open grassy plains suitable for standard tactical engagements.'
    },
    wetlands: {
        id: 'wetlands',
        name: 'Wetlands',
        section: 'prairie',
        biome: 'plains',
        hasRoad: false,
        tileset: 'grass',
        battleBackground: 'sky',
        dynamicLighting: 'none',
        desc: 'Marshy grass and dirt flats dotted with small shallow water pools (depth 1) and dense bushes.'
    },
    lake: {
        id: 'lake',
        name: 'Lake',
        section: 'prairie',
        biome: 'plains',
        hasRoad: false,
        tileset: 'grass',
        battleBackground: 'river',
        dynamicLighting: 'none',
        desc: 'Grassy prairie surrounding a central freshwater lake.'
    },
    river: {
        id: 'river',
        name: 'River',
        section: 'prairie',
        biome: 'plains',
        hasRoad: false,
        tileset: 'grass',
        battleBackground: 'river',
        dynamicLighting: 'none',
        desc: 'Open prairie bisected by a flowing river with wooden bridge crossings.'
    },
    stone_bridge: {
        id: 'stone_bridge',
        name: 'Stone Bridge',
        section: 'prairie',
        biome: 'plains',
        hasRoad: true,
        tileset: 'grass',
        battleBackground: 'river',
        dynamicLighting: 'none',
        desc: 'Grassy prairie crossed by a west-to-east river and a north-to-south stone road with a stone bridge spanning the water.'
    },
    village_prairies: {
        id: 'village_prairies',
        name: 'Village in the Prairies',
        section: 'prairie',
        biome: 'plains',
        hasRoad: true,
        tileset: 'grass',
        battleBackground: 'village',
        dynamicLighting: 'none',
        desc: 'A south-to-north road through open grasslands lined with simple houses facing the road (best at 15x15).'
    },
    forest: {
        id: 'forest',
        name: 'Forest',
        section: 'woods',
        biome: 'forest',
        hasRoad: false,
        tileset: 'grass',
        battleBackground: 'forest',
        dynamicLighting: 'forest',
        desc: 'Dense woodland with grass and sparse dirt patches, thick trees, very few bushes, and no roads under dappled forest lighting.'
    },
    woods_road: {
        id: 'woods_road',
        name: 'Woodland Roads',
        section: 'woods',
        biome: 'forest',
        hasRoad: true,
        tileset: 'grass',
        battleBackground: 'forest',
        dynamicLighting: 'forest',
        desc: 'A dirt road running north to south through dense woodland under dappled forest lighting.'
    },
    woods_crossroads: {
        id: 'woods_crossroads',
        name: 'Woodland Crossroads',
        section: 'woods',
        biome: 'forest',
        hasRoad: true,
        tileset: 'grass',
        battleBackground: 'forest',
        dynamicLighting: 'forest',
        desc: 'Intersecting south-to-north and east-to-west dirt roads surrounded by dense woodland.'
    },
    desert: {
        id: 'desert',
        name: 'Desert',
        section: 'desert',
        biome: 'desert',
        hasRoad: false,
        tileset: 'sand',
        battleBackground: 'desert',
        dynamicLighting: 'desert',
        desc: 'Sun-scorched sand dunes dotted with sparse cacti under glaring desert light.'
    },
    oasis: {
        id: 'oasis',
        name: 'Oasis',
        section: 'desert',
        biome: 'desert',
        hasRoad: false,
        tileset: 'sand',
        battleBackground: 'desert',
        dynamicLighting: 'desert',
        desc: 'A refreshing desert lake at the center of the sands ringed by lush palm trees.'
    },
    beach: {
        id: 'beach',
        name: 'The Beach',
        section: 'desert',
        biome: 'desert',
        hasRoad: false,
        tileset: 'sand',
        battleBackground: 'desert',
        dynamicLighting: 'desert',
        desc: 'Coastal desert sands bordering rolling water along one shore with scattered palm trees.'
    },
    candy_land: {
        id: 'candy_land',
        name: 'Candy Land',
        section: 'fantasy',
        biome: 'fantasy',
        hasRoad: false,
        tileset: 'snow',
        battleBackground: 'candy_land',
        dynamicLighting: 'candy_land',
        desc: 'Sweet pastel frosting fields under sugar-sparkle skies (aesthetic biome).'
    },
    underwater: {
        id: 'underwater',
        name: 'Underwater',
        section: 'fantasy',
        biome: 'fantasy',
        hasRoad: false,
        tileset: 'sand',
        battleBackground: 'underwater',
        dynamicLighting: 'underwater',
        desc: 'Sunken ocean floor lit by shimmering sea caustics and rising bubbles (aesthetic biome).'
    },
    airship: {
        id: 'airship',
        name: 'Airship',
        section: 'fantasy',
        biome: 'fantasy',
        hasRoad: false,
        tileset: 'wood',
        battleBackground: 'airship',
        dynamicLighting: 'airship',
        desc: 'Wooden sky-vessel deck sailing high above a sea of clouds (aesthetic biome).'
    },
    sky_island: {
        id: 'sky_island',
        name: 'Sky Island',
        section: 'fantasy',
        biome: 'fantasy',
        hasRoad: true,
        tileset: 'grass',
        battleBackground: 'sky',
        dynamicLighting: 'none',
        desc: 'Floating islands suspended over open sky, linked by bridges across empty void tiles.'
    },
    moon: {
        id: 'moon',
        name: 'The Moon',
        section: 'fantasy',
        biome: 'fantasy',
        hasRoad: false,
        tileset: 'stone',
        battleBackground: 'dark',
        dynamicLighting: 'none',
        gravityModifier: -1,
        desc: 'Cratered lunar surface in deep space. All units have gravity(-1) by default.'
    },
    house_experimental: {
        id: 'house_experimental',
        name: 'House - EXPERIMENTAL',
        section: 'experimental',
        biome: 'plains',
        hasRoad: false,
        tileset: 'grass',
        battleBackground: 'dark',
        dynamicLighting: 'none',
        desc: 'Experimental grassy village field populated with elevated stone houses and pitched roofs.'
    }
};

const BATTLE_MAP_SECTIONS = [
    { id: 'prairie', label: 'Prairie' },
    { id: 'woods', label: 'Woods' },
    { id: 'desert', label: 'Desert' },
    { id: 'fantasy', label: 'Fantasy & Sky' },
    { id: 'experimental', label: 'Experimental' }
];

// --- 2. Map State Factory & JSON Serialization (Shared by Game & Map Editor) ---
function createBlankMapState(gridSize = 15, tileset = 'grass') {
    const validSize = VALID_GRID_SIZES.includes(parseInt(gridSize, 10)) ? parseInt(gridSize, 10) : 15;
    const validTex = REGULAR_TILE_TEXTURES.includes(tileset) ? tileset : 'grass';
    const gridHeights = {};
    const tileTextures = {};

    for (let y = 0; y < validSize; y++) {
        for (let x = 0; x < validSize; x++) {
            const key = `${x},${y}`;
            gridHeights[key] = 0;
            tileTextures[key] = validTex;
        }
    }

    return {
        formatVersion: 1,
        name: 'Untitled Map',
        gridSize: validSize,
        tileset: validTex,
        dayBattleBackground: 'sky',
        nightBattleBackground: 'sky',
        dynamicLighting: 'none',
        lightMode: 'day',
        gravityModifier: 0,
        gridHeights,
        tileTextures,
        tileSlants: {},
        tileWallpapers: {},
        waterTiles: {},
        lavaTiles: {},
        marshTiles: {},
        liquidSheetHeights: {},
        bridgeTiles: {},
        emptyTiles: {},
        columnTiles: {},
        obstacleTiles: {},
        bushTiles: {},
        customSpawnZones: null
    };
}

function resetMapLayersOnState(stateObj = gameState) {
    if (!stateObj || typeof stateObj !== 'object') return;
    stateObj.gridHeights = {};
    stateObj.tileTextures = {};
    stateObj.tileSlants = {};
    stateObj.tileWallpapers = {};
    stateObj.waterTiles = {};
    stateObj.lavaTiles = {};
    stateObj.marshTiles = {};
    stateObj.liquidSheetHeights = {};
    stateObj.bridgeTiles = {};
    stateObj.emptyTiles = {};
    stateObj.columnTiles = {};
    stateObj.obstacleTiles = {};
    stateObj.bushTiles = {};
    stateObj.customSpawnZones = null;
}

function exportMapDataJSON(stateObj = gameState, metaOverrides = {}) {
    const src = stateObj || {};
    const cfg = src.battleConfig || {};
    const opts = src.options || {};
    const size = VALID_GRID_SIZES.includes(parseInt(src.gridSize ?? cfg.gridSize ?? GRID_SIZE, 10))
        ? parseInt(src.gridSize ?? cfg.gridSize ?? GRID_SIZE, 10)
        : 15;

    const payload = {
        formatVersion: 1,
        name: String(metaOverrides.name || src.mapName || cfg.selectedMap || 'Custom Map'),
        gridSize: size,
        tileset: REGULAR_TILE_TEXTURES.includes(src.tileset ?? cfg.tileset) ? (src.tileset ?? cfg.tileset) : 'grass',
        dayBattleBackground: src.dayBattleBackground || cfg.dayBattleBackground || opts.dayBattleBackground || opts.battleBackground || 'sky',
        nightBattleBackground: src.nightBattleBackground || cfg.nightBattleBackground || opts.nightBattleBackground || opts.battleBackground || 'sky',
        dynamicLighting: DYNAMIC_LIGHTING_MODES.includes(src.dynamicLighting ?? cfg.dynamicLighting) ? (src.dynamicLighting ?? cfg.dynamicLighting) : 'none',
        lightMode: (src.lightMode ?? cfg.lightMode) === 'night' ? 'night' : 'day',
        gravityModifier: Math.max(-2, Math.min(2, Math.round(Number(src.gravityModifier ?? cfg.mapGravityModifier ?? 0) || 0))),
        gridHeights: { ...(src.gridHeights || {}) },
        tileTextures: { ...(src.tileTextures || {}) },
        tileSlants: { ...(src.tileSlants || {}) },
        tileWallpapers: { ...(src.tileWallpapers || {}) },
        waterTiles: { ...(src.waterTiles || {}) },
        lavaTiles: { ...(src.lavaTiles || {}) },
        marshTiles: { ...(src.marshTiles || {}) },
        liquidSheetHeights: { ...(src.liquidSheetHeights || {}) },
        bridgeTiles: { ...(src.bridgeTiles || {}) },
        emptyTiles: { ...(src.emptyTiles || {}) },
        columnTiles: { ...(src.columnTiles || {}) },
        obstacleTiles: { ...(src.obstacleTiles || {}) },
        bushTiles: { ...(src.bushTiles || {}) },
        customSpawnZones: src.customSpawnZones ? JSON.parse(JSON.stringify(src.customSpawnZones)) : null
    };

    return JSON.stringify(payload, null, 2);
}

function importMapDataJSON(jsonOrObj, targetState = gameState) {
    const parsed = typeof jsonOrObj === 'string' ? JSON.parse(jsonOrObj) : jsonOrObj;
    if (!parsed || typeof parsed !== 'object') {
        throw new Error('Invalid map data payload.');
    }

    const size = VALID_GRID_SIZES.includes(parseInt(parsed.gridSize, 10)) ? parseInt(parsed.gridSize, 10) : 15;
    if (typeof GRID_SIZE !== 'undefined') {
        GRID_SIZE = size;
    }

    if (!targetState.battleConfig) targetState.battleConfig = {};
    if (!targetState.options) targetState.options = {};

    targetState.gridSize = size;
    targetState.mapName = String(parsed.name || 'Custom Map');
    targetState.battleConfig.gridSize = size;
    targetState.battleConfig.tileset = REGULAR_TILE_TEXTURES.includes(parsed.tileset) ? parsed.tileset : 'grass';
    targetState.battleConfig.dayBattleBackground = parsed.dayBattleBackground || 'sky';
    targetState.battleConfig.nightBattleBackground = parsed.nightBattleBackground || 'sky';
    targetState.battleConfig.dynamicLighting = DYNAMIC_LIGHTING_MODES.includes(parsed.dynamicLighting) ? parsed.dynamicLighting : 'none';
    targetState.battleConfig.lightMode = parsed.lightMode === 'night' ? 'night' : 'day';
    targetState.battleConfig.mapGravityModifier = Math.max(-2, Math.min(2, Math.round(Number(parsed.gravityModifier) || 0)));

    targetState.options.dayBattleBackground = targetState.battleConfig.dayBattleBackground;
    targetState.options.nightBattleBackground = targetState.battleConfig.nightBattleBackground;
    targetState.options.battleBackground = targetState.battleConfig.lightMode === 'night'
        ? targetState.battleConfig.nightBattleBackground
        : targetState.battleConfig.dayBattleBackground;

    targetState.gridHeights = { ...(parsed.gridHeights || {}) };
    targetState.tileTextures = { ...(parsed.tileTextures || {}) };
    targetState.tileSlants = { ...(parsed.tileSlants || {}) };
    targetState.tileWallpapers = { ...(parsed.tileWallpapers || {}) };
    targetState.waterTiles = { ...(parsed.waterTiles || {}) };
    targetState.lavaTiles = { ...(parsed.lavaTiles || {}) };
    targetState.marshTiles = { ...(parsed.marshTiles || {}) };
    targetState.liquidSheetHeights = { ...(parsed.liquidSheetHeights || {}) };
    targetState.bridgeTiles = { ...(parsed.bridgeTiles || {}) };
    targetState.emptyTiles = { ...(parsed.emptyTiles || {}) };
    targetState.columnTiles = { ...(parsed.columnTiles || {}) };
    targetState.obstacleTiles = { ...(parsed.obstacleTiles || {}) };
    targetState.bushTiles = { ...(parsed.bushTiles || {}) };
    targetState.customSpawnZones = parsed.customSpawnZones ? JSON.parse(JSON.stringify(parsed.customSpawnZones)) : null;

    if (Object.keys(targetState.obstacleTiles).length === 0 && Object.keys(targetState.columnTiles).length > 0) {
        Object.entries(targetState.columnTiles).forEach(([k, val]) => {
            const [kx, ky] = k.split(',').map(Number);
            const obsType = typeof val === 'object' && val.type ? val.type : 'column';
            const visH = typeof val === 'object' ? (val.visualHeight ?? val.height ?? 4) : val;
            const visTex = typeof val === 'object'
                ? (val.visualTexture || (obsType === 'tree' ? resolveBiomeTreeVisualTexture(kx, ky) : 'square'))
                : 'square';
            targetState.obstacleTiles[k] = { type: obsType, visualHeight: visH, visualTexture: visTex };
        });
    }

    targetState.cachedLowestTileZ = getLowestAvailableTileZ(targetState.gridHeights);
    if (typeof invalidateRenderTerrainCache === 'function') {
        invalidateRenderTerrainCache();
    }
    return targetState;
}

// --- 3. Elevation, Z-Clamping & Tile Query Helpers ---
function clampZCoord(zVal) {
    const num = parseInt(zVal, 10);
    if (Number.isNaN(num)) return 0;
    return Math.min(Z_COORD_MAX, Math.max(Z_COORD_MIN, num));
}

function clampTerrainZ(zVal) {
    const num = parseInt(zVal, 10);
    if (Number.isNaN(num)) return 0;
    return Math.min(TERRAIN_MAX_Z, Math.max(TERRAIN_MIN_Z, num));
}

function isRoadTileTexture(tex) {
    return Boolean(tex && ROAD_TILE_TEXTURES.includes(tex));
}

function getRegularTileTexture(x, y) {
    if (gameState && gameState.tileTextures && REGULAR_TILE_TEXTURES.includes(gameState.tileTextures[`${x},${y}`])) {
        return gameState.tileTextures[`${x},${y}`];
    }
    const cfgTileset = gameState?.battleConfig?.tileset ?? gameState?.tileset;
    return REGULAR_TILE_TEXTURES.includes(cfgTileset) ? cfgTileset : 'grass';
}

function getTileBottomZ(x, y) {
    if (!gameState || !gameState.gridHeights) return 0;
    const rawZ = parseInt(gameState.gridHeights[`${x},${y}`] ?? 0, 10);
    if (Number.isNaN(rawZ)) return 0;
    const isAnyLiquid = isWaterTile(x, y) || isLavaTile(x, y) || isMarshTile(x, y);
    if (isAnyLiquid) {
        return Math.min(TERRAIN_MAX_Z - 1, Math.max(Z_COORD_MIN, rawZ));
    }
    return clampTerrainZ(rawZ);
}

function getTileGroundZ(x, y) {
    const bridgeInfo = getBridgeTileInfo(x, y);
    if (bridgeInfo) {
        return bridgeInfo.deckTopZ;
    }
    const obs = getTileObstacleInfo(x, y);
    if (obs.type) {
        return clampTerrainZ(Math.min(5, Math.max(3, obs.visualHeight ?? obs.height ?? 3)));
    }
    if (!gameState || !gameState.gridHeights) return 0;
    if (gameState.liquidSheetHeights && Object.prototype.hasOwnProperty.call(gameState.liquidSheetHeights, `${x},${y}`)) {
        return Math.min(TERRAIN_MAX_Z - 1, Math.max(TERRAIN_MIN_Z, clampZCoord(gameState.liquidSheetHeights[`${x},${y}`])));
    }
    const rawZ = parseInt(gameState.gridHeights[`${x},${y}`] ?? 0, 10);
    if (Number.isNaN(rawZ)) return 0;
    return clampTerrainZ(rawZ);
}

function getLowestAvailableTileZ(heights = null) {
    const hMap = heights || gameState?.gridHeights || {};
    const size = typeof GRID_SIZE === 'number' ? GRID_SIZE : 15;
    let minZ = Infinity;
    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            const key = `${x},${y}`;
            if (gameState?.columnTiles?.[key] || gameState?.obstacleTiles?.[key]) continue;
            if (gameState?.waterTiles?.[key] === 1 || gameState?.waterTiles?.[key] === 2) continue;
            const zVal = getTileBottomZ(x, y);
            if (zVal < minZ) minZ = zVal;
        }
    }
    return Number.isFinite(minZ) ? minZ : 0;
}

// --- 4. Bridges, Empty Tiles, Bushes, Wallpapers & Slants ---
function bridge(material = 'stone_road', liquid = 'water') {
    const rawMat = String(material || 'stone_road').toLowerCase();
    const resolvedMat = BRIDGE_MATERIALS.includes(rawMat) ? rawMat : 'stone_road';
    const rawLiq = liquid === null ? 'empty' : String(liquid || 'water').toLowerCase();
    const isEmptyBelow = rawLiq === 'empty' || rawLiq === 'none' || rawLiq === '';
    const resolvedLiq = isEmptyBelow ? null : (BRIDGE_LIQUIDS.includes(rawLiq) ? rawLiq : 'water');

    return {
        type: 'bridge',
        material: resolvedMat,
        liquid: resolvedLiq,
        isEmptyBelow,
        deckTopZ: 0,
        deckBottomZ: -1,
        gapTopZ: -1,
        gapBottomZ: -2,
        liquidTopZ: resolvedLiq ? -2 : -1,
        liquidBottomZ: resolvedLiq ? -4 : -1,
        liquidDepth: resolvedLiq ? 2 : 0
    };
}

function getBridgeTileInfo(x, y) {
    if (!gameState || !gameState.bridgeTiles || typeof x !== 'number' || typeof y !== 'number') {
        return null;
    }
    const ix = Math.round(x);
    const iy = Math.round(y);
    const raw = gameState.bridgeTiles[`${ix},${iy}`];
    if (!raw) return null;
    if (raw === true) {
        return bridge('wood', 'empty');
    }
    if (typeof raw !== 'object') return null;
    const liqVal = (raw.liquid === null || raw.liquid === 'empty' || raw.liquid === 'none' || raw.isEmptyBelow)
        ? 'empty'
        : (raw.liquid || 'water');
    return bridge(raw.material || 'stone_road', liqVal);
}

function isBridgeTile(x, y) {
    return Boolean(getBridgeTileInfo(x, y));
}

function isEmptyTile(x, y) {
    if (!gameState || !gameState.emptyTiles) return false;
    return Boolean(gameState.emptyTiles[`${Math.round(x)},${Math.round(y)}`]);
}

function isBridgeOverEmptyTile(x, y) {
    return Boolean(isBridgeTile(x, y) && isEmptyTile(x, y));
}

function isTileVoidWithoutBridge(x, y) {
    return Boolean(isEmptyTile(x, y) && !isBridgeTile(x, y));
}

function isRoadTile(x, y) {
    if (isBridgeTile(x, y)) return true;
    if (isWaterTile(x, y) || isLavaTile(x, y) || isMarshTile(x, y)) return false;
    const tex = getRegularTileTexture(x, y);
    return isRoadTileTexture(tex);
}

function getBushInfoAt(x, y) {
    if (!gameState || !gameState.bushTiles || typeof x !== 'number' || typeof y !== 'number') {
        return { height: 0, tileTexture: 'grass' };
    }
    const ix = Math.round(x);
    const iy = Math.round(y);
    const raw = gameState.bushTiles[`${ix},${iy}`];
    const h = typeof raw === 'object' && raw !== null ? parseInt(raw.height, 10) : parseInt(raw, 10);
    const validH = (h === 1 || h === 2 || h === 3) ? h : 0;
    const fallbackTex = getRegularTileTexture(ix, iy);
    const tex = (typeof raw === 'object' && raw !== null && raw.tileTexture)
        ? raw.tileTexture
        : fallbackTex;
    return { height: validH, tileTexture: tex };
}

function getBushHeightAt(x, y) {
    return getBushInfoAt(x, y).height;
}

function isBushTile(x, y) {
    return getBushHeightAt(x, y) > 0;
}

function getTileWallpaper(x, y, tileZ = null) {
    const wp = (gameState && gameState.tileWallpapers && gameState.tileWallpapers[`${x},${y}`]) || null;
    if (!wp || typeof wp !== 'object') return null;
    const hasStructureFootprint = Number(wp.widthW) > 0 && Number(wp.heightH) > 0;
    const zVal = tileZ !== null ? tileZ : getTileBottomZ(x, y);
    if (!hasStructureFootprint || zVal <= 0) return null;
    return wp;
}

function normalizeTileSlant(raw) {
    if (!raw || typeof raw !== 'object') return null;
    let dx = typeof raw.dx === 'number' ? Math.sign(raw.dx) : 0;
    let dy = typeof raw.dy === 'number' ? Math.sign(raw.dy) : 0;

    if (dx === 0 && dy === 0 && (raw.axis === 'x' || raw.axis === 'y')) {
        const side = Math.sign(raw.highSide || 0);
        if (raw.axis === 'x') dx = side;
        else dy = side;
    }
    if (dx !== 0 && dy !== 0) {
        dy = 0;
    }
    if (dx === 0 && dy === 0) return null;
    return { dx, dy };
}

function isRegularSlantableTile(x, y, waterMap = null) {
    const wMap = waterMap || gameState?.waterTiles || {};
    const lMap = gameState?.lavaTiles || {};
    const mMap = gameState?.marshTiles || {};
    const key = `${x},${y}`;
    if (gameState?.columnTiles?.[key] || isColumnTile(x, y)) return false;
    if (wMap[key] === 1 || wMap[key] === 2) return false;
    if (lMap[key] === 1 || lMap[key] === 2) return false;
    if (mMap[key] === 1 || mMap[key] === 2) return false;
    if (getWaterTileDepth(x, y) > 0 || getLavaTileDepth(x, y) > 0 || getMarshTileDepth(x, y) > 0) return false;
    return true;
}

function getTileSlantSpec(x, y) {
    if (!isRegularSlantableTile(x, y)) return null;
    const raw = gameState?.tileSlants ? gameState.tileSlants[`${x},${y}`] : null;
    if (!raw || typeof raw !== 'object') return null;
    let dx = typeof raw.dx === 'number' ? Math.sign(raw.dx) : 0;
    let dy = typeof raw.dy === 'number' ? Math.sign(raw.dy) : 0;
    if (dx === 0 && dy === 0 && (raw.axis === 'x' || raw.axis === 'y')) {
        const side = Math.sign(raw.highSide || 0);
        if (raw.axis === 'x') dx = side;
        else dy = side;
    }
    if (dx !== 0 && dy !== 0) {
        dy = 0;
    }
    if (dx === 0 && dy === 0) return null;
    const style = (raw.style === 'stairs' || raw.stair === true) ? 'stairs' : 'slope';
    return { dx, dy, style };
}

function isStairSlantTile(x, y) {
    const spec = getTileSlantSpec(x, y);
    return Boolean(spec && spec.style === 'stairs');
}

function getTileSlant(x, y) {
    const spec = getTileSlantSpec(x, y);
    if (!spec) return null;
    return { dx: spec.dx, dy: spec.dy };
}

function getSlantedDiamondVertices(x, y, sx, sy, tw, th, zStepPx, rotSteps = 0) {
    const basePts = [
        { vx: sx,          vy: sy },
        { vx: sx + tw / 2, vy: sy + th / 2 },
        { vx: sx,          vy: sy + th },
        { vx: sx - tw / 2, vy: sy + th / 2 }
    ];
    const slant = getTileSlant(x, y);
    if (!slant) return basePts;

    const steps = ((rotSteps % 4) + 4) % 4;
    let rdx = slant.dx;
    let rdy = slant.dy;
    if (steps === 1) { rdx = -slant.dy; rdy = slant.dx; }
    else if (steps === 2) { rdx = -slant.dx; rdy = -slant.dy; }
    else if (steps === 3) { rdx = slant.dy; rdy = -slant.dx; }

    const cornerOffsets = [
        { ux: 0, uy: 0 },
        { ux: 1, uy: 0 },
        { ux: 1, uy: 1 },
        { ux: 0, uy: 1 }
    ];

    return basePts.map((pt, idx) => {
        const { ux, uy } = cornerOffsets[idx];
        let dropSteps = 0;
        if (rdx === 1)       dropSteps = (1 - ux);
        else if (rdx === -1) dropSteps = ux;
        if (rdy === 1)       dropSteps = Math.max(dropSteps, 1 - uy);
        else if (rdy === -1) dropSteps = Math.max(dropSteps, uy);
        return { vx: pt.vx, vy: pt.vy + dropSteps * zStepPx };
    });
}

// --- 5. Obstacles (Columns, Greek Pillars, Trees, Cacti, Palms, Snow Pines, Boulders) ---
function desertMapHasWater() {
    const selectedMap = typeof getSelectedBattleMapId === 'function' ? getSelectedBattleMapId() : (gameState?.battleConfig?.selectedMap || '');
    const mapDef = BATTLE_MAPS[selectedMap];
    const isDesertBiome = (mapDef && (mapDef.section === 'desert' || mapDef.biome === 'desert')) ||
        gameState?.battleConfig?.tileset === 'sand' ||
        gameState?.tileset === 'sand';
    if (!isDesertBiome) return false;
    if (selectedMap === 'beach' || selectedMap === 'oasis') return true;
    const wTiles = gameState?.waterTiles || {};
    return Object.values(wTiles).some(d => d === 1 || d === 2);
}

function resolveBiomeTreeVisualTexture(x, y) {
    const tileTex = getRegularTileTexture(x, y);
    if (tileTex === 'sand') return desertMapHasWater() ? 'palm_tree' : 'cactus';
    if (tileTex === 'snow') return 'snow_tree';
    if (tileTex === 'stone') return 'boulder';
    return 'tree';
}

function isTreeTextureAllowedOnTileTexture(treeTex, tileTex) {
    const normTile = tileTex || 'grass';
    if (isRoadTileTexture(normTile)) return false;
    if (treeTex === 'cactus') return normTile === 'sand' || normTile === 'dirt';
    if (treeTex === 'palm_tree') return normTile === 'sand' || normTile === 'dirt';
    if (treeTex === 'boulder') return normTile === 'stone' || normTile === 'dirt' || normTile === 'grass';
    if (treeTex === 'snow_tree') return normTile === 'snow' || normTile === 'dirt';
    return normTile === 'grass' || normTile === 'dirt';
}

function terrain_obstacle(type, visualHeight = 0, visualTexture = 'square') {
    const normalizedType = type ? String(type).toLowerCase() : null;
    const def = normalizedType ? OBSTACLE_TYPES[normalizedType] : null;
    const rawVis = Number(visualHeight);

    if (!def || !Number.isFinite(rawVis) || rawVis <= 0) {
        return {
            type: null,
            name: null,
            height: 0,
            visualHeight: 0,
            visualTexture: null,
            blocksMovement: false,
            blocksSight: false,
            blocksTargeting: false,
            blocksProjectiles: false,
            blocksJump: false
        };
    }

    const minVis = typeof def.minVisualHeight === 'number' ? def.minVisualHeight : 3;
    const maxVis = typeof def.maxVisualHeight === 'number' ? def.maxVisualHeight : 5;
    const clampedVisualHeight = Math.min(maxVis, Math.max(minVis, Math.round(rawVis)));
    const logicalMaxZ = typeof def.logicalZ === 'number' ? def.logicalZ : 4;
    const allowedTextures = normalizedType === 'tree' ? TREE_VISUAL_TEXTURES : COLUMN_VISUAL_TEXTURES;
    const fallbackTex = normalizedType === 'tree' ? 'tree' : 'square';
    const resolvedTex = allowedTextures.includes(visualTexture) ? visualTexture : fallbackTex;

    return {
        type: def.id,
        name: def.name,
        height: logicalMaxZ,
        visualHeight: clampedVisualHeight,
        visualTexture: resolvedTex,
        blocksMovement: Boolean(def.blocksMovement),
        blocksSight: Boolean(def.blocksSight),
        blocksTargeting: Boolean(def.blocksTargeting),
        blocksProjectiles: Boolean(def.blocksProjectiles),
        blocksJump: Boolean(def.blocksJump)
    };
}

function getTileObstacleInfo(x, y) {
    if (!gameState || typeof x !== 'number' || typeof y !== 'number') {
        return terrain_obstacle(null, 0);
    }
    const ix = Math.round(x);
    const iy = Math.round(y);
    const key = `${ix},${iy}`;

    if (gameState.obstacleTiles && gameState.obstacleTiles[key]) {
        const entry = gameState.obstacleTiles[key];
        if (typeof entry === 'object') {
            return terrain_obstacle(
                entry.type || 'column',
                entry.visualHeight ?? entry.height ?? 4,
                entry.visualTexture || 'square'
            );
        }
        return terrain_obstacle('column', entry, 'square');
    }

    if (gameState.columnTiles && gameState.columnTiles[key]) {
        const rawCol = gameState.columnTiles[key];
        if (typeof rawCol === 'object') {
            return terrain_obstacle('column', rawCol.visualHeight ?? rawCol.height ?? 4, rawCol.visualTexture || 'square');
        }
        return terrain_obstacle('column', rawCol, 'square');
    }

    return terrain_obstacle(null, 0);
}

function isObstacleTile(x, y) {
    return Boolean(getTileObstacleInfo(x, y).type);
}

function isColumnTile(x, y) {
    return getTileObstacleInfo(x, y).type === 'column';
}

// --- 6. Liquids (Water, Lava, Marsh) & Unified Sheet Heights ---
function getWaterTileDepth(x, y) {
    if (!gameState || !gameState.waterTiles) return 0;
    const d = parseInt(gameState.waterTiles[`${x},${y}`], 10);
    return (d === 1 || d === 2) ? d : 0;
}

function isWaterTile(x, y) {
    return getWaterTileDepth(x, y) > 0;
}

function normalizeLavaDepthValue(raw) {
    if (raw === undefined || raw === null || raw === false) return 0;
    if (raw === true) return 1;
    if (typeof raw === 'object') {
        const val = typeof raw.depth === 'number' ? raw.depth : (typeof raw.lavaDepth === 'number' ? raw.lavaDepth : 1);
        return val >= 2 ? 2 : (val >= 1 ? 1 : 0);
    }
    const parsed = parseInt(raw, 10);
    if (!Number.isFinite(parsed) || parsed <= 0) return 0;
    return parsed >= 2 ? 2 : 1;
}

function getLavaTileDepth(x, y) {
    if (!gameState || typeof gameState !== 'object') return 0;
    const lavaMap = gameState.lavaTiles;
    if (!lavaMap || typeof lavaMap !== 'object') return 0;
    const ix = Math.round(Number(x));
    const iy = Math.round(Number(y));
    if (!Number.isFinite(ix) || !Number.isFinite(iy)) return 0;
    if (Array.isArray(lavaMap[iy]) && lavaMap[iy][ix] !== undefined) {
        return normalizeLavaDepthValue(lavaMap[iy][ix]);
    }
    const candidateKeys = [`${ix},${iy}`, `${ix}_${iy}`, `${ix}:${iy}`];
    for (let i = 0; i < candidateKeys.length; i++) {
        if (Object.prototype.hasOwnProperty.call(lavaMap, candidateKeys[i])) {
            return normalizeLavaDepthValue(lavaMap[candidateKeys[i]]);
        }
    }
    return 0;
}

function isLavaTile(x, y) {
    return getLavaTileDepth(x, y) > 0;
}

function getMarshTileDepth(x, y) {
    if (!gameState || !gameState.marshTiles) return 0;
    const d = parseInt(gameState.marshTiles[`${x},${y}`], 10);
    return (d === 1 || d === 2) ? d : 0;
}

function isMarshTile(x, y) {
    return getMarshTileDepth(x, y) > 0;
}

function getLiquidDepthAt(x, y, overrideMap = null) {
    const key = `${x},${y}`;
    if (overrideMap && typeof overrideMap === 'object') {
        const ov = parseInt(overrideMap[key], 10);
        if (ov === 1 || ov === 2) return ov;
    }
    const w = getWaterTileDepth(x, y);
    if (w === 1 || w === 2) return w;
    const l = getLavaTileDepth(x, y);
    if (l === 1 || l === 2) return l;
    const m = getMarshTileDepth(x, y);
    if (m === 1 || m === 2) return m;
    return 0;
}

function getLiquidSheetHeightAt(x, y) {
    const info = getTileLiquidInfo(x, y);
    if (info && info.type && info.sheet > 0) {
        return info.sheetTopZ;
    }
    return null;
}

function getLowerLiquidNeighbors(x, y, _liquidType = null, sheetHeight = 1) {
    const size = typeof GRID_SIZE === 'number' ? GRID_SIZE : 15;
    const srcSheetZ = getLiquidSheetHeightAt(x, y);
    if (srcSheetZ === null) return [];

    const dirs = [
        { dx: 1, dy: 0 },
        { dx: -1, dy: 0 },
        { dx: 0, dy: 1 },
        { dx: 0, dy: -1 }
    ];

    const cascadeTargets = [];
    dirs.forEach(({ dx, dy }) => {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || nx >= size || ny < 0 || ny >= size) return;
        if (isColumnTile(nx, ny) || isBridgeTile(nx, ny)) return;

        const nbrSheetZ = getLiquidSheetHeightAt(nx, ny);
        if (nbrSheetZ !== null && Math.abs(nbrSheetZ - srcSheetZ) < 1e-6) {
            return;
        }

        const nbrRefZ = nbrSheetZ !== null ? nbrSheetZ : getTileGroundZ(nx, ny);
        if (nbrRefZ < srcSheetZ - 1e-6) {
            cascadeTargets.push({
                x: nx,
                y: ny,
                dx,
                dy,
                sheetHeight: Math.max(1, Number(sheetHeight) || 1),
                targetZ: nbrRefZ
            });
        }
    });

    return cascadeTargets;
}

function terrain_liquid(type, height = 0, sheet = 0) {
    const normalizedType = type ? String(type).toLowerCase() : null;
    const tileHeight = Number.isFinite(Number(height)) ? Number(height) : 0;
    const rawSheet = Number(sheet);
    const sheetHeight = (rawSheet === 1 || rawSheet === 2)
        ? rawSheet
        : (rawSheet > 0 ? Math.min(2, Math.max(1, Math.round(rawSheet))) : 0);

    const resolveUnitSize = (unit) => {
        if (!unit) return 2;
        const stats = typeof computeCharacterStats === 'function' ? computeCharacterStats(unit) : null;
        const rawSize = (stats && typeof stats.size === 'number')
            ? stats.size
            : (typeof unit.size === 'number' ? unit.size : (typeof getRaceSize === 'function' ? getRaceSize(unit.race) : 2));
        return Math.min(3, Math.max(1, Math.round(rawSize || 2)));
    };

    if (!normalizedType || sheetHeight <= 0) {
        return {
            type: null,
            height: tileHeight,
            sheet: 0,
            sheetTopZ: tileHeight,
            getUnitState(unit) {
                return {
                    type: null,
                    height: tileHeight,
                    sheet: 0,
                    sheetTopZ: tileHeight,
                    unitSize: resolveUnitSize(unit),
                    canEnter: true,
                    halfSubmerged: false
                };
            },
            getElementGradDelta() { return 0; },
            onTurnEnd() { return 0; }
        };
    }

    const sheetTopZ = tileHeight + sheetHeight;

    const getUnitState = (unit) => {
        const unitSize = resolveUnitSize(unit);
        if (unit && typeof hasWaterWalkingPassive === 'function' && hasWaterWalkingPassive(unit)) {
            return {
                type: null,
                liquidType: normalizedType,
                height: tileHeight,
                sheet: sheetHeight,
                sheetTopZ,
                unitSize,
                canEnter: true,
                halfSubmerged: false,
                waterWalking: true
            };
        }
        const canEnter = sheetHeight < unitSize;
        return {
            type: normalizedType,
            liquidType: normalizedType,
            height: tileHeight,
            sheet: sheetHeight,
            sheetTopZ,
            unitSize,
            canEnter,
            halfSubmerged: canEnter,
            waterWalking: false
        };
    };

    const getElementGradDelta = (unit, elementId) => {
        if (!unit || !elementId) return 0;
        if (typeof hasWaterWalkingPassive === 'function' && hasWaterWalkingPassive(unit)) return 0;
        const uState = getUnitState(unit);
        if (!uState.halfSubmerged) return 0;

        if (normalizedType === 'water') {
            if (elementId === 'fire') return -1;
            if (elementId === 'water') return 11;
            return 0;
        }
        if (normalizedType === 'lava') {
            if (elementId === 'water') return -1;
            if (elementId === 'fire') return 1;
            return 0;
        }
        if (normalizedType === 'marsh') {
            if (elementId === 'earth') return 1;
            if (elementId === 'wind') return -1;
            return 0;
        }
        return 0;
    };

    const onTurnEnd = (unit) => {
        if (!unit || (typeof isUnitUnconscious === 'function' && isUnitUnconscious(unit))) return 0;
        const uState = getUnitState(unit);
        if (!uState.halfSubmerged) return 0;

        if (normalizedType === 'lava') {
            const stats = typeof computeCharacterStats === 'function' ? computeCharacterStats(unit) : null;
            const maxHp = Math.max(1, (stats && stats.hp) || unit.hpCurrent || 1);
            const lavaDmg = Math.max(1, Math.ceil(maxHp * 0.10));
            const survRes = typeof consumeSurvivorOnLethalDamage === 'function'
                ? consumeSurvivorOnLethalDamage(unit, lavaDmg)
                : { triggered: false, finalDmg: lavaDmg };

            if (survRes.triggered) {
                if (typeof logMessage === 'function') logMessage(`${unit.name}'s Survivor triggers on Lava! Survived with 1 HP.`);
                return survRes.finalDmg;
            }
            if (typeof isHyoiGattaiActive === 'function' && isHyoiGattaiActive(unit)) {
                const hyoiLava = applyHyoiGattaiMpDamage(unit, lavaDmg);
                if (hyoiLava.mpLost > 0 && typeof clearCoverOnHit === 'function') clearCoverOnHit(unit);
                const endNote = hyoiLava.deactivated ? ' and Kamizuke Shiki deactivates!' : '.';
                if (typeof logMessage === 'function') logMessage(`${unit.name} ends turn on Lava and loses ${hyoiLava.mpLost} MP (10% Max HP)${endNote}`);
                return hyoiLava.mpLost;
            }
            if (typeof hasManaShieldStatus === 'function' && hasManaShieldStatus(unit)) {
                const msLava = applyManaShieldMpDamage(unit, lavaDmg);
                if (msLava.mpLost > 0 && typeof clearCoverOnHit === 'function') clearCoverOnHit(unit);
                const endNote = msLava.removed ? ' and Mana Shield wears off!' : '.';
                if (typeof logMessage === 'function') logMessage(`${unit.name} ends turn on Lava and loses ${msLava.mpLost} MP (10% Max HP)${endNote}`);
                return msLava.mpLost;
            }

            const prevHp = typeof unit.hpCurrent === 'number' ? unit.hpCurrent : maxHp;
            const nextHp = Math.max(0, prevHp - lavaDmg);
            const actualLavaDmg = Math.max(0, prevHp - nextHp);
            unit.hpCurrent = nextHp;
            if (actualLavaDmg > 0 && typeof clearCoverOnHit === 'function') clearCoverOnHit(unit);
            if (typeof logMessage === 'function') logMessage(`${unit.name} ends turn on Lava and takes ${lavaDmg} damage (10% Max HP).`);
            if (nextHp <= 0 && typeof setUnitStatus === 'function') setUnitStatus(unit, 'unconscious');
            return lavaDmg;
        }

        if (normalizedType === 'marsh') {
            if (!Array.isArray(unit.statusEffects)) unit.statusEffects = [];
            if (!unit.statusEffects.includes('poison')) {
                unit.statusEffects.push('poison');
                if (typeof logMessage === 'function') logMessage(`${unit.name} ends turn on Marsh and gains the Poison status effect!`);
                if (typeof recordTurnEvent === 'function') recordTurnEvent(`${unit.name} gains Poison from Marsh`);
            }
            return 0;
        }

        return 0;
    };

    return {
        type: normalizedType,
        height: tileHeight,
        sheet: sheetHeight,
        sheetTopZ,
        getUnitState,
        getElementGradDelta,
        onTurnEnd
    };
}

function getTileLiquidInfo(x, y) {
    if (typeof x !== 'number' || typeof y !== 'number') return terrain_liquid(null, 0, 0);
    if (isBridgeTile(x, y)) return terrain_liquid(null, 0, 0);
    const tileHeight = getTileBottomZ(x, y);

    const wDepth = getWaterTileDepth(x, y);
    if (wDepth > 0) return terrain_liquid('water', tileHeight, wDepth);

    const lDepth = getLavaTileDepth(x, y);
    if (lDepth > 0) return terrain_liquid('lava', tileHeight, lDepth);

    const mDepth = getMarshTileDepth(x, y);
    if (mDepth > 0) return terrain_liquid('marsh', tileHeight, mDepth);

    return terrain_liquid(null, tileHeight, 0);
}

function applyWaterTileHeights(heights, sizeOrLiquidMap) {
    if (!heights) return;
    if (!gameState.liquidSheetHeights || typeof gameState.liquidSheetHeights !== 'object') {
        gameState.liquidSheetHeights = {};
    }

    const isLiquidMapArg = sizeOrLiquidMap && typeof sizeOrLiquidMap === 'object';
    const size = typeof sizeOrLiquidMap === 'number'
        ? sizeOrLiquidMap
        : (typeof GRID_SIZE === 'number' ? GRID_SIZE : 15);
    const overrideLiquidMap = isLiquidMapArg ? sizeOrLiquidMap : null;

    if (!isLiquidMapArg) {
        gameState.liquidSheetHeights = {};
    }

    const useRandomHeights = Boolean(
        gameState.battleConfig?.randomizeTerrainHeight ||
        gameState.battleConfig?.heightMode === 'random' ||
        gameState.battleConfig?.randomHeight === true ||
        gameState.options?.randomHeight === true
    );

    const isLiquidCell = (cx, cy) => {
        const d = getLiquidDepthAt(cx, cy, overrideLiquidMap);
        return d === 1 || d === 2;
    };

    const visited = new Set();
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];

    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            const startKey = `${x},${y}`;
            if (visited.has(startKey) || !isLiquidCell(x, y)) continue;

            const bodyCells = [];
            const queue = [[x, y]];
            let head = 0;
            visited.add(startKey);
            let shortestNeighborZ = Infinity;

            while (head < queue.length) {
                const [cx, cy] = queue[head++];
                bodyCells.push([cx, cy]);

                for (let i = 0; i < 4; i++) {
                    const nx = cx + dirs[i][0];
                    const ny = cy + dirs[i][1];
                    if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
                    const nKey = `${nx},${ny}`;
                    if (isLiquidCell(nx, ny)) {
                        if (!visited.has(nKey)) {
                            visited.add(nKey);
                            queue.push([nx, ny]);
                        }
                    } else {
                        const solidZ = clampTerrainZ(heights[nKey] ?? 0);
                        if (solidZ < shortestNeighborZ) {
                            shortestNeighborZ = solidZ;
                        }
                    }
                }
            }

            let sheetZ;
            if (useRandomHeights) {
                const maxAllowedSheet = Number.isFinite(shortestNeighborZ)
                    ? Math.min(TERRAIN_MAX_Z - 1, Math.max(TERRAIN_MIN_Z, shortestNeighborZ - 1))
                    : (TERRAIN_MAX_Z - 1);
                const span = Math.max(0, maxAllowedSheet - TERRAIN_MIN_Z);
                sheetZ = TERRAIN_MIN_Z + Math.floor(Math.random() * (span + 1));
            } else {
                const baseNeighbor = Number.isFinite(shortestNeighborZ) ? shortestNeighborZ : 0;
                sheetZ = Math.min(TERRAIN_MAX_Z - 1, Math.max(TERRAIN_MIN_Z, baseNeighbor - 1));
            }

            for (let i = 0; i < bodyCells.length; i++) {
                const [bx, by] = bodyCells[i];
                const key = `${bx},${by}`;
                const depthVal = getLiquidDepthAt(bx, by, overrideLiquidMap);
                const bottomZ = clampZCoord(sheetZ - depthVal);
                heights[key] = bottomZ;
                gameState.liquidSheetHeights[key] = sheetZ;
            }
        }
    }
}

// --- 7. Cardinal Spawn Zones & Connectivity Validation ---
function rotatePointCW90(x, y, size) {
    const maxIdx = size - 1;
    return { x: maxIdx - y, y: x };
}

function generateCardinalSpawnZones(size = GRID_SIZE) {
    const parsed = parseInt(size, 10);
    const validSize = VALID_GRID_SIZES.includes(parsed) ? parsed : 15;
    const mid = Math.floor(validSize / 2);
    const maxIdx = validSize - 1;

    const southFront = [mid - 1, mid, mid + 1].map(x => ({ x, y: maxIdx - 1 }));
    const southBack  = [mid - 1, mid, mid + 1].map(x => ({ x, y: maxIdx }));

    const westFront  = southFront.map(pt => rotatePointCW90(pt.x, pt.y, validSize));
    const westBack   = southBack.map(pt => rotatePointCW90(pt.x, pt.y, validSize));

    const northFront = westFront.map(pt => rotatePointCW90(pt.x, pt.y, validSize));
    const northBack  = westBack.map(pt => rotatePointCW90(pt.x, pt.y, validSize));

    const eastFront  = northFront.map(pt => rotatePointCW90(pt.x, pt.y, validSize));
    const eastBack   = northBack.map(pt => rotatePointCW90(pt.x, pt.y, validSize));

    const makeSideEntry = (side, front, back) => ({
        side,
        front,
        back,
        all: [...front, ...back]
    });

    const custom = gameState?.customSpawnZones;
    const sides = {
        south: custom?.south ? makeSideEntry('south', custom.south.front || southFront, custom.south.back || southBack) : makeSideEntry('south', southFront, southBack),
        east:  custom?.east  ? makeSideEntry('east',  custom.east.front  || eastFront,  custom.east.back  || eastBack)  : makeSideEntry('east',  eastFront,  eastBack),
        north: custom?.north ? makeSideEntry('north', custom.north.front || northFront, custom.north.back || northBack) : makeSideEntry('north', northFront, northBack),
        west:  custom?.west  ? makeSideEntry('west',  custom.west.front  || westFront,  custom.west.back  || westBack)  : makeSideEntry('west',  westFront,  westBack)
    };

    return {
        size: validSize,
        center: { x: mid, y: mid },
        sides,
        colOffset: mid - 1,
        rowOffset: maxIdx - 1
    };
}

function getActiveSpawnSides(cfg = gameState?.battleConfig) {
    if (Array.isArray(cfg?.activeSpawnSides) && cfg.activeSpawnSides.length > 0) {
        return cfg.activeSpawnSides.filter(s => ['south', 'east', 'north', 'west'].includes(s));
    }
    const numTeams = parseInt(cfg?.numTeams, 10) || 2;
    if (numTeams >= 4) return ['south', 'east', 'north', 'west'];
    if (numTeams === 3) return ['south', 'east', 'north'];
    return ['south', 'north'];
}

function getProtectedSpawnCoordsSet(size = GRID_SIZE, activeSides = getActiveSpawnSides()) {
    const protectedSet = new Set();
    const zones = generateCardinalSpawnZones(size);
    const sidesToProtect = (Array.isArray(activeSides) && activeSides.length > 0)
        ? activeSides
        : ['south', 'north'];

    sidesToProtect.forEach(sideKey => {
        const entry = zones.sides[sideKey];
        if (!entry) return;
        entry.all.forEach(pt => protectedSet.add(`${pt.x},${pt.y}`));
    });
    return protectedSet;
}

function getSpawnPointsForGridSize(size) {
    const zones = generateCardinalSpawnZones(size);
    return {
        playerFront: zones.sides.south.front,
        playerBack:  zones.sides.south.back,
        enemyFront:  zones.sides.north.front,
        enemyBack:   zones.sides.north.back,
        eastFront:   zones.sides.east.front,
        eastBack:    zones.sides.east.back,
        westFront:   zones.sides.west.front,
        westBack:    zones.sides.west.back,
        sides:       zones.sides,
        center:      zones.center,
        colOffset:   zones.colOffset,
        rowOffset:   zones.rowOffset
    };
}

function getSixSpawnPointsForGridSize(size) {
    const zones = generateCardinalSpawnZones(size);
    return {
        northFront: zones.sides.north.front,
        northBack:  zones.sides.north.back,
        southFront: zones.sides.south.front,
        southBack:  zones.sides.south.back,
        eastFront:  zones.sides.east.front,
        eastBack:   zones.sides.east.back,
        westFront:  zones.sides.west.front,
        westBack:   zones.sides.west.back,
        sides:      zones.sides,
        center:     zones.center
    };
}

function ensureSpawnPathsToCenterAndStructure(size, activeSides = getActiveSpawnSides()) {
    const zones = generateCardinalSpawnZones(size);
    const center = zones.center;
    const protectedSpawns = getProtectedSpawnCoordsSet(size, activeSides);

    const isBlockedTile = (x, y) => {
        if (x < 0 || x >= size || y < 0 || y >= size) return true;
        const k = `${x},${y}`;
        if (gameState.emptyTiles?.[k]) return true;
        if (gameState.columnTiles?.[k]) return true;
        if (gameState.obstacleTiles?.[k]) return true;
        if (gameState.tileWallpapers?.[k]) return true;
        if (parseInt(gameState.waterTiles?.[k], 10) >= 2) return true;
        if (parseInt(gameState.lavaTiles?.[k], 10) >= 2) return true;
        if (parseInt(gameState.marshTiles?.[k], 10) >= 2) return true;
        return false;
    };

    const clearTileForWalkablePath = (x, y) => {
        if (x < 0 || x >= size || y < 0 || y >= size) return;
        const k = `${x},${y}`;
        if (gameState.emptyTiles) delete gameState.emptyTiles[k];
        if (gameState.columnTiles) delete gameState.columnTiles[k];
        if (gameState.obstacleTiles) delete gameState.obstacleTiles[k];
        if (gameState.bushTiles) delete gameState.bushTiles[k];
        if (parseInt(gameState.waterTiles?.[k], 10) >= 2) gameState.waterTiles[k] = 1;
        if (parseInt(gameState.lavaTiles?.[k], 10) >= 2) gameState.lavaTiles[k] = 1;
        if (parseInt(gameState.marshTiles?.[k], 10) >= 2) gameState.marshTiles[k] = 1;
    };

    protectedSpawns.forEach(k => {
        const [sx, sy] = k.split(',').map(Number);
        clearTileForWalkablePath(sx, sy);
        if (gameState.waterTiles) delete gameState.waterTiles[k];
        if (gameState.lavaTiles) delete gameState.lavaTiles[k];
        if (gameState.marshTiles) delete gameState.marshTiles[k];
        if (gameState.tileWallpapers) delete gameState.tileWallpapers[k];
        if (gameState.tileSlants) delete gameState.tileSlants[k];
        if (gameState.gridHeights) gameState.gridHeights[k] = 0;
    });

    const ringGoals = [];
    let hasCentralStructure = false;
    for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
            const cx = center.x + dx;
            const cy = center.y + dy;
            if (cx < 0 || cx >= size || cy < 0 || cy >= size) continue;
            const k = `${cx},${cy}`;
            if (
                gameState.tileWallpapers?.[k] ||
                parseInt(gameState.waterTiles?.[k], 10) >= 2 ||
                parseInt(gameState.lavaTiles?.[k], 10) >= 2 ||
                parseInt(gameState.marshTiles?.[k], 10) >= 2
            ) {
                hasCentralStructure = true;
            }
        }
    }

    if (hasCentralStructure) {
        let minX = center.x, maxX = center.x, minY = center.y, maxY = center.y;
        for (let dy = -3; dy <= 3; dy++) {
            for (let dx = -3; dx <= 3; dx++) {
                const tx = center.x + dx;
                const ty = center.y + dy;
                if (tx >= 0 && tx < size && ty >= 0 && ty < size && isBlockedTile(tx, ty)) {
                    if (tx < minX) minX = tx;
                    if (tx > maxX) maxX = tx;
                    if (ty < minY) minY = ty;
                    if (ty > maxY) maxY = ty;
                }
            }
        }
        const ringMinX = Math.max(0, minX - 1);
        const ringMaxX = Math.min(size - 1, maxX + 1);
        const ringMinY = Math.max(0, minY - 1);
        const ringMaxY = Math.min(size - 1, maxY + 1);

        for (let x = ringMinX; x <= ringMaxX; x++) {
            [ringMinY, ringMaxY].forEach(y => {
                clearTileForWalkablePath(x, y);
                ringGoals.push({ x, y });
            });
        }
        for (let y = ringMinY + 1; y <= ringMaxY - 1; y++) {
            [ringMinX, ringMaxX].forEach(x => {
                clearTileForWalkablePath(x, y);
                ringGoals.push({ x, y });
            });
        }
    } else {
        clearTileForWalkablePath(center.x, center.y);
        ringGoals.push({ x: center.x, y: center.y });
    }

    const goalKeys = new Set(ringGoals.map(g => `${g.x},${g.y}`));
    const dirs = [{ dx: 1, dy: 0 }, { dx: -1, dy: 0 }, { dx: 0, dy: 1 }, { dx: 0, dy: -1 }];

    const canReachAnyGoal = (startPts) => {
        const visited = new Set();
        const queue = [];
        let head = 0;
        startPts.forEach(pt => {
            if (!isBlockedTile(pt.x, pt.y)) {
                const k = `${pt.x},${pt.y}`;
                visited.add(k);
                queue.push(pt);
            }
        });
        while (head < queue.length) {
            const cur = queue[head++];
            if (goalKeys.has(`${cur.x},${cur.y}`)) return true;
            for (let i = 0; i < 4; i++) {
                const nx = cur.x + dirs[i].dx;
                const ny = cur.y + dirs[i].dy;
                const nk = `${nx},${ny}`;
                if (!visited.has(nk) && !isBlockedTile(nx, ny)) {
                    visited.add(nk);
                    queue.push({ x: nx, y: ny });
                }
            }
        }
        return false;
    };

    (Array.isArray(activeSides) ? activeSides : ['south', 'north']).forEach(sideKey => {
        const sideZone = zones.sides[sideKey];
        if (!sideZone || canReachAnyGoal(sideZone.all)) return;

        const startPt = sideZone.front[1] || sideZone.front[0];
        const targetPt = ringGoals.reduce((best, g) => {
            const d = Math.abs(g.x - startPt.x) + Math.abs(g.y - startPt.y);
            return d < best.dist ? { pt: g, dist: d } : best;
        }, { pt: center, dist: Infinity }).pt;

        let cx = startPt.x;
        let cy = startPt.y;
        let guard = 0;
        while ((cx !== targetPt.x || cy !== targetPt.y) && guard < size * size) {
            guard++;
            clearTileForWalkablePath(cx, cy);
            const dx = targetPt.x - cx;
            const dy = targetPt.y - cy;

            if (dx !== 0 && dy !== 0) {
                if (Math.random() < 0.5) cx += Math.sign(dx);
                else cy += Math.sign(dy);
            } else if (dx !== 0) {
                if (Math.random() < 0.25 && cy + 1 < size - 1 && !isBlockedTile(cx, cy + 1)) cy += 1;
                else cx += Math.sign(dx);
            } else if (dy !== 0) {
                if (Math.random() < 0.25 && cx + 1 < size - 1 && !isBlockedTile(cx + 1, cy)) cx += 1;
                else cy += Math.sign(dy);
            }
        }
        clearTileForWalkablePath(targetPt.x, targetPt.y);
    });

    if (gameState.gridHeights) {
        applyWaterTileHeights(gameState.gridHeights, gameState.waterTiles || {});
        applyWaterTileHeights(gameState.gridHeights, gameState.lavaTiles || {});
        applyWaterTileHeights(gameState.gridHeights, gameState.marshTiles || {});
    }

    if (typeof invalidateRenderTerrainCache === 'function') {
        invalidateRenderTerrainCache();
    }
}

// --- 8. Procedural Generators & Map Preset Builders ---
function getShuffledEligibleCoords(size, excludedSet) {
    const coords = [];
    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            const key = `${x},${y}`;
            if (!excludedSet.has(key)) coords.push({ x, y, key });
        }
    }
    for (let i = coords.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [coords[i], coords[j]] = [coords[j], coords[i]];
    }
    return coords;
}

function generateRegularTileTextures(randomize = false) {
    const size = typeof GRID_SIZE === 'number' ? GRID_SIZE : 15;
    const baseTex = REGULAR_TILE_TEXTURES.includes(gameState?.battleConfig?.tileset)
        ? gameState.battleConfig.tileset
        : 'grass';
    const texMap = {};
    const nonRoadTextures = REGULAR_TILE_TEXTURES.filter(t => !isRoadTileTexture(t));

    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            const key = `${x},${y}`;
            const isLiquid =
                (gameState.waterTiles?.[key] === 1 || gameState.waterTiles?.[key] === 2) ||
                (gameState.lavaTiles?.[key] === 1 || gameState.lavaTiles?.[key] === 2) ||
                (gameState.marshTiles?.[key] === 1 || gameState.marshTiles?.[key] === 2);
            if (isLiquid) continue;
            texMap[key] = randomize
                ? nonRoadTextures[Math.floor(Math.random() * nonRoadTextures.length)]
                : baseTex;
        }
    }
    gameState.tileTextures = texMap;
    return texMap;
}

function generateRoadTiles(size, roadTex = 'dirt_road', isCrossroads = false) {
    const resolvedRoad = ROAD_TILE_TEXTURES.includes(roadTex) ? roadTex : 'dirt_road';
    if (!gameState.tileTextures) gameState.tileTextures = {};
    const isLiquidAt = (gx, gy) => {
        const k = `${gx},${gy}`;
        return Boolean(gameState.waterTiles?.[k] || gameState.lavaTiles?.[k] || gameState.marshTiles?.[k]);
    };

    const paintRoadTile = (gx, gy) => {
        if (gx < 0 || gx >= size || gy < 0 || gy >= size || isLiquidAt(gx, gy)) return;
        gameState.tileTextures[`${gx},${gy}`] = resolvedRoad;
    };

    const mid = Math.floor(size / 2);
    const minBound = 1;
    const maxBound = Math.max(1, size - 2);

    const carveAxisRoad = (isHorizontal, guideCenter) => {
        let cursor = Math.min(maxBound, Math.max(minBound, mid + (Math.floor(Math.random() * 3) - 1)));
        for (let stepIdx = 0; stepIdx < size; stepIdx++) {
            const plot = (c) => isHorizontal ? paintRoadTile(stepIdx, c) : paintRoadTile(c, stepIdx);
            plot(cursor);
            if (size >= 11 && cursor + 1 < size) plot(cursor + 1);

            if (stepIdx < size - 1) {
                if (guideCenter && Math.abs(stepIdx - mid) <= 2 && cursor !== mid && Math.random() < 0.7) {
                    const pull = cursor < mid ? 1 : -1;
                    plot(cursor + pull);
                    cursor += pull;
                } else if (Math.random() < 0.45) {
                    const delta = Math.random() < 0.5 ? -1 : 1;
                    const nextCursor = Math.min(maxBound, Math.max(minBound, cursor + delta));
                    if (nextCursor !== cursor) {
                        plot(nextCursor);
                        cursor = nextCursor;
                    }
                }
            }
        }
    };

    carveAxisRoad(false, isCrossroads);
    if (isCrossroads) {
        carveAxisRoad(true, true);
    }
}

function generateTileSlants(heights = null, waterMap = null) {
    const hMap = heights || gameState.gridHeights || {};
    const wMap = waterMap || gameState.waterTiles || {};
    const size = typeof GRID_SIZE === 'number' ? GRID_SIZE : 15;
    const isFlatBoard = !Boolean(gameState.battleConfig?.randomizeTerrainHeight);
    const slants = {};

    if (!gameState.battleConfig?.useCustomTerrainSettings || !gameState.battleConfig?.generateSlants) {
        gameState.tileSlants = slants;
        return slants;
    }

    const stairsEnabled = Boolean(gameState.battleConfig?.generateStairs);
    const slantsEnabled = Boolean(gameState.battleConfig?.generateSlants);
    const lowestZ = getLowestAvailableTileZ(hMap);
    gameState.cachedLowestTileZ = lowestZ;
    const nonFlatDirections = VALID_SLANT_VECTORS.filter(v => v.dx !== 0 || v.dy !== 0);

    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            if (!isRegularSlantableTile(x, y, wMap)) continue;
            const key = `${x},${y}`;
            const zVal = parseInt(hMap[key] ?? 0, 10) || 0;
            if (!isFlatBoard && zVal <= lowestZ) continue;

            const choice = slantsEnabled
                ? VALID_SLANT_VECTORS[Math.floor(Math.random() * VALID_SLANT_VECTORS.length)]
                : nonFlatDirections[Math.floor(Math.random() * nonFlatDirections.length)];

            if (choice.dx !== 0 || choice.dy !== 0) {
                const isStair = stairsEnabled && (!slantsEnabled || Math.random() < 0.5);
                slants[key] = {
                    dx: choice.dx,
                    dy: choice.dy,
                    style: isStair ? 'stairs' : 'slope',
                    stair: isStair
                };
            }
        }
    }

    gameState.tileSlants = slants;
    return slants;
}

function generateGridHeights(randomize = false, waterSelectorFn = null, lavaSelectorFn = null, marshSelectorFn = null) {
    const heights = {};
    const size = typeof GRID_SIZE === 'number' ? GRID_SIZE : 15;

    if (randomize) {
        const rawElev = Array.from({ length: size }, () => Array(size).fill(0));
        const featureCount = Math.max(4, Math.floor(size * 0.75));
        for (let m = 0; m < featureCount; m++) {
            const cx = Math.floor(Math.random() * size);
            const cy = Math.floor(Math.random() * size);
            const radius = 2 + Math.floor(Math.random() * 4);
            const isBasin = m % 2 === 1;
            const magnitude = 2 + Math.floor(Math.random() * 4);
            const peak = isBasin ? -magnitude : magnitude;
            for (let y = 0; y < size; y++) {
                for (let x = 0; x < size; x++) {
                    const dist = Math.abs(x - cx) + Math.abs(y - cy);
                    if (dist <= radius) {
                        const delta = Math.round(peak * (1 - dist / (radius + 1)));
                        rawElev[y][x] = clampTerrainZ(rawElev[y][x] + delta);
                    }
                }
            }
        }
        for (let y = 0; y < size; y++) {
            for (let x = 0; x < size; x++) {
                heights[`${x},${y}`] = clampTerrainZ(rawElev[y][x]);
            }
        }
        applyWaterTileHeights(heights, size);
    } else {
        for (let y = 0; y < size; y++) {
            for (let x = 0; x < size; x++) {
                heights[`${x},${y}`] = 0;
            }
        }
    }

    const rawWater = typeof waterSelectorFn === 'function'
        ? waterSelectorFn(heights, size)
        : (waterSelectorFn && typeof waterSelectorFn === 'object' ? waterSelectorFn : {});
    const sanitizedWater = {};
    Object.entries(rawWater || {}).forEach(([key, val]) => {
        const d = parseInt(val, 10);
        if (d === 1 || d === 2) sanitizedWater[key] = d;
    });

    const rawLava = typeof lavaSelectorFn === 'function'
        ? lavaSelectorFn(heights, size, sanitizedWater)
        : (lavaSelectorFn && typeof lavaSelectorFn === 'object' ? lavaSelectorFn : {});
    const sanitizedLava = {};
    Object.entries(rawLava || {}).forEach(([key, val]) => {
        const d = parseInt(val, 10);
        if ((d === 1 || d === 2) && !sanitizedWater[key]) sanitizedLava[key] = d;
    });

    const occupiedLiquids = new Set([...Object.keys(sanitizedWater), ...Object.keys(sanitizedLava)]);
    const marshSource = marshSelectorFn ?? (gameState.battleConfig?.generateMarsh ? buildExperimentalMarshTiles(size, occupiedLiquids) : null);
    const rawMarsh = typeof marshSource === 'function'
        ? marshSource(heights, size, occupiedLiquids)
        : (marshSource && typeof marshSource === 'object' ? marshSource : {});
    const sanitizedMarsh = {};
    Object.entries(rawMarsh || {}).forEach(([key, val]) => {
        const d = parseInt(val, 10);
        if ((d === 1 || d === 2) && !sanitizedWater[key] && !sanitizedLava[key]) sanitizedMarsh[key] = d;
    });

    gameState.waterTiles = sanitizedWater;
    gameState.lavaTiles = sanitizedLava;
    gameState.marshTiles = sanitizedMarsh;

    applyWaterTileHeights(heights, sanitizedWater);
    applyWaterTileHeights(heights, sanitizedLava);
    applyWaterTileHeights(heights, sanitizedMarsh);

    const protectedSpawnKeys = getProtectedSpawnCoordsSet(size);
    protectedSpawnKeys.forEach(k => {
        delete sanitizedWater[k];
        delete sanitizedLava[k];
        delete sanitizedMarsh[k];
        heights[k] = 0;
        if (gameState.liquidSheetHeights) delete gameState.liquidSheetHeights[k];
    });

    gameState.gridHeights = heights;
    generateTileSlants(heights, sanitizedWater);
    protectedSpawnKeys.forEach(k => {
        if (gameState.tileSlants) delete gameState.tileSlants[k];
    });
    if (typeof invalidateRenderTerrainCache === 'function') {
        invalidateRenderTerrainCache();
    }
    return heights;
}

function buildScatterLiquidTiles(size, excludedExtra = null) {
    const liquidMap = {};
    const excluded = getProtectedSpawnCoordsSet(size);
    if (excludedExtra) excludedExtra.forEach(k => excluded.add(k));
    const ratioByAmount = { sparse: 0.07, normal: 0.14, abundant: 0.24 };
    const ratio = ratioByAmount[gameState?.battleConfig?.liquidAmount] ?? 0.14;
    const targetCount = Math.max(2, Math.floor((size * size) * ratio));
    const candidates = getShuffledEligibleCoords(size, excluded).slice(0, targetCount);

    candidates.forEach(({ key }) => {
        liquidMap[key] = Math.random() < 0.6 ? 1 : 2;
    });
    return liquidMap;
}

function buildExperimentalWaterTiles(size, excludedExtra = null) { return buildScatterLiquidTiles(size, excludedExtra); }
function buildExperimentalLavaTiles(size, excludedExtra = null) { return buildScatterLiquidTiles(size, excludedExtra); }
function buildExperimentalMarshTiles(size, excludedExtra = null) { return buildScatterLiquidTiles(size, excludedExtra); }

function buildRiverBetweenSpawnPoints(size, riverThickness = 'medium', allowedLiquids = ['water']) {
    const riverMap = {};
    const protectedSpawns = getProtectedSpawnCoordsSet(size);
    const validPool = (Array.isArray(allowedLiquids) ? allowedLiquids : []).filter(l => ['water', 'lava', 'marsh'].includes(l));
    const liquidPool = validPool.length > 0 ? validPool : ['water'];
    const riverLiquidType = liquidPool[Math.floor(Math.random() * liquidPool.length)];

    const effectiveThickness = ((parseInt(size, 10) || 15) <= 9 && riverThickness === 'high')
        ? 'medium'
        : (['low', 'medium', 'high'].includes(riverThickness) ? riverThickness : 'medium');
    const halfSpan = effectiveThickness === 'low' ? 0 : (effectiveThickness === 'high' ? 2 : 1);

    const sp = getSpawnPointsForGridSize(size);
    const southPts = [...(sp?.playerFront || []), ...(sp?.playerBack || [])];
    const northPts = [...(sp?.enemyFront || []), ...(sp?.enemyBack || [])];
    const avgPt = (pts, fallbackX, fallbackY) => {
        if (!Array.isArray(pts) || pts.length === 0) return { x: fallbackX, y: fallbackY };
        return {
            x: pts.reduce((a, b) => a + b.x, 0) / pts.length,
            y: pts.reduce((a, b) => a + b.y, 0) / pts.length
        };
    };

    const southCenter = avgPt(southPts, Math.floor(size / 2), size - 1);
    const northCenter = avgPt(northPts, Math.floor(size / 2), 0);
    const midY = Math.round((southCenter.y + northCenter.y) / 2);

    const bandSet = new Set();
    let centerCoord = Math.round((southCenter.x + northCenter.x) / 2);

    for (let x = 0; x < size; x++) {
        if (x > 0 && Math.random() < 0.45) {
            const step = Math.floor(Math.random() * 3) - 1;
            centerCoord = Math.min(size - 2, Math.max(1, centerCoord + step));
        }
        for (let offset = -halfSpan; offset <= halfSpan; offset++) {
            const ty = centerCoord + offset;
            if (ty < 1 || ty > size - 2) continue;
            const key = `${x},${ty}`;
            if (protectedSpawns.has(key)) continue;
            riverMap[key] = Math.random() < 0.5 ? 1 : 2;
            bandSet.add(key);
        }
    }

    const crossingCount = size >= 13 ? 3 : 2;
    const candidateCols = [];
    for (let c = 1; c < size - 1; c++) candidateCols.push(c);
    for (let i = candidateCols.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [candidateCols[i], candidateCols[j]] = [candidateCols[j], candidateCols[i]];
    }
    const chosenCols = candidateCols.slice(0, Math.min(crossingCount, candidateCols.length));

    chosenCols.forEach((colX, idx) => {
        const crossingHalfWidth = idx === 0 ? 1 : 0;
        for (let dx = -crossingHalfWidth; dx <= crossingHalfWidth; dx++) {
            const cx = colX + dx;
            if (cx < 0 || cx >= size) continue;
            for (let y = 0; y < size; y++) {
                const k = `${cx},${y}`;
                if (protectedSpawns.has(k)) continue;
                if (riverMap[k] === 2) riverMap[k] = 1;
                if (!gameState.tileTextures) gameState.tileTextures = {};
                const isRiverMap = !gameState?.battleConfig?.useCustomTerrainSettings && gameState?.battleConfig?.selectedMap === 'river';
                if (!isRiverMap && (bandSet.has(k) || Math.abs(y - midY) <= halfSpan + 1)) {
                    gameState.tileTextures[k] = 'wood';
                    if (riverMap[k]) {
                        if (!gameState.bridgeTiles) gameState.bridgeTiles = {};
                        gameState.bridgeTiles[k] = bridge('wood', riverLiquidType);
                        delete riverMap[k];
                    }
                }
            }
        }
    });

    return { liquidType: riverLiquidType, tiles: riverMap };
}

function buildLakeInCenter(size, _liquidAmount = 'normal', allowedLiquids = ['water'], lakeSize = 'medium') {
    const lakeMap = {};
    const protectedSpawns = getProtectedSpawnCoordsSet(size);
    const validPool = (Array.isArray(allowedLiquids) ? allowedLiquids : []).filter(l => ['water', 'lava', 'marsh'].includes(l));
    const lakeLiquidType = validPool[0] || 'water';

    const cx = Math.floor(size / 2);
    const cy = Math.floor(size / 2);
    const maxAllowedRadius = Math.max(1, Math.floor((size - 3) / 2));
    const boardScale = size <= 7 ? 1 : (size <= 11 ? 2 : (size <= 15 ? 3 : 4));
    const sizeOffset = lakeSize === 'small' ? -1 : (lakeSize === 'large' ? 1 : 0);
    const outerRadius = Math.min(maxAllowedRadius, Math.max(1, boardScale + sizeOffset));
    const deepRadius = outerRadius >= 2 ? outerRadius - 1 : 0;

    const setLakeTile = (tx, ty, depthVal) => {
        if (tx < 0 || tx >= size || ty < 0 || ty >= size) return;
        const k = `${tx},${ty}`;
        if (protectedSpawns.has(k)) return;
        lakeMap[k] = depthVal;
    };

    setLakeTile(cx, cy, 2);
    if (deepRadius > 0) {
        for (let y = cy - deepRadius; y <= cy + deepRadius; y++) {
            for (let x = cx - deepRadius; x <= cx + deepRadius; x++) {
                const cheb = Math.max(Math.abs(x - cx), Math.abs(y - cy));
                const manh = Math.abs(x - cx) + Math.abs(y - cy);
                if (cheb <= deepRadius && manh <= deepRadius + 1) setLakeTile(x, y, 2);
            }
        }
    }

    for (let y = cy - outerRadius; y <= cy + outerRadius; y++) {
        for (let x = cx - outerRadius; x <= cx + outerRadius; x++) {
            const cheb = Math.max(Math.abs(x - cx), Math.abs(y - cy));
            const manh = Math.abs(x - cx) + Math.abs(y - cy);
            const k = `${x},${y}`;
            if (lakeMap[k] === 2) continue;
            if (cheb <= outerRadius && manh <= outerRadius + 1) setLakeTile(x, y, 1);
        }
    }

    return { liquidType: lakeLiquidType, tiles: lakeMap };
}

function buildStoneBridgeMapLayout(size) {
    const targetSize = Math.max(7, parseInt(size, 10) || 15);
    resetMapLayersOnState(gameState);

    for (let y = 0; y < targetSize; y++) {
        for (let x = 0; x < targetSize; x++) {
            const key = `${x},${y}`;
            gameState.gridHeights[key] = 0;
            gameState.tileTextures[key] = Math.random() < 0.08 ? 'dirt' : 'grass';
            gameState.tileSlants[key] = null;
        }
    }

    const protectedSpawns = getProtectedSpawnCoordsSet(targetSize);
    const mid = Math.floor(targetSize / 2);
    const riverHalfSpan = targetSize <= 9 ? 0 : 1;
    const roadWidth = targetSize >= 15 ? 3 : 2;
    const bridgeStartCol = Math.max(1, Math.min(targetSize - 1 - roadWidth, mid - Math.floor(roadWidth / 2)));
    const bridgeCols = new Set();
    for (let dx = 0; dx < roadWidth; dx++) bridgeCols.add(bridgeStartCol + dx);

    const riverCenterByX = new Array(targetSize).fill(mid);
    const minRiverY = Math.max(2 + riverHalfSpan, 2);
    const maxRiverY = Math.min(targetSize - 3 - riverHalfSpan, targetSize - 3);
    let curRiverY = mid;

    for (let x = bridgeStartCol - 1; x >= 0; x--) {
        if (Math.random() < 0.45) {
            curRiverY = Math.min(maxRiverY, Math.max(minRiverY, curRiverY + (Math.floor(Math.random() * 3) - 1)));
        }
        riverCenterByX[x] = curRiverY;
    }
    curRiverY = mid;
    for (let x = bridgeStartCol + roadWidth; x < targetSize; x++) {
        if (Math.random() < 0.45) {
            curRiverY = Math.min(maxRiverY, Math.max(minRiverY, curRiverY + (Math.floor(Math.random() * 3) - 1)));
        }
        riverCenterByX[x] = curRiverY;
    }

    const riverCellDepth = new Map();
    for (let x = 0; x < targetSize; x++) {
        const cy = riverCenterByX[x];
        for (let dy = -riverHalfSpan; dy <= riverHalfSpan; dy++) {
            const ry = cy + dy;
            if (ry < 2 || ry > targetSize - 3) continue;
            const key = `${x},${ry}`;
            if (protectedSpawns.has(key)) continue;
            riverCellDepth.set(key, (riverHalfSpan > 0 && Math.abs(dy) === riverHalfSpan) ? 1 : 2);
        }
    }

    const roadCells = new Set();
    for (let y = 0; y < targetSize; y++) {
        bridgeCols.forEach(rx => roadCells.add(`${rx},${y}`));
    }

    const bankDirs = [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]];
    const riverBankCells = new Set();
    for (let y = 0; y < targetSize; y++) {
        for (let x = 0; x < targetSize; x++) {
            const key = `${x},${y}`;
            if (riverCellDepth.has(key) || roadCells.has(key) || protectedSpawns.has(key)) continue;
            if (bankDirs.some(([dx, dy]) => riverCellDepth.has(`${x + dx},${y + dy}`))) {
                riverBankCells.add(key);
            }
        }
    }

    for (let y = 0; y < targetSize; y++) {
        for (let x = 0; x < targetSize; x++) {
            const key = `${x},${y}`;
            const hasRiver = riverCellDepth.has(key);
            const hasRoad = roadCells.has(key);

            if (hasRiver && hasRoad && !protectedSpawns.has(key)) {
                const bObj = bridge('stone_road', 'water');
                gameState.bridgeTiles[key] = bObj;
                gameState.tileTextures[key] = bObj.material;
                gameState.gridHeights[key] = bObj.deckTopZ;
            } else if (hasRiver) {
                const depth = riverCellDepth.get(key) || 2;
                gameState.waterTiles[key] = depth;
                gameState.liquidSheetHeights[key] = -2;
                gameState.gridHeights[key] = -2 - depth;
            } else if (hasRoad) {
                gameState.tileTextures[key] = 'stone_road';
                gameState.gridHeights[key] = 0;
            } else if (riverBankCells.has(key)) {
                gameState.tileTextures[key] = Math.random() < 0.55 ? 'sand' : 'dirt';
                gameState.gridHeights[key] = -1;
            }
        }
    }

    gameState.cachedLowestTileZ = getLowestAvailableTileZ(gameState.gridHeights);
    if (typeof invalidateRenderTerrainCache === 'function') invalidateRenderTerrainCache();
}

function buildPrairieVillageLayout(size) {
    const targetSize = Math.max(7, parseInt(size, 10) || 15);
    resetMapLayersOnState(gameState);

    for (let y = 0; y < targetSize; y++) {
        for (let x = 0; x < targetSize; x++) {
            const key = `${x},${y}`;
            gameState.gridHeights[key] = 0;
            gameState.tileTextures[key] = 'grass';
            gameState.tileSlants[key] = null;
        }
    }

    const protectedSpawns = getProtectedSpawnCoordsSet(targetSize);
    const spawnCfg = getSpawnPointsForGridSize(targetSize);
    const playerSpawnKeys = new Set([...(spawnCfg?.playerFront || []), ...(spawnCfg?.playerBack || [])].map(pt => `${pt.x},${pt.y}`));

    const midCol = Math.floor(targetSize / 2);
    const roadCols = new Set([midCol]);
    if (targetSize >= 11 && midCol + 1 < targetSize) roadCols.add(midCol + 1);

    for (let y = 0; y < targetSize; y++) {
        roadCols.forEach(rx => { gameState.tileTextures[`${rx},${y}`] = 'dirt_road'; });
    }

    const houseHeight = 4;
    const tryPlaceSimpleHouse = (startX, startY, widthW, heightH, frontFacing) => {
        if (startX < 0 || startY < 0 || startX + widthW > targetSize || startY + heightH > targetSize) return false;
        for (let ly = 0; ly < heightH; ly++) {
            for (let lx = 0; lx < widthW; lx++) {
                const gx = startX + lx;
                const gy = startY + ly;
                const key = `${gx},${gy}`;
                if (gy < 2 || gy > targetSize - 3) return false;
                if (playerSpawnKeys.has(key) || protectedSpawns.has(key) || roadCols.has(gx)) return false;
                if (gameState.tileWallpapers[key]) return false;
            }
        }

        const style = ((startX + startY) % 2 === 0) ? 'house_wood' : 'house_stone';
        const baseTex = style === 'house_stone' ? 'stone' : 'wood';

        for (let ly = 0; ly < heightH; ly++) {
            for (let lx = 0; lx < widthW; lx++) {
                const gx = startX + lx;
                const gy = startY + ly;
                const key = `${gx},${gy}`;
                gameState.gridHeights[key] = houseHeight;
                gameState.tileTextures[key] = baseTex;
                gameState.tileWallpapers[key] = { style, frontFacing, lx, ly, widthW, heightH, ridgeAxis: 'y' };
                gameState.tileSlants[key] = { dx: 0, dy: ly < heightH / 2 ? 1 : -1, style: 'slope' };
            }
        }
        return true;
    };

    const scaleRow = (rowAt15) => Math.max(2, Math.min(targetSize - 4, Math.round((rowAt15 / 14) * (targetSize - 1))));
    const westX = Math.max(1, midCol - 3);
    const eastX = Math.min(targetSize - 3, (roadCols.has(midCol + 1) ? midCol + 2 : midCol + 1));

    [
        { x: westX, y: scaleRow(3),  w: 2, h: 2, facing: 'E' },
        { x: eastX, y: scaleRow(4),  w: 2, h: 2, facing: 'W' },
        { x: westX, y: scaleRow(7),  w: 2, h: 2, facing: 'E' },
        { x: eastX, y: scaleRow(8),  w: 2, h: 2, facing: 'W' },
        { x: westX, y: scaleRow(11), w: 2, h: 2, facing: 'E' },
        { x: eastX, y: scaleRow(11), w: 2, h: 2, facing: 'W' }
    ].forEach(s => tryPlaceSimpleHouse(s.x, s.y, s.w, s.h, s.facing));

    gameState.cachedLowestTileZ = getLowestAvailableTileZ(gameState.gridHeights);
    if (typeof invalidateRenderTerrainCache === 'function') invalidateRenderTerrainCache();
}

function buildExperimentalHouseStructure(size) {
    if (!gameState.gridHeights) gameState.gridHeights = {};
    if (!gameState.tileTextures) gameState.tileTextures = {};
    if (!gameState.tileSlants) gameState.tileSlants = {};
    gameState.tileWallpapers = {};

    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) gameState.tileSlants[`${x},${y}`] = null;
    }

    const protectedSpawns = getProtectedSpawnCoordsSet(size);
    const reservedTiles = new Set(protectedSpawns);

    protectedSpawns.forEach(spKey => {
        const [sx, sy] = spKey.split(',').map(Number);
        for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
                const nx = sx + dx;
                const ny = sy + dy;
                if (nx >= 0 && nx < size && ny >= 0 && ny < size) reservedTiles.add(`${nx},${ny}`);
            }
        }
    });

    const placeHouseFootprint = (startX, startY, widthW, heightH, houseHeight, ridgeAxis = 'x', style = 'house_wood', frontFacing = 'S') => {
        for (let ly = 0; ly < heightH; ly++) {
            for (let lx = 0; lx < widthW; lx++) {
                const gx = startX + lx;
                const gy = startY + ly;
                if (gx < 0 || gx >= size || gy < 0 || gy >= size || reservedTiles.has(`${gx},${gy}`)) return false;
            }
        }

        for (let ly = -1; ly <= heightH; ly++) {
            for (let lx = -1; lx <= widthW; lx++) {
                const gx = startX + lx;
                const gy = startY + ly;
                if (gx >= 0 && gx < size && gy >= 0 && gy < size) reservedTiles.add(`${gx},${gy}`);
            }
        }

        const resolvedStyle = HOUSE_WALLPAPER_STYLES.includes(style) ? style : 'house_wood';
        const baseTex = (resolvedStyle === 'house_stone' || resolvedStyle === 'house_stone2') ? 'stone' : 'wood';

        for (let ly = 0; ly < heightH; ly++) {
            for (let lx = 0; lx < widthW; lx++) {
                const gx = startX + lx;
                const gy = startY + ly;
                const key = `${gx},${gy}`;

                if (gameState.waterTiles) delete gameState.waterTiles[key];
                if (gameState.lavaTiles) delete gameState.lavaTiles[key];
                if (gameState.marshTiles) delete gameState.marshTiles[key];
                if (gameState.columnTiles) delete gameState.columnTiles[key];
                if (gameState.obstacleTiles) delete gameState.obstacleTiles[key];
                if (gameState.bushTiles) delete gameState.bushTiles[key];

                gameState.gridHeights[key] = houseHeight;
                gameState.tileTextures[key] = baseTex;
                gameState.tileWallpapers[key] = { style: resolvedStyle, frontFacing, lx, ly, widthW, heightH, ridgeAxis };
                gameState.tileSlants[key] = ridgeAxis === 'y'
                    ? { dx: 0, dy: ly < heightH / 2 ? 1 : -1, style: 'slope' }
                    : { dx: lx < widthW / 2 ? 1 : -1, dy: 0, style: 'slope' };
            }
        }
        return true;
    };

    const houseFacings = ['S', 'E', 'N', 'W'];
    const centerStartX = Math.max(0, Math.min(size - 2, Math.floor((size - 2) / 2)));
    const centerStartY = Math.max(0, Math.min(size - 2, Math.floor((size - 2) / 2)));
    placeHouseFootprint(centerStartX, centerStartY, 2, 2, 5, 'x', 'house_stone2', 'S');

    const targetExtraHouses = size <= 9 ? 2 : (size <= 13 ? 4 : (size <= 17 ? 6 : 9));
    const candidateStarts = [];
    for (let y = 3; y <= size - 5; y++) {
        for (let x = 1; x <= size - 3; x++) candidateStarts.push({ x, y });
    }
    for (let i = candidateStarts.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [candidateStarts[i], candidateStarts[j]] = [candidateStarts[j], candidateStarts[i]];
    }

    let placedExtra = 0;
    for (let i = 0; i < candidateStarts.length && placedExtra < targetExtraHouses; i++) {
        const { x, y } = candidateStarts[i];
        const h = Math.random() < 0.65 ? 5 : 4;
        const axis = Math.random() < 0.5 ? 'x' : 'y';
        const style = HOUSE_WALLPAPER_STYLES[placedExtra % HOUSE_WALLPAPER_STYLES.length];
        const frontDir = houseFacings[(placedExtra + i) % houseFacings.length];
        if (placeHouseFootprint(x, y, 2, 2, h, axis, style, frontDir)) placedExtra++;
    }

    gameState.cachedLowestTileZ = getLowestAvailableTileZ(gameState.gridHeights);
    if (typeof invalidateRenderTerrainCache === 'function') invalidateRenderTerrainCache();
}

function buildBeachWaterTiles(size) {
    const waterMap = {};
    const protectedSpawns = getProtectedSpawnCoordsSet(size);
    const isWestShore = Math.random() < 0.5;
    const spawnCfg = getSpawnPointsForGridSize(size);
    const spawnMarginCols = typeof spawnCfg.colOffset === 'number'
        ? Math.max(1, spawnCfg.colOffset)
        : Math.max(1, Math.floor((size - 3) / 2));
    const maxShoreCols = Math.min(spawnMarginCols, Math.max(1, Math.floor(size * 0.42)));

    for (let y = 0; y < size; y++) {
        const waveOffset = Math.round((Math.sin(y * 0.75) + 1) * 0.5);
        const shoreDepthCols = Math.max(1, Math.min(maxShoreCols, maxShoreCols - waveOffset));
        for (let step = 0; step < shoreDepthCols; step++) {
            const x = isWestShore ? step : (size - 1 - step);
            if (x < 0 || x >= size) continue;
            const key = `${x},${y}`;
            if (protectedSpawns.has(key)) continue;
            waterMap[key] = (shoreDepthCols >= 2 && step < shoreDepthCols - 1 && size >= 9) ? 2 : 1;
        }
    }
    return waterMap;
}

function buildWetlandsWaterTiles(size) {
    const waterMap = {};
    const excluded = getProtectedSpawnCoordsSet(size);
    const candidates = getShuffledEligibleCoords(size, excluded);
    const targetTotal = Math.max(4, Math.floor((size * size) * 0.16));
    const maxPoolSize = 4;
    const cardinals = [[1, 0], [-1, 0], [0, 1], [0, -1]];

    const getConnectedWaterGroup = (startX, startY, mapObj) => {
        const visited = new Set([`${startX},${startY}`]);
        const queue = [{ x: startX, y: startY }];
        let head = 0;
        while (head < queue.length) {
            const cur = queue[head++];
            for (let i = 0; i < 4; i++) {
                const nx = cur.x + cardinals[i][0];
                const ny = cur.y + cardinals[i][1];
                const nk = `${nx},${ny}`;
                if (!visited.has(nk) && mapObj[nk] === 1) {
                    visited.add(nk);
                    queue.push({ x: nx, y: ny });
                }
            }
        }
        return visited;
    };

    const canPlaceShallowPoolTile = (tx, ty) => {
        if (tx < 0 || tx >= size || ty < 0 || ty >= size) return false;
        const k = `${tx},${ty}`;
        if (excluded.has(k) || waterMap[k]) return false;
        const merged = new Set([k]);
        for (let i = 0; i < 4; i++) {
            const nx = tx + cardinals[i][0];
            const ny = ty + cardinals[i][1];
            if (waterMap[`${nx},${ny}`] === 1) {
                getConnectedWaterGroup(nx, ny, waterMap).forEach(cellKey => merged.add(cellKey));
            }
        }
        return merged.size <= maxPoolSize;
    };

    for (let i = 0; i < candidates.length && Object.keys(waterMap).length < targetTotal; i++) {
        const seed = candidates[i];
        if (!canPlaceShallowPoolTile(seed.x, seed.y)) continue;
        waterMap[seed.key] = 1;
        const desiredCluster = Math.floor(Math.random() * 3) + 1;
        let frontier = [{ x: seed.x, y: seed.y }];

        for (let step = 1; step < desiredCluster && Object.keys(waterMap).length < targetTotal; step++) {
            const base = frontier[Math.floor(Math.random() * frontier.length)];
            const dirs = [...cardinals].sort(() => Math.random() - 0.5);
            for (const [dx, dy] of dirs) {
                const nx = base.x + dx;
                const ny = base.y + dy;
                if (canPlaceShallowPoolTile(nx, ny)) {
                    waterMap[`${nx},${ny}`] = 1;
                    frontier.push({ x: nx, y: ny });
                    break;
                }
            }
        }
    }
    return waterMap;
}

function buildExperimentalBushTiles(size, excludedExtra = null) {
    const bushMap = {};
    const selectedMap = gameState?.battleConfig?.selectedMap || '';
    const isWetlands = !gameState?.battleConfig?.useCustomTerrainSettings && selectedMap === 'wetlands';
    const isForestMap = !gameState?.battleConfig?.useCustomTerrainSettings && selectedMap === 'forest';
    if (!isWetlands && !isForestMap && !gameState?.battleConfig?.generateBushes) return bushMap;

    const excluded = getProtectedSpawnCoordsSet(size);
    if (excludedExtra) Object.keys(excludedExtra).forEach(k => excluded.add(k));
    if (gameState.columnTiles) Object.keys(gameState.columnTiles).forEach(k => excluded.add(k));
    if (gameState.obstacleTiles) Object.keys(gameState.obstacleTiles).forEach(k => excluded.add(k));
    if (gameState.waterTiles) Object.keys(gameState.waterTiles).forEach(k => { if (gameState.waterTiles[k]) excluded.add(k); });
    if (gameState.lavaTiles) Object.keys(gameState.lavaTiles).forEach(k => { if (gameState.lavaTiles[k]) excluded.add(k); });
    if (gameState.marshTiles) Object.keys(gameState.marshTiles).forEach(k => { if (gameState.marshTiles[k]) excluded.add(k); });

    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            if (isRoadTile(x, y)) excluded.add(`${x},${y}`);
        }
    }

    const bushDensity = isWetlands ? 0.24 : (isForestMap ? 0.03 : 0.10);
    const targetCount = isForestMap
        ? Math.max(1, Math.min(3, Math.floor((size * size) * bushDensity)))
        : Math.max(2, Math.floor((size * size) * bushDensity));
    const candidates = getShuffledEligibleCoords(size, excluded).slice(0, targetCount);

    candidates.forEach(({ x, y, key }) => {
        const h = Math.floor(Math.random() * 3) + 1;
        bushMap[key] = { height: h, tileTexture: getRegularTileTexture(x, y) };
    });
    return bushMap;
}

function buildExperimentalColumnTiles(size, excludedExtra = null) {
    const colMap = {};
    const excluded = getProtectedSpawnCoordsSet(size);
    if (excludedExtra) Object.keys(excludedExtra).forEach(k => excluded.add(k));
    const cfg = gameState?.battleConfig || {};
    const pool = [];
    if (cfg.generateColumns) pool.push({ type: 'column', visualTexture: 'square' });
    if (cfg.generateGreekColumns) pool.push({ type: 'column', visualTexture: 'greek_pillar' });
    if (cfg.generateTrees) pool.push({ type: 'tree', visualTexture: 'biome_tree' });
    if (pool.length === 0) return colMap;

    const minVis = OBSTACLE_TYPES.column.minVisualHeight ?? 3;
    const maxVis = OBSTACLE_TYPES.column.maxVisualHeight ?? 5;
    const isDesertMap = !cfg.useCustomTerrainSettings && cfg.selectedMap === 'desert';
    const obstacleDensity = isDesertMap ? 0.025 : 0.08;
    const targetCount = isDesertMap
        ? Math.max(1, Math.min(4, Math.floor((size * size) * obstacleDensity)))
        : Math.max(2, Math.floor((size * size) * obstacleDensity));
    const candidates = getShuffledEligibleCoords(size, excluded).slice(0, targetCount);

    candidates.forEach(({ x, y, key }) => {
        const onRoad = isRoadTile(x, y);
        const allowedPool = onRoad ? pool.filter(p => p.type !== 'tree') : pool;
        if (allowedPool.length === 0) return;
        const visH = Math.floor(Math.random() * (maxVis - minVis + 1)) + minVis;
        const chosen = allowedPool[Math.floor(Math.random() * allowedPool.length)];
        const resolvedTex = chosen.visualTexture === 'biome_tree' ? resolveBiomeTreeVisualTexture(x, y) : chosen.visualTexture;
        colMap[key] = { type: chosen.type, visualHeight: visH, visualTexture: resolvedTex };
    });
    return colMap;
}

function buildForestObstacleTiles(size, excludedExtra = null) {
    const forestMap = {};
    const excluded = getProtectedSpawnCoordsSet(size);
    if (excludedExtra) Object.keys(excludedExtra).forEach(k => excluded.add(k));

    const minVis = OBSTACLE_TYPES.column.minVisualHeight ?? 3;
    const maxVis = OBSTACLE_TYPES.column.maxVisualHeight ?? 5;
    const sp = getSpawnPointsForGridSize(size);
    const southPts = [...(sp?.playerFront || []), ...(sp?.playerBack || [])];
    const northPts = [...(sp?.enemyFront || []), ...(sp?.enemyBack || [])];

    const isTileWalkable = (x, y, mapObj) => {
        if (x < 0 || x >= size || y < 0 || y >= size) return false;
        const k = `${x},${y}`;
        if (mapObj[k]) return false;
        if (getWaterTileDepth(x, y) >= 2 || getLavaTileDepth(x, y) >= 2 || getMarshTileDepth(x, y) >= 2) return false;
        return true;
    };

    const hasWalkablePathBetweenSpawns = (mapObj) => {
        if (southPts.length === 0 || northPts.length === 0) return true;
        const goalSet = new Set(northPts.map(p => `${p.x},${p.y}`));
        const visited = new Set();
        const queue = [];
        southPts.forEach(pt => {
            const k = `${pt.x},${pt.y}`;
            if (!visited.has(k) && isTileWalkable(pt.x, pt.y, mapObj)) {
                visited.add(k);
                queue.push({ x: pt.x, y: pt.y });
            }
        });
        const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
        let head = 0;
        while (head < queue.length) {
            const cur = queue[head++];
            if (goalSet.has(`${cur.x},${cur.y}`)) return true;
            for (let i = 0; i < 4; i++) {
                const nx = cur.x + dirs[i][0];
                const ny = cur.y + dirs[i][1];
                const nk = `${nx},${ny}`;
                if (!visited.has(nk) && isTileWalkable(nx, ny, mapObj)) {
                    visited.add(nk);
                    queue.push({ x: nx, y: ny });
                }
            }
        }
        return false;
    };

    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            if (isRoadTile(x, y)) excluded.add(`${x},${y}`);
        }
    }

    const candidates = getShuffledEligibleCoords(size, excluded);
    const targetTreeCount = Math.max(4, Math.floor(candidates.length * 0.52));

    for (let i = 0; i < candidates.length && Object.keys(forestMap).length < targetTreeCount; i++) {
        const { x, y, key } = candidates[i];
        if (isRoadTile(x, y)) continue;
        const visH = Math.floor(Math.random() * (maxVis - minVis + 1)) + minVis;
        forestMap[key] = { type: 'tree', visualHeight: visH, visualTexture: resolveBiomeTreeVisualTexture(x, y) };
    }

    const requiredPaths = size <= 9 ? 1 : (size <= 15 ? 2 : 3);
    const laneBaseCols = [Math.floor(size * 0.25), Math.floor(size * 0.5), Math.floor(size * 0.75)];

    for (let pIdx = 0; pIdx < requiredPaths; pIdx++) {
        const startPt = southPts[pIdx % Math.max(1, southPts.length)] || { x: Math.floor(size / 2), y: size - 1 };
        const endPt = northPts[pIdx % Math.max(1, northPts.length)] || { x: Math.floor(size / 2), y: 0 };
        let curX = Math.max(0, Math.min(size - 1, laneBaseCols[pIdx % laneBaseCols.length] ?? startPt.x));
        let curY = startPt.y;

        const clearCorridorTile = (cx, cy) => {
            if (cx < 0 || cx >= size || cy < 0 || cy >= size) return;
            const ck = `${cx},${cy}`;
            delete forestMap[ck];
            if (parseInt(gameState.waterTiles?.[ck], 10) >= 2) gameState.waterTiles[ck] = 1;
            if (parseInt(gameState.lavaTiles?.[ck], 10) >= 2) gameState.lavaTiles[ck] = 1;
            if (parseInt(gameState.marshTiles?.[ck], 10) >= 2) gameState.marshTiles[ck] = 1;
        };

        clearCorridorTile(startPt.x, startPt.y);
        clearCorridorTile(curX, curY);

        while (curY !== endPt.y) {
            curY += curY > endPt.y ? -1 : 1;
            clearCorridorTile(curX, curY);
            if (Math.random() < 0.45) {
                const shiftX = Math.max(0, Math.min(size - 1, curX + (Math.random() < 0.5 ? -1 : 1)));
                if (!excluded.has(`${shiftX},${curY}`)) {
                    curX = shiftX;
                    clearCorridorTile(curX, curY);
                }
            }
        }
        while (curX !== endPt.x) {
            curX += curX < endPt.x ? 1 : -1;
            clearCorridorTile(curX, curY);
        }
        clearCorridorTile(endPt.x, endPt.y);
    }

    let guard = 0;
    while (!hasWalkablePathBetweenSpawns(forestMap) && guard < size * size) {
        guard++;
        const keys = Object.keys(forestMap);
        if (keys.length === 0) break;
        delete forestMap[keys[Math.floor(Math.random() * keys.length)]];
    }

    return forestMap;
}

// --- 9. High-Level Battlefield Terrain Builder (Used by Game & Map Editor) ---
function generateBattlefieldTerrain(cfg = gameState.battleConfig || {}) {
    const selectedGridSize = VALID_GRID_SIZES.includes(parseInt(cfg.gridSize, 10))
        ? parseInt(cfg.gridSize, 10)
        : 15;
    if (typeof GRID_SIZE !== 'undefined') GRID_SIZE = selectedGridSize;

    const protectedSpawns = getProtectedSpawnCoordsSet(selectedGridSize);
    resetMapLayersOnState(gameState);

    const useCustomOverride = Boolean(cfg.useCustomTerrainSettings);
    const selectedMapId = (cfg.selectedMap && BATTLE_MAPS[cfg.selectedMap]) ? cfg.selectedMap : 'grasslands';

    if (!useCustomOverride && typeof applyMapDefaultSettings === 'function') {
        applyMapDefaultSettings(selectedMapId);
        cfg.randomizeTerrainHeight = false;
        cfg.generateSlants = false;
        cfg.generateStairs = false;
    }

    const isWetlandsMap = !useCustomOverride && selectedMapId === 'wetlands';
    const isForestMap = !useCustomOverride && selectedMapId === 'forest';
    const isWoodsRoadMap = !useCustomOverride && selectedMapId === 'woods_road';
    const isWoodsCrossroadsMap = !useCustomOverride && selectedMapId === 'woods_crossroads';
    const isPrairieLakeMap = !useCustomOverride && selectedMapId === 'lake';
    const isOasisMap = !useCustomOverride && selectedMapId === 'oasis';
    const isBeachMap = !useCustomOverride && selectedMapId === 'beach';

    generateRegularTileTextures(Boolean(cfg.randomizeTileTexture));

    const activeLiquidsEnabled = cfg.liquidsEnabled !== undefined
        ? Boolean(cfg.liquidsEnabled)
        : Boolean(cfg.generateWater || cfg.generateLava || cfg.generateMarsh);
    const activeLiquidList = Array.isArray(cfg.selectedLiquids)
        ? cfg.selectedLiquids
        : [
            ...(cfg.generateWater ? ['water'] : []),
            ...(cfg.generateLava ? ['lava'] : []),
            ...(cfg.generateMarsh ? ['marsh'] : [])
        ];

    const activeLiquidType = activeLiquidList[0] || 'water';
    const chosenStructure = activeLiquidsEnabled ? (cfg.liquidStructure || (cfg.generateRivers ? 'river' : 'none')) : 'none';
    const effectiveLakeSize = (isPrairieLakeMap || isOasisMap) && selectedGridSize <= 9
        ? 'small'
        : (cfg.lakeSize || 'medium');

    const structureSpec = chosenStructure === 'river'
        ? buildRiverBetweenSpawnPoints(selectedGridSize, cfg.riverThickness || 'medium', [activeLiquidType])
        : (chosenStructure === 'lake'
            ? buildLakeInCenter(selectedGridSize, cfg.liquidAmount || 'normal', [activeLiquidType], effectiveLakeSize)
            : null);

    const structLiquidType = structureSpec?.liquidType || activeLiquidType;
    const structTilesByType = {
        water: structLiquidType === 'water' ? (structureSpec?.tiles || null) : null,
        lava:  structLiquidType === 'lava'  ? (structureSpec?.tiles || null) : null,
        marsh: structLiquidType === 'marsh' ? (structureSpec?.tiles || null) : null
    };

    const useScatterPools = Boolean(activeLiquidsEnabled && !structureSpec);

    const baseWater = isWetlandsMap
        ? buildWetlandsWaterTiles(selectedGridSize)
        : (isBeachMap
            ? buildBeachWaterTiles(selectedGridSize)
            : ((useScatterPools && activeLiquidType === 'water') ? buildScatterLiquidTiles(selectedGridSize) : null));
    const autoWater = (structTilesByType.water || baseWater)
        ? { ...(baseWater || {}), ...(structTilesByType.water || {}) }
        : null;
    const waterCoords = new Set([...protectedSpawns, ...Object.keys(autoWater || {})]);

    const baseLava = (!isWetlandsMap && useScatterPools && activeLiquidType === 'lava')
        ? buildScatterLiquidTiles(selectedGridSize, waterCoords)
        : null;
    const autoLava = (!isWetlandsMap && (structTilesByType.lava || baseLava))
        ? { ...(baseLava || {}), ...(structTilesByType.lava || {}) }
        : null;
    const lavaAndWaterCoords = new Set([...waterCoords, ...Object.keys(autoLava || {})]);

    const baseMarsh = (!isWetlandsMap && useScatterPools && activeLiquidType === 'marsh')
        ? buildScatterLiquidTiles(selectedGridSize, lavaAndWaterCoords)
        : null;
    const autoMarsh = (!isWetlandsMap && (structTilesByType.marsh || baseMarsh))
        ? { ...(baseMarsh || {}), ...(structTilesByType.marsh || {}) }
        : null;

    generateGridHeights(Boolean(cfg.randomizeTerrainHeight), autoWater, autoLava, autoMarsh);

    if (isWetlandsMap && gameState.tileTextures) {
        Object.keys(gameState.tileTextures).forEach(k => {
            gameState.tileTextures[k] = Math.random() < 0.22 ? 'dirt' : 'grass';
        });
    } else if (isForestMap && gameState.tileTextures) {
        Object.keys(gameState.tileTextures).forEach(k => {
            gameState.tileTextures[k] = Math.random() < 0.08 ? 'dirt' : 'grass';
        });
    }

    if (!useCustomOverride && selectedMapId === 'grasslands') {
        resetMapLayersOnState(gameState);
        for (let y = 0; y < selectedGridSize; y++) {
            for (let x = 0; x < selectedGridSize; x++) {
                const key = `${x},${y}`;
                gameState.gridHeights[key] = 0;
                gameState.tileTextures[key] = Math.random() < 0.08 ? 'dirt' : 'grass';
                gameState.tileSlants[key] = null;
            }
        }
        gameState.cachedLowestTileZ = 0;
    }

    if (!useCustomOverride && selectedMapId === 'river' && gameState.tileTextures) {
        Object.keys(gameState.tileTextures).forEach(k => {
            const isLiq = gameState.waterTiles?.[k] || gameState.lavaTiles?.[k] || gameState.marshTiles?.[k];
            if (!isLiq) gameState.tileTextures[k] = Math.random() < 0.25 ? 'dirt' : 'grass';
        });

        const riverKeys = Object.keys(gameState.waterTiles || {});
        const bankNeighborOffsets = [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]];

        riverKeys.forEach(wKey => {
            const depth = Math.max(1, Number(gameState.waterTiles[wKey]) || 1);
            gameState.liquidSheetHeights[wKey] = -2;
            gameState.gridHeights[wKey] = -2 - depth;
        });

        riverKeys.forEach(wKey => {
            const [wx, wy] = wKey.split(',').map(Number);
            bankNeighborOffsets.forEach(([dx, dy]) => {
                const bx = wx + dx;
                const by = wy + dy;
                if (bx < 0 || bx >= selectedGridSize || by < 0 || by >= selectedGridSize) return;
                const bKey = `${bx},${by}`;
                if (gameState.waterTiles[bKey] || protectedSpawns.has(bKey) || isBridgeTile(bx, by)) return;
                if (isRoadTileTexture(gameState.tileTextures[bKey])) return;
                gameState.tileTextures[bKey] = Math.random() < 0.55 ? 'sand' : 'dirt';
                gameState.gridHeights[bKey] = -1;
            });
        });

        gameState.cachedLowestTileZ = getLowestAvailableTileZ(gameState.gridHeights);
    }

    const isStoneBridgeMap = !useCustomOverride && selectedMapId === 'stone_bridge';
    if (isStoneBridgeMap) buildStoneBridgeMapLayout(selectedGridSize);

    const isVillagePrairiesMap = !useCustomOverride && selectedMapId === 'village_prairies';
    if (isVillagePrairiesMap) buildPrairieVillageLayout(selectedGridSize);

    if (!useCustomOverride && selectedMapId === 'moon') {
        resetMapLayersOnState(gameState);
        for (let y = 0; y < selectedGridSize; y++) {
            for (let x = 0; x < selectedGridSize; x++) {
                const key = `${x},${y}`;
                gameState.gridHeights[key] = 0;
                gameState.tileTextures[key] = Math.random() < 0.25 ? 'ruined_road' : 'stone';
                gameState.tileSlants[key] = null;
            }
        }
        const craterCount = Math.max(2, Math.floor(selectedGridSize / 4));
        for (let c = 0; c < craterCount; c++) {
            const cx = 2 + Math.floor(Math.random() * Math.max(1, selectedGridSize - 4));
            const cy = 2 + Math.floor(Math.random() * Math.max(1, selectedGridSize - 4));
            const rad = selectedGridSize >= 13 ? 2 : 1;
            for (let dy = -rad; dy <= rad; dy++) {
                for (let dx = -rad; dx <= rad; dx++) {
                    const tx = cx + dx;
                    const ty = cy + dy;
                    const key = `${tx},${ty}`;
                    if (tx < 0 || tx >= selectedGridSize || ty < 0 || ty >= selectedGridSize || protectedSpawns.has(key)) continue;
                    const dist = Math.abs(dx) + Math.abs(dy);
                    if (dist <= rad) {
                        gameState.gridHeights[key] = (dist === 0 && rad > 1) ? -2 : -1;
                        gameState.tileTextures[key] = 'stone';
                    }
                }
            }
        }
        gameState.cachedLowestTileZ = getLowestAvailableTileZ(gameState.gridHeights);
    }

    if (!useCustomOverride && selectedMapId === 'house_experimental') {
        buildExperimentalHouseStructure(selectedGridSize);
    }

    if (!isVillagePrairiesMap && !isStoneBridgeMap && (cfg.generateRoads || isWoodsRoadMap || isWoodsCrossroadsMap)) {
        generateRoadTiles(
            selectedGridSize,
            (isWoodsRoadMap || isWoodsCrossroadsMap) ? 'dirt_road' : (cfg.roadType || 'dirt_road'),
            isWoodsCrossroadsMap
        );
    }

    const allLiquidsForObstacles = {
        ...(gameState.waterTiles || {}),
        ...(gameState.lavaTiles || {}),
        ...(gameState.marshTiles || {})
    };
    const anyObstacleEnabled = Boolean(cfg.generateColumns || cfg.generateGreekColumns || cfg.generateTrees);
    const buildOasisPalmTiles = (size, waterMapObj) => {
        const palmMap = {};
        const excluded = getProtectedSpawnCoordsSet(size);
        Object.keys(waterMapObj || {}).forEach(k => excluded.add(k));
        const minVis = OBSTACLE_TYPES.column.minVisualHeight ?? 3;
        const maxVis = OBSTACLE_TYPES.column.maxVisualHeight ?? 5;
        const ringCandidates = [];

        Object.keys(waterMapObj || {}).forEach(wk => {
            const [wx, wy] = wk.split(',').map(Number);
            for (let dy = -2; dy <= 2; dy++) {
                for (let dx = -2; dx <= 2; dx++) {
                    const dist = Math.abs(dx) + Math.abs(dy);
                    if (dist < 1 || dist > 2) continue;
                    const nx = wx + dx;
                    const ny = wy + dy;
                    if (nx < 0 || nx >= size || ny < 0 || ny >= size) continue;
                    const nk = `${nx},${ny}`;
                    if (excluded.has(nk) || ringCandidates.some(c => c.key === nk)) continue;
                    ringCandidates.push({ x: nx, y: ny, key: nk });
                }
            }
        });

        ringCandidates.sort(() => Math.random() - 0.5);
        const maxPalms = Math.max(3, Math.min(ringCandidates.length, Math.floor(size * 0.7)));
        ringCandidates.slice(0, maxPalms).forEach(({ key }) => {
            const visH = Math.floor(Math.random() * (maxVis - minVis + 1)) + minVis;
            palmMap[key] = { type: 'tree', visualHeight: visH, visualTexture: 'palm_tree' };
        });
        return palmMap;
    };

    const isForestStructure = cfg.obstacleStructure === 'forest';
    gameState.columnTiles = isForestStructure
        ? buildForestObstacleTiles(selectedGridSize, allLiquidsForObstacles)
        : (isOasisMap
            ? buildOasisPalmTiles(selectedGridSize, gameState.waterTiles)
            : (anyObstacleEnabled ? buildExperimentalColumnTiles(selectedGridSize, allLiquidsForObstacles) : {}));

    gameState.obstacleTiles = {};
    Object.entries(gameState.columnTiles).forEach(([k, colData]) => {
        const [kx, ky] = k.split(',').map(Number);
        const obsType = typeof colData === 'object' && colData.type ? colData.type : 'column';
        const visH = typeof colData === 'object' ? (colData.visualHeight ?? 4) : colData;
        const visTex = typeof colData === 'object'
            ? (colData.visualTexture || (obsType === 'tree' ? resolveBiomeTreeVisualTexture(kx, ky) : 'square'))
            : 'square';
        gameState.obstacleTiles[k] = { type: obsType, visualHeight: visH, visualTexture: visTex };
    });

    if (cfg.skyIslandLayout) {
        const zones = generateCardinalSpawnZones(selectedGridSize);
        const activeSides = getActiveSpawnSides(cfg);
        const isMultiCardinal = activeSides.includes('east') || activeSides.includes('west');
        const mid = Math.floor(selectedGridSize / 2);
        const chasmHalf = selectedGridSize <= 9 ? 1 : 2;
        const skyBridgeMat = Math.random() < 0.5 ? 'wood' : 'stone_road';

        for (let y = 0; y < selectedGridSize; y++) {
            for (let x = 0; x < selectedGridSize; x++) {
                gameState.emptyTiles[`${x},${y}`] = true;
                gameState.gridHeights[`${x},${y}`] = 0;
            }
        }

        const carveIslandCell = (x, y) => {
            if (x < 0 || x >= selectedGridSize || y < 0 || y >= selectedGridSize) return;
            const k = `${x},${y}`;
            delete gameState.emptyTiles[k];
            gameState.tileTextures[k] = Math.random() < 0.14 ? 'dirt' : 'grass';
        };

        const placeSpanBridge = (colX, yStart, yEnd, width = 1) => {
            const yMin = Math.max(0, Math.min(yStart, yEnd));
            const yMax = Math.min(selectedGridSize - 1, Math.max(yStart, yEnd));
            for (let w = 0; w < width; w++) {
                const bx = Math.min(selectedGridSize - 1, Math.max(0, colX + w));
                for (let by = yMin; by <= yMax; by++) {
                    const k = `${bx},${by}`;
                    delete gameState.emptyTiles[k];
                    gameState.bridgeTiles[k] = bridge(skyBridgeMat, 'empty');
                }
            }
        };

        const placeHorizBridge = (rowY, xStart, xEnd, width = 1) => {
            const xMin = Math.max(0, Math.min(xStart, xEnd));
            const xMax = Math.min(selectedGridSize - 1, Math.max(xStart, xEnd));
            for (let w = 0; w < width; w++) {
                const by = Math.min(selectedGridSize - 1, Math.max(0, rowY + w));
                for (let bx = xMin; bx <= xMax; bx++) {
                    const k = `${bx},${by}`;
                    delete gameState.emptyTiles[k];
                    gameState.bridgeTiles[k] = bridge(skyBridgeMat, 'empty');
                }
            }
        };

        if (!isMultiCardinal) {
            const northEdgeBase = Math.max(2, mid - chasmHalf);
            const southEdgeBase = Math.min(selectedGridSize - 3, mid + chasmHalf);
            for (let x = 0; x < selectedGridSize; x++) {
                const distFromCenter = Math.abs(x - mid);
                const edgeTaper = Math.floor(distFromCenter / 4);
                const wave = Math.round(Math.sin(x * 0.85) * 0.6);
                const northMaxY = Math.max(2, Math.min(mid - 1, northEdgeBase - edgeTaper + wave));
                const southMinY = Math.min(selectedGridSize - 3, Math.max(mid + 1, southEdgeBase + edgeTaper - wave));
                for (let y = 0; y <= northMaxY; y++) carveIslandCell(x, y);
                for (let y = southMinY; y < selectedGridSize; y++) carveIslandCell(x, y);
            }

            ['north', 'south'].forEach(sideKey => {
                (zones.sides[sideKey]?.all || []).forEach(pt => {
                    for (let dy = -1; dy <= 1; dy++) {
                        for (let dx = -1; dx <= 1; dx++) carveIslandCell(pt.x + dx, pt.y + dy);
                    }
                });
            });

            const useTwinBridges = selectedGridSize >= 11 && Math.random() < 0.6;
            const bridgeCols = useTwinBridges
                ? [Math.max(2, mid - 3), Math.min(selectedGridSize - 3, mid + 2)]
                : [mid];
            const bridgeWidth = (!useTwinBridges && selectedGridSize >= 13) ? 2 : 1;

            bridgeCols.forEach(bCol => {
                let topAnchorY = mid - 1;
                while (topAnchorY > 0 && isEmptyTile(bCol, topAnchorY)) topAnchorY--;
                let botAnchorY = mid + 1;
                while (botAnchorY < selectedGridSize - 1 && isEmptyTile(bCol, botAnchorY)) botAnchorY++;
                placeSpanBridge(bCol, topAnchorY + 1, botAnchorY - 1, bridgeWidth);
            });
        } else {
            const islandRadius = Math.max(2, Math.floor(selectedGridSize * 0.22));
            const hubRadius = selectedGridSize <= 9 ? 1 : 2;
            for (let dy = -hubRadius; dy <= hubRadius; dy++) {
                for (let dx = -hubRadius; dx <= hubRadius; dx++) {
                    if (Math.abs(dx) + Math.abs(dy) <= hubRadius + 1) carveIslandCell(mid + dx, mid + dy);
                }
            }
            activeSides.forEach(sideKey => {
                const sidePts = zones.sides[sideKey]?.all || [];
                if (sidePts.length === 0) return;
                const cx = Math.round(sidePts.reduce((s, p) => s + p.x, 0) / sidePts.length);
                const cy = Math.round(sidePts.reduce((s, p) => s + p.y, 0) / sidePts.length);
                for (let dy = -islandRadius; dy <= islandRadius; dy++) {
                    for (let dx = -islandRadius; dx <= islandRadius; dx++) {
                        if (Math.abs(dx) + Math.abs(dy) <= islandRadius + 1) carveIslandCell(cx + dx, cy + dy);
                    }
                }
                sidePts.forEach(pt => {
                    for (let dy = -1; dy <= 1; dy++) {
                        for (let dx = -1; dx <= 1; dx++) carveIslandCell(pt.x + dx, pt.y + dy);
                    }
                });
                if (sideKey === 'north') placeSpanBridge(mid, cy + islandRadius, mid - hubRadius, 1);
                if (sideKey === 'south') placeSpanBridge(mid, mid + hubRadius, cy - islandRadius, 1);
                if (sideKey === 'west')  placeHorizBridge(mid, cx + islandRadius, mid - hubRadius, 1);
                if (sideKey === 'east')  placeHorizBridge(mid, mid + hubRadius, cx - islandRadius, 1);
            });
        }
        protectedSpawns.forEach(key => { delete gameState.emptyTiles[key]; });
    } else if (cfg.generateEmptyHoles || selectedMapId === 'airship') {
        const mid = Math.floor(selectedGridSize / 2);
        const maxBowTaper = Math.max(1, Math.floor(selectedGridSize * 0.24));
        for (let y = 0; y < selectedGridSize; y++) {
            const distFromMidY = Math.abs(y - mid);
            const bowRatio = mid > 0 ? Math.max(0, (distFromMidY - Math.floor(selectedGridSize * 0.22)) / Math.max(1, mid - Math.floor(selectedGridSize * 0.22))) : 0;
            const sideVoidCols = Math.floor(bowRatio * maxBowTaper);
            for (let x = 0; x < selectedGridSize; x++) {
                const k = `${x},${y}`;
                if (protectedSpawns.has(k)) continue;
                if (x < sideVoidCols || x >= selectedGridSize - sideVoidCols) {
                    gameState.emptyTiles[k] = true;
                    gameState.gridHeights[k] = 0;
                }
            }
        }
        const holeCount = Math.max(5, Math.floor(selectedGridSize * 0.85));
        const candidates = getShuffledEligibleCoords(selectedGridSize, protectedSpawns);
        let placedHoles = 0;
        for (let i = 0; i < candidates.length && placedHoles < holeCount; i++) {
            const { x: hx, y: hy, key: hKey } = candidates[i];
            if (gameState.emptyTiles[hKey] || gameState.obstacleTiles[hKey] || gameState.waterTiles?.[hKey] || gameState.lavaTiles?.[hKey] || gameState.marshTiles?.[hKey] || isRoadTile(hx, hy)) continue;
            if (placedHoles % 4 === 0 && hx > 1 && hx < selectedGridSize - 2 && hy > 1 && hy < selectedGridSize - 2) {
                gameState.bridgeTiles[hKey] = bridge('wood', 'empty');
            } else {
                gameState.emptyTiles[hKey] = true;
            }
            gameState.gridHeights[hKey] = 0;
            placedHoles++;
        }
    }

    ensureSpawnPathsToCenterAndStructure(selectedGridSize, getActiveSpawnSides(cfg));

    const blockedForBushes = new Set([
        ...(gameState.emptyTiles ? Object.keys(gameState.emptyTiles) : []),
        ...(gameState.columnTiles ? Object.keys(gameState.columnTiles) : []),
        ...(gameState.obstacleTiles ? Object.keys(gameState.obstacleTiles) : []),
        ...Object.keys(allLiquidsForObstacles)
    ]);
    gameState.bushTiles = buildExperimentalBushTiles(selectedGridSize, blockedForBushes);

    if (typeof invalidateRenderTerrainCache === 'function') {
        invalidateRenderTerrainCache();
    }
    return gameState;
}