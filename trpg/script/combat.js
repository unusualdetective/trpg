// =========================================================================
// === COMBAT ENGINE, TURN QUEUE, TARGETING, DAMAGE & STATUS RESOLUTION  ===
// === Path: ./trpg/script/combat.js                                     ===
// =========================================================================

// --- 1. Core Battle Unit Queries & Team Helpers ---
const ROUND_TRACKER_ID = 'round_tracker';
const UNIT_HEIGHT = 2; // Bottom half: +0 to +1 above ground; Top half: +1 to +2 above ground
const FACING_VECTORS = {
    N: { dx: 0, dy: -1, label: 'North' },
    S: { dx: 0, dy: 1,  label: 'South' },
    E: { dx: 1, dy: 0,  label: 'East' },
    W: { dx: -1, dy: 0, label: 'West' }
};

function isRoundTrackerUnit(unit) {
    return Boolean(unit && (unit.isRoundTracker || unit.id === ROUND_TRACKER_ID));
}

function getSouthTeamUnits() {
    if (gameState.isAiVsAiBattle && Array.isArray(gameState.southAiUnits)) {
        return gameState.southAiUnits.filter(u => isUnitInBattle(u));
    }
    return (gameState.roster || []).filter(c => c && c.isDeployed && isUnitInBattle(c));
}

function getBattleUnits({ side = 'all', includeKO = true, includeRemoved = false } = {}) {
    const south = side === 'north' ? [] : getSouthTeamUnits();
    const north = side === 'south' ? [] : (gameState.enemies || []);
    return [...south, ...north].filter(u => {
        if (!u) return false;
        if (!includeRemoved && !isUnitInBattle(u)) return false;
        if (!includeKO && isUnitUnconscious(u)) return false;
        return true;
    });
}

function getAllLivingBattleUnits(_attacker = null) {
    return getBattleUnits({ side: 'all', includeKO: false, includeRemoved: false });
}

function getAllBattleUnitsIncludingKO() {
    return getBattleUnits({ side: 'all', includeKO: true, includeRemoved: false });
}

function getUnitAt(x, y, { side = 'all', includeKO = false, includeRemoved = false } = {}) {
    return getBattleUnits({ side, includeKO, includeRemoved }).find(u => u.x === x && u.y === y) || null;
}

function buildLivingUnitCoordMap(includeKO = false) {
    const map = new Map();
    const units = includeKO ? getAllBattleUnitsIncludingKO() : getAllLivingBattleUnits();
    for (let i = 0; i < units.length; i++) {
        const u = units[i];
        if (u) map.set(`${u.x},${u.y}`, u);
    }
    return map;
}

function isSameTeamUnit(unitA, unitB) {
    if (!unitA || !unitB) return false;
    return (unitA.faction === 'enemy') === (unitB.faction === 'enemy');
}

function areUnitsTeammates(unitA, unitB) {
    if (!unitA || !unitB) return false;
    if (unitA.id === unitB.id) return true;
    const rawSameTeam = (unitA.faction === 'enemy') === (unitB.faction === 'enemy');
    return isUnitCharmed(unitA) ? !rawSameTeam : rawSameTeam;
}

function getUnitZ(unit) {
    if (!unit) return UNIT_HEIGHT;
    const groundZ = typeof getTileGroundZ === 'function' ? getTileGroundZ(unit.x ?? 0, unit.y ?? 0) : 0;
    if (typeof unit.z === 'number' && !Number.isNaN(unit.z)) {
        return clampZCoord(unit.z);
    }
    return clampZCoord(groundZ + UNIT_HEIGHT);
}

function syncUnitZ(unit) {
    if (!unit) return UNIT_HEIGHT;
    const groundZ = typeof getTileGroundZ === 'function' ? getTileGroundZ(unit.x ?? 0, unit.y ?? 0) : 0;
    unit.z = clampZCoord(groundZ + UNIT_HEIGHT);
    return unit.z;
}

function getTargetHpFractionText(target) {
    if (!target) return '0/0';
    const st = typeof computeCharacterStats === 'function' ? computeCharacterStats(target) : {};
    const isAi = target.faction === 'enemy' || target.faction === 'south_ai';
    const maxHp = Math.max(1, isAi ? (target.hpMax || st.hp || 1) : (st.hp || target.hpMax || 1));
    const curHp = Math.max(0, typeof target.hpCurrent === 'number' ? target.hpCurrent : maxHp);
    return `${curHp}/${maxHp}`;
}

function getStepDirection(fromX, fromY, toX, toY, fallbackDir = 'S') {
    const dx = toX - fromX;
    const dy = toY - fromY;
    if (dx === 0 && dy === 0) return fallbackDir;
    return Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 'E' : 'W') : (dy > 0 ? 'S' : 'N');
}

function faceUnitTowardTile(unit, targetX, targetY) {
    if (!unit) return;
    unit.facing = getStepDirection(unit.x, unit.y, targetX, targetY, unit.facing || 'S');
}

// --- 2. Range, Line of Sight, Elevation & Area Geometry ---
function isSelfTargetingSkill(actionData) {
    if (!actionData || typeof actionData !== 'object') return false;
    if (actionData.pattern === 'self_aura') return true;
    if (typeof actionData.minRange === 'number' && typeof actionData.range === 'number' &&
        actionData.minRange === 0 && actionData.range === 0) {
        return true;
    }
    return [
        'shinobi_kakure', 'shinobi_mist_body', 'monk_inner_focus',
        'itako_hyoi_gattai', 'itako_ebisu_no_mai', 'mf_dark_sun',
        'war_cry', 'knight_interceptor', 'knight_full_defense',
        'hoplite_close_encounter', 'hoplite_repel', 'berserkr_hamask',
        'werewolf_full_moon', 'physicist_schwarzschild',
        'physicist_supermassive', 'physicist_accretion'
    ].includes(actionData.type);
}

function isThrowAction(actionData = null) {
    if (!actionData || typeof actionData !== 'object') return false;
    return Boolean(
        actionData.isThrow ||
        actionData.actionId === 'sling' ||
        actionData.name === 'Sling' ||
        actionData.type === 'pd_alchemy' ||
        actionData.isConsumableItem
    );
}

function isRangedPhysicalWeaponAction(unit, actionData = null) {
    if (!unit) return false;
    if (isThrowAction(actionData)) return true;
    if (actionData && !actionData.isBasic && !actionData.isBasicAttack && !actionData.useWeaponRange) return false;
    const wItem = typeof getUnitMainWeaponItem === 'function' ? getUnitMainWeaponItem(unit) : null;
    const wType = typeof getUnitMainWeaponType === 'function' ? getUnitMainWeaponType(unit) : null;
    if (!wType || typeof getWeaponCategory !== 'function' || getWeaponCategory(wType) !== 'ranged') return false;
    const dmgType = typeof getWeaponDamageType === 'function' ? getWeaponDamageType(wType, wItem) : 'physical';
    return dmgType === 'physical';
}

function getLowGravityRangeFalloffMultiplier(attacker, target, actionData = null) {
    if (!attacker || !target) return 1;
    const gravMod = typeof getUnitGravityModifier === 'function' ? getUnitGravityModifier(attacker) : 0;
    if (gravMod === 0 || !isRangedPhysicalWeaponAction(attacker, actionData)) return 1;

    if (gravMod > 0) {
        return 1 + (0.25 * gravMod);
    }

    const lowGravN = getGravityMoveStepMultiplier(gravMod);
    const bounds = getUnitActionRangeBounds(attacker, actionData);
    const normalMaxRange = Math.max(1, Math.floor((bounds.maxRange || 1) / lowGravN));
    const dist = Math.abs((target.x ?? 0) - (attacker.x ?? 0)) + Math.abs((target.y ?? 0) - (attacker.y ?? 0));
    const excessTiles = Math.max(0, dist - normalMaxRange);
    if (excessTiles <= 0) return 1;

    return Math.max(0.25, 1 / (1 + 0.35 * excessTiles));
}

function getUnitActionRangeBounds(unit, actionData = null) {
    const stats = computeCharacterStats(unit);
    const isJoustMoveRange = Boolean(actionData && (actionData.joustUsesMoveRange || actionData.type === 'lancer_joust' || actionData.actionId === 'joust'));
    const useWeapon = !isJoustMoveRange && (!actionData || Boolean(actionData.useWeaponRange));
    const weaponItem = useWeapon ? getUnitMainWeaponItem(unit) : null;
    const weaponType = useWeapon ? getUnitMainWeaponType(unit) : null;
    const isHyoiBowOverride = Boolean(useWeapon && weaponItem && weaponItem.weaponType === 'bow' && isHyoiGattaiActive(unit));

    const baseMin = isHyoiBowOverride
        ? 1
        : (isJoustMoveRange
            ? (typeof actionData?.minRange === 'number' ? actionData.minRange : 1)
            : ((!useWeapon && actionData && typeof actionData.minRange === 'number')
                ? actionData.minRange
                : (weaponItem && typeof weaponItem.minRange === 'number'
                    ? weaponItem.minRange
                    : (weaponType && typeof weaponType.minRange === 'number' ? weaponType.minRange : (stats.minRange ?? 1)))));

    const baseMax = isHyoiBowOverride
        ? 1
        : (isJoustMoveRange
            ? Math.max(1, parseInt(stats.move, 10) || 3)
            : ((!useWeapon && actionData && typeof actionData.range === 'number')
                ? actionData.range
                : (weaponItem && typeof weaponItem.range === 'number'
                    ? weaponItem.range
                    : (weaponType && typeof weaponType.range === 'number' ? weaponType.range : (stats.range || 1)))));

    const hasSubwoofer = Boolean(unit && typeof hasEquippedPassiveEffect === 'function' && hasEquippedPassiveEffect(unit, 'bard_subwoofer'));
    const isSongSkill = Boolean(actionData && typeof actionHasSongElement === 'function' && actionHasSongElement(actionData));
    const minOffset = ((actionData && typeof actionData.weaponRangeOffsetMin === 'number') ? actionData.weaponRangeOffsetMin : 0) + ((hasSubwoofer && isSongSkill) ? 1 : 0);
    const maxOffset = ((actionData && typeof actionData.weaponRangeOffsetMax === 'number') ? actionData.weaponRangeOffsetMax : 0) + ((hasSubwoofer && isSongSkill) ? 1 : 0);
    const eyesightBonus = (!isHyoiBowOverride && useWeapon && weaponType && getWeaponCategory(weaponType) === 'ranged' && hasEquippedPassiveEffect(unit, 'archer_improved_eyesight')) ? 1 : 0;
    const physiologySkillBonus = (actionData && actionData.type === 'pd_alchemy' && hasEquippedPassiveEffect(unit, 'pd_physiology')) ? 1 : 0;

    let minRange = baseMin + minOffset;
    let maxRange = isHyoiBowOverride ? 1 : (baseMax + maxOffset + eyesightBonus + physiologySkillBonus);

    const gravMod = typeof getUnitGravityModifier === 'function' ? getUnitGravityModifier(unit) : 0;
    if (!isHyoiBowOverride && gravMod !== 0 && isRangedPhysicalWeaponAction(unit, actionData)) {
        maxRange = applyGravityToDistance(maxRange, gravMod);
    }

    const isBasicOrItakoSkill = Boolean(!actionData || actionData.isBasicAttack || isItakoSkillAction(actionData));
    if (unit && unitHasJoukaNoYa(unit) && isBasicOrItakoSkill) {
        const overflowPts = typeof getUnitTpOverflow === 'function'
            ? getUnitTpOverflow(unit)
            : Math.max(0, Math.round(Number(unit.tpOverflow) || 0));
        if (overflowPts > 0) {
            const isPossessed = typeof hasPossessedStatus === 'function'
                ? hasPossessedStatus(unit)
                : (typeof isHyoiGattaiActive === 'function' && isHyoiGattaiActive(unit));
            if (isPossessed) {
                maxRange += overflowPts;
            } else if (minRange > 0) {
                minRange = Math.max(1, minRange - overflowPts);
            }
        }
    }

    return { minRange: Math.max(0, minRange), maxRange: Math.max(minRange, maxRange) };
}

function getCircleRingTiles(centerX, centerY, radiusN, includeInnerRings = false) {
    const n = Math.max(0, parseInt(radiusN, 10) || 1);
    const tiles = [];
    for (let y = 0; y < GRID_SIZE; y++) {
        for (let x = 0; x < GRID_SIZE; x++) {
            const chebyshevDist = Math.max(Math.abs(x - centerX), Math.abs(y - centerY));
            if (includeInnerRings ? (chebyshevDist <= n) : (chebyshevDist === n)) {
                tiles.push({ x, y, ring: chebyshevDist });
            }
        }
    }
    return tiles;
}

function isTargetInActionRange(attacker, targetX, targetY, range, direction, minRange = 1, allowSelf = false) {
    const dx = Math.abs(targetX - attacker.x);
    const dy = Math.abs(targetY - attacker.y);
    if (dx === 0 && dy === 0) return Boolean(allowSelf || minRange === 0);
    const effectiveMin = typeof minRange === 'number' ? minRange : 1;
    const manhattan = dx + dy;
    if (manhattan < effectiveMin) return false;

    if (direction === 'circle') {
        const chebyshevDist = Math.max(dx, dy);
        return chebyshevDist >= effectiveMin && chebyshevDist <= range;
    }
    if (direction === 'line') {
        return (dx === 0 || dy === 0) && Math.max(dx, dy) >= effectiveMin && Math.max(dx, dy) <= range;
    }
    if (direction === 'web') {
        return (dx === 0 || dy === 0 || dx === dy) && Math.max(dx, dy) >= effectiveMin && Math.max(dx, dy) <= range;
    }
    return manhattan >= effectiveMin && manhattan <= range;
}

function getIgnoredCoverShotObstacleCoords(attacker, targetX, targetY, actionData = null) {
    const ignored = new Set();
    if (!attacker || !hasCoverShotTrait(attacker, actionData)) return ignored;

    const dx = targetX - attacker.x;
    const dy = targetY - attacker.y;
    if (dx === 0 && dy === 0) return ignored;

    const adjOffsets = [{ dx: 1, dy: 0 }, { dx: -1, dy: 0 }, { dx: 0, dy: 1 }, { dx: 0, dy: -1 }];
    for (let i = 0; i < adjOffsets.length; i++) {
        const o = adjOffsets[i];
        const ax = attacker.x + o.dx;
        const ay = attacker.y + o.dy;
        const obs = getTileObstacleInfo(ax, ay);
        if (!obs || !obs.type) continue;

        const alongX = o.dx !== 0 && Math.sign(dx) === o.dx && (dy === 0 || Math.abs(dy) <= Math.abs(dx));
        const alongY = o.dy !== 0 && Math.sign(dy) === o.dy && (dx === 0 || Math.abs(dx) <= Math.abs(dy));
        if (alongX || alongY) {
            ignored.add(`${ax},${ay}`);
        }
    }
    return ignored;
}

function hasClearLineOfSight(fromX, fromY, toX, toY, ignoredCoords = null) {
    if (fromX === toX && fromY === toY) return true;
    const ignoredSet = ignoredCoords instanceof Set ? ignoredCoords : null;
    const isIgnored = (gx, gy) => Boolean(ignoredSet && ignoredSet.has(`${gx},${gy}`));

    const targetObs = getTileObstacleInfo(toX, toY);
    if ((targetObs.blocksSight || targetObs.blocksTargeting) && !isIgnored(toX, toY)) return false;

    const dx = toX - fromX;
    const dy = toY - fromY;
    const steps = Math.max(Math.abs(dx), Math.abs(dy));
    const N = Math.max(2, steps * 2);

    for (let i = 1; i < N; i++) {
        const t = i / N;
        const px = fromX + dx * t;
        const py = fromY + dy * t;
        const cx = Math.round(px);
        const cy = Math.round(py);

        if ((cx !== fromX || cy !== fromY) && (cx !== toX || cy !== toY)) {
            const obs = getTileObstacleInfo(cx, cy);
            if ((obs.blocksSight || obs.blocksTargeting) && !isIgnored(cx, cy)) return false;
        }

        if (Math.abs(px - Math.floor(px) - 0.5) < 1e-6 && Math.abs(py - Math.floor(py) - 0.5) < 1e-6) {
            const x0 = Math.floor(px);
            const y0 = Math.floor(py);
            const o00 = getTileObstacleInfo(x0, y0);
            const o11 = getTileObstacleInfo(x0 + 1, y0 + 1);
            const o10 = getTileObstacleInfo(x0 + 1, y0);
            const o01 = getTileObstacleInfo(x0, y0 + 1);
            const b00 = (o00.blocksSight || o00.blocksTargeting) && !isIgnored(x0, y0);
            const b11 = (o11.blocksSight || o11.blocksTargeting) && !isIgnored(x0 + 1, y0 + 1);
            const b10 = (o10.blocksSight || o10.blocksTargeting) && !isIgnored(x0 + 1, y0);
            const b01 = (o01.blocksSight || o01.blocksTargeting) && !isIgnored(x0, y0 + 1);
            if (b00 && b11) return false;
            if (b10 && b01) return false;
        }
    }
    return true;
}

function canAttackClearDeepWaterTile(attacker, wx, wy, actionData = null) {
    if (getWaterTileDepth(wx, wy) !== 2) return true;
    const attackerZ = getTileGroundZ(attacker.x, attacker.y);
    const waterZ = getTileGroundZ(wx, wy);
    const wType = (!actionData || actionData.useWeaponRange) ? getUnitMainWeaponType(attacker) : null;
    const isRangedOrMagic = Boolean(
        (actionData && actionData.type === 'magic') ||
        (wType && (wType.damageType === 'magic' || wType.weaponCategory === 'ranged'))
    );
    return Boolean(isRangedOrMagic && attackerZ > waterZ);
}

function isRangedPhysicalElevationBlocked(attacker, targetX, targetY, actionData = null) {
    if (!attacker || typeof getTileGroundZ !== 'function') return false;
    const useWeapon = !actionData || Boolean(actionData.useWeaponRange);
    if (!useWeapon) return false;

    const wType = typeof getUnitMainWeaponType === 'function' ? getUnitMainWeaponType(attacker) : null;
    const wItem = typeof getUnitMainWeaponItem === 'function' ? getUnitMainWeaponItem(attacker) : null;
    if (!wType || wType.id === 'bow') return false;

    const effDmgType = typeof getWeaponDamageType === 'function' ? getWeaponDamageType(wType, wItem) : wType.damageType;
    if (effDmgType !== 'physical' || getWeaponCategory(wType) !== 'ranged') return false;

    const steps = Math.max(Math.abs(targetX - attacker.x), Math.abs(targetY - attacker.y));
    if (steps <= 1) return false;

    const attackerTopZ = getTileGroundZ(attacker.x, attacker.y) + UNIT_HEIGHT;
    for (let s = 1; s < steps; s++) {
        const ix = Math.round(attacker.x + ((targetX - attacker.x) * s) / steps);
        const iy = Math.round(attacker.y + ((targetY - attacker.y) * s) / steps);
        if (ix === targetX && iy === targetY) continue;
        if (getTileGroundZ(ix, iy) > attackerTopZ) {
            return true;
        }
    }
    return false;
}

function hasClearWaterPath(attacker, targetX, targetY, actionData = null) {
    if (isRangedPhysicalElevationBlocked(attacker, targetX, targetY, actionData)) return false;

    const ignoredObstacles = getIgnoredCoverShotObstacleCoords(attacker, targetX, targetY, actionData);
    const targetObs = getTileObstacleInfo(targetX, targetY);
    if ((targetObs.blocksSight || targetObs.blocksTargeting) && !ignoredObstacles.has(`${targetX},${targetY}`)) {
        return false;
    }

    const steps = Math.max(Math.abs(targetX - attacker.x), Math.abs(targetY - attacker.y));
    if (steps <= 1) return true;

    const dx = targetX - attacker.x;
    const dy = targetY - attacker.y;
    if (dx === 0 || dy === 0) {
        const stepX = Math.sign(dx);
        const stepY = Math.sign(dy);
        for (let s = 1; s < steps; s++) {
            const ix = attacker.x + stepX * s;
            const iy = attacker.y + stepY * s;
            const obs = getTileObstacleInfo(ix, iy);
            if ((obs.blocksSight || obs.blocksTargeting || obs.blocksProjectiles) && !ignoredObstacles.has(`${ix},${iy}`)) {
                return false;
            }
        }
    }

    if (!hasClearLineOfSight(attacker.x, attacker.y, targetX, targetY, ignoredObstacles)) return false;
    for (let s = 1; s < steps; s++) {
        const ix = Math.round(attacker.x + ((targetX - attacker.x) * s) / steps);
        const iy = Math.round(attacker.y + ((targetY - attacker.y) * s) / steps);
        if (!canAttackClearDeepWaterTile(attacker, ix, iy, actionData)) {
            return false;
        }
    }
    return true;
}

function getPierceCount(unit, actionData = null) {
    if (actionData && typeof actionData.pierce === 'number') return actionData.pierce;
    if (!actionData) {
        const wType = getUnitMainWeaponType(unit);
        if (wType && typeof wType.pierce === 'number') return wType.pierce;
    }
    return 0;
}

function resolvePierceTargets(attacker, clickedTile, minRange, maxRange, pierceCount, prebuiltUnitMap = null) {
    const dx = clickedTile.x - attacker.x;
    const dy = clickedTile.y - attacker.y;
    if ((dx !== 0 && dy !== 0) || (dx === 0 && dy === 0)) {
        return { dir: null, targets: [] };
    }

    const stepX = dx === 0 ? 0 : (dx > 0 ? 1 : -1);
    const stepY = dy === 0 ? 0 : (dy > 0 ? 1 : -1);
    const dir = stepX > 0 ? 'E' : (stepX < 0 ? 'W' : (stepY > 0 ? 'S' : 'N'));
    const unitMap = prebuiltUnitMap || buildLivingUnitCoordMap(false);

    const targets = [];
    for (let step = 1; step <= maxRange; step++) {
        const tx = attacker.x + stepX * step;
        const ty = attacker.y + stepY * step;
        if (tx < 0 || tx >= GRID_SIZE || ty < 0 || ty >= GRID_SIZE) break;
        if (getTileObstacleInfo(tx, ty).blocksProjectiles) break;
        if (step < Math.max(1, minRange)) continue;
        if (!hasClearWaterPath(attacker, tx, ty, gameState.activeActionData)) break;

        const found = unitMap.get(`${tx},${ty}`) || null;
        if (found) {
            const isAlliedSmartDodge = Boolean(
                attacker &&
                found.id !== attacker.id &&
                areUnitsTeammates(attacker, found) &&
                typeof hasEquippedPassiveEffect === 'function' &&
                hasEquippedPassiveEffect(found, 'hoplite_formation_mastery')
            );
            if (isAlliedSmartDodge) continue;

            targets.push(found);
            const isEnemySmartDodge = Boolean(
                attacker &&
                !areUnitsTeammates(attacker, found) &&
                typeof hasEquippedPassiveEffect === 'function' &&
                hasEquippedPassiveEffect(found, 'hoplite_formation_mastery')
            );
            if (isEnemySmartDodge || targets.length >= pierceCount) break;
        }
    }

    return { dir, targets };
}

function isLineWeaponAttack(unit, actionData = null) {
    if (actionData && actionData.isLineOfFire) return true;
    if (!actionData || actionData.useWeaponRange) {
        const wType = getUnitMainWeaponType(unit);
        if (wType && (wType.id === 'musket' || wType.id === 'rifle' || wType.id === 'wand')) return true;
    }
    return false;
}

function resolveLineProjectileTarget(attacker, clickedTile, maxRange, prebuiltUnitMap = null) {
    const dx = clickedTile.x - attacker.x;
    const dy = clickedTile.y - attacker.y;
    if (dx === 0 && dy === 0) return { dir: null, hitUnit: null };

    const wTypeForCheck = getUnitMainWeaponType(attacker);
    const isStrictCardinal = Boolean(wTypeForCheck && ['wand', 'musket', 'rifle', 'crossbow'].includes(wTypeForCheck.id));

    let stepX = 0;
    let stepY = 0;
    if (isStrictCardinal) {
        if (dx !== 0 && dy !== 0) return { dir: null, hitUnit: null };
        stepX = dx === 0 ? 0 : (dx > 0 ? 1 : -1);
        stepY = dy === 0 ? 0 : (dy > 0 ? 1 : -1);
    } else if (Math.abs(dx) >= Math.abs(dy)) {
        stepX = dx > 0 ? 1 : -1;
    } else {
        stepY = dy > 0 ? 1 : -1;
    }
    const dir = stepX > 0 ? 'E' : (stepX < 0 ? 'W' : (stepY > 0 ? 'S' : 'N'));

    const unitMap = prebuiltUnitMap || buildLivingUnitCoordMap(false);
    const attackerZ = getTileGroundZ(attacker.x, attacker.y);
    const activeAct = gameState.activeActionData;
    const isRangedOrMagic = Boolean(
        (activeAct && activeAct.type === 'magic') ||
        (wTypeForCheck && (wTypeForCheck.damageType === 'magic' || wTypeForCheck.weaponCategory === 'ranged'))
    );
    const ignoredObstacles = getIgnoredCoverShotObstacleCoords(attacker, clickedTile.x, clickedTile.y, activeAct);

    const selectedDist = Math.max(Math.abs(dx), Math.abs(dy));
    const effectiveMaxRange = Math.max(1, Math.min(parseInt(maxRange, 10) || 1, selectedDist || 1));

    for (let step = 1; step <= effectiveMaxRange; step++) {
        const tx = attacker.x + stepX * step;
        const ty = attacker.y + stepY * step;
        if (tx < 0 || tx >= GRID_SIZE || ty < 0 || ty >= GRID_SIZE) break;
        if (getTileObstacleInfo(tx, ty).blocksProjectiles && !ignoredObstacles.has(`${tx},${ty}`)) {
            return { dir, hitUnit: null };
        }
        if (isRangedPhysicalElevationBlocked(attacker, tx, ty, activeAct)) {
            return { dir, hitUnit: null };
        }
        if (getWaterTileDepth(tx, ty) === 2) {
            const waterZ = getTileGroundZ(tx, ty);
            if (!(isRangedOrMagic && attackerZ > waterZ)) {
                return { dir, hitUnit: null };
            }
        }

        const hitUnit = unitMap.get(`${tx},${ty}`) || null;
        if (hitUnit) {
            const isAlliedFormationMaster = Boolean(
                attacker &&
                hitUnit.id !== attacker.id &&
                areUnitsTeammates(attacker, hitUnit) &&
                typeof hasEquippedPassiveEffect === 'function' &&
                hasEquippedPassiveEffect(hitUnit, 'hoplite_formation_mastery')
            );
            if (isAlliedFormationMaster) continue;
            return { dir, hitUnit };
        }
    }

    return { dir, hitUnit: null };
}

function isRayAction(actionData) {
    return Boolean(actionData && (actionData.isRay || actionData.pattern === 'ray'));
}

function resolveRayTargets(attacker, clickedTile, minRange = 1, maxRange = 3, prebuiltUnitMap = null) {
    const dx = clickedTile.x - attacker.x;
    const dy = clickedTile.y - attacker.y;
    if (dx === 0 && dy === 0) {
        return { dir: null, hitUnits: [], endTile: { x: attacker.x, y: attacker.y } };
    }

    let stepX = 0;
    let stepY = 0;
    if (Math.abs(dx) >= Math.abs(dy)) {
        stepX = dx > 0 ? 1 : -1;
    } else {
        stepY = dy > 0 ? 1 : -1;
    }
    const dir = stepX > 0 ? 'E' : (stepX < 0 ? 'W' : (stepY > 0 ? 'S' : 'N'));

    const unitMap = prebuiltUnitMap || buildLivingUnitCoordMap(false);
    const attackerZ = getTileGroundZ(attacker.x, attacker.y);
    const activeAct = gameState.activeActionData;
    const wTypeForCheck = getUnitMainWeaponType(attacker);
    const isRangedOrMagic = Boolean(
        (activeAct && activeAct.type === 'magic') ||
        (wTypeForCheck && (wTypeForCheck.damageType === 'magic' || wTypeForCheck.weaponCategory === 'ranged'))
    );

    const hitUnits = [];
    const seenIds = new Set();
    let endX = attacker.x;
    let endY = attacker.y;

    for (let step = 1; step <= maxRange; step++) {
        const tx = attacker.x + stepX * step;
        const ty = attacker.y + stepY * step;
        if (tx < 0 || tx >= GRID_SIZE || ty < 0 || ty >= GRID_SIZE) break;
        if (getTileObstacleInfo(tx, ty).blocksProjectiles) break;

        if (getWaterTileDepth(tx, ty) === 2) {
            const waterZ = getTileGroundZ(tx, ty);
            if (!(isRangedOrMagic && attackerZ > waterZ)) break;
        }

        endX = tx;
        endY = ty;

        if (step >= Math.max(1, minRange)) {
            const found = unitMap.get(`${tx},${ty}`) || null;
            if (found && !seenIds.has(found.id)) {
                const isAlliedSmartDodge = Boolean(
                    attacker &&
                    found.id !== attacker.id &&
                    areUnitsTeammates(attacker, found) &&
                    typeof hasEquippedPassiveEffect === 'function' &&
                    hasEquippedPassiveEffect(found, 'hoplite_formation_mastery')
                );
                if (isAlliedSmartDodge) continue;

                seenIds.add(found.id);
                hitUnits.push(found);

                const isEnemySmartDodge = Boolean(
                    attacker &&
                    !areUnitsTeammates(attacker, found) &&
                    isPhysicalBasicOrSkillAction(attacker, gameState.activeActionData) &&
                    typeof hasEquippedPassiveEffect === 'function' &&
                    hasEquippedPassiveEffect(found, 'hoplite_formation_mastery')
                );
                if (isEnemySmartDodge) break;
            }
        }
    }

    return { dir, hitUnits, endTile: { x: endX, y: endY } };
}

function getBombAffectedTiles(centerTile, spreadRange = 1) {
    const tiles = [];
    const maxSpread = Math.max(0, spreadRange || 0);
    const minY = Math.max(0, centerTile.y - maxSpread);
    const maxY = Math.min(GRID_SIZE - 1, centerTile.y + maxSpread);
    const minX = Math.max(0, centerTile.x - maxSpread);
    const maxX = Math.min(GRID_SIZE - 1, centerTile.x + maxSpread);

    for (let y = minY; y <= maxY; y++) {
        for (let x = minX; x <= maxX; x++) {
            const dist = Math.abs(x - centerTile.x) + Math.abs(y - centerTile.y);
            if (dist <= maxSpread) {
                tiles.push({ x, y, distance: dist, falloffMult: Math.pow(0.75, dist) });
            }
        }
    }
    tiles.sort((a, b) => a.distance - b.distance);
    return tiles;
}

function hasValidBombTarget(centerTile, spreadRange = 1, attacker = null, actionData = null) {
    const act = actionData || gameState.activeActionData;
    const blastTiles = getBombAffectedTiles(centerTile, spreadRange)
        .filter(bt => !getTileObstacleInfo(bt.x, bt.y).blocksSight && hasClearLineOfSight(centerTile.x, centerTile.y, bt.x, bt.y));
    const isHotoke = isHotokeOroshiAction(act);
    const unitMap = buildLivingUnitCoordMap(isHotoke);
    const caughtUnits = blastTiles
        .map(tile => unitMap.get(`${tile.x},${tile.y}`))
        .filter(Boolean);

    if (isHotoke) {
        return caughtUnits.some(u => isUnitUnconscious(u) || isUnitUndead(u));
    }
    if (act && act.allowSelf && attacker && caughtUnits.some(u => u.id === attacker.id)) {
        return true;
    }
    return hasAnotherValidAreaTarget(attacker, caughtUnits);
}

function getAttackableTiles(unit, actionData = null) {
    if (!unit) return [];
    if (actionData && actionData.type === 'lancer_leap') return getLancerLeapTiles(unit);
    if (actionData && actionData.type === 'lancer_joust') return getLancerJoustTiles(unit);
    if (actionData && actionData.type === 'lancer_ambush_reverse') return getLancerAmbushReverseTiles(unit);

    const list = [];
    const { minRange, maxRange } = getUnitActionRangeBounds(unit, actionData);
    const useWeapon = !actionData || Boolean(actionData.useWeaponRange);
    const weaponType = useWeapon ? getUnitMainWeaponType(unit) : null;
    const dir = (actionData && actionData.direction)
        ? actionData.direction
        : (weaponType && maxRange > 1 ? weaponType.direction : (maxRange > 1 ? 'diagonal' : null));

    const isAreaOrMultiTileAction = Boolean(
        actionData && (
            actionData.pattern === 'bomb' ||
            actionData.pattern === 'field' ||
            actionData.pattern === 'self_aura' ||
            actionData.isRay ||
            actionData.pattern === 'ray' ||
            actionData.isLineOfFire ||
            actionData.type === 'mf_elemental_wall' ||
            actionData.type === 'mf_circular_control' ||
            actionData.type === 'aoe_loud_cracker' ||
            actionData.type === 'aoe_distract' ||
            actionData.type === 'physicist_schwarzschild' ||
            actionData.type === 'physicist_supermassive' ||
            actionData.type === 'physicist_accretion'
        )
    );

    const allowKOInScan = isShougatsuEbisuAction(actionData);
    const unitsByCoord = !isAreaOrMultiTileAction ? buildLivingUnitCoordMap(allowKOInScan) : null;

    const hasHeightAdvWeapon = typeof isHeightAdvantageWeaponAction === 'function'
        ? isHeightAdvantageWeaponAction(unit, actionData)
        : Boolean(useWeapon && weaponType && (weaponType.id === 'bow' || weaponType.id === 'rifle') && !(weaponType.id === 'bow' && isHyoiGattaiActive(unit)));
    const attackerGroundZ = hasHeightAdvWeapon && typeof getTileGroundZ === 'function' ? getTileGroundZ(unit.x, unit.y) : 0;
    const scanPad = hasHeightAdvWeapon ? 5 : 0;
    const scanMinX = Math.max(0, unit.x - maxRange - scanPad);
    const scanMaxX = Math.min(GRID_SIZE - 1, unit.x + maxRange + scanPad);
    const scanMinY = Math.max(0, unit.y - maxRange - scanPad);
    const scanMaxY = Math.min(GRID_SIZE - 1, unit.y + maxRange + scanPad);
    const canTargetSelfTile = Boolean(actionData && (actionData.allowSelf || minRange === 0));

    for (let y = scanMinY; y <= scanMaxY; y++) {
        for (let x = scanMinX; x <= scanMaxX; x++) {
            let tileEffectiveMaxRange = maxRange;
            if (hasHeightAdvWeapon && typeof getTileGroundZ === 'function') {
                const elevDiff = attackerGroundZ - getTileGroundZ(x, y);
                if (elevDiff >= 2) tileEffectiveMaxRange += Math.floor(elevDiff / 2);
            }
            if (
                isTargetInActionRange(unit, x, y, tileEffectiveMaxRange, dir, minRange, canTargetSelfTile) &&
                hasClearWaterPath(unit, x, y, actionData)
            ) {
                if (!isAreaOrMultiTileAction) {
                    const occupant = unitsByCoord.get(`${x},${y}`);
                    if (occupant && !isManualTargetAllowed(unit, occupant, { allowSelf: canTargetSelfTile, allowKO: allowKOInScan })) {
                        continue;
                    }
                }
                list.push({ x, y });
            }
        }
    }
    return list;
}

function getValidTargetTilesForAction(unit, actionData = null) {
    const candidateTiles = getAttackableTiles(unit, actionData);
    if (!candidateTiles || candidateTiles.length === 0) return [];

    const { minRange, maxRange } = getUnitActionRangeBounds(unit, actionData);
    const isSelfOnlyAction = Boolean(actionData && isSelfTargetingSkill(actionData));
    const allowSelf = Boolean(
        isSelfOnlyAction ||
        (actionData && (actionData.allowSelf || (typeof actionData.minRange === 'number' && actionData.minRange === 0)))
    );
    const allowKOTargets = isShougatsuEbisuAction(actionData);
    const unitMap = buildLivingUnitCoordMap(allowKOTargets);

    if (isSelfOnlyAction) {
        return candidateTiles.filter(pt => pt.x === unit.x && pt.y === unit.y);
    }

    if (!actionData) {
        const pierceCount = getPierceCount(unit, null);
        if (pierceCount > 0) {
            return candidateTiles.filter(pt => resolvePierceTargets(unit, pt, minRange, maxRange, pierceCount, unitMap).targets.length > 0);
        }
        if (isLineWeaponAttack(unit, null)) {
            return candidateTiles.filter(pt => {
                const { hitUnit } = resolveLineProjectileTarget(unit, pt, maxRange, unitMap);
                return Boolean(hitUnit && isManualTargetAllowed(unit, hitUnit, { allowSelf: false, actionData }));
            });
        }
        return candidateTiles.filter(pt => {
            const occ = unitMap.get(`${pt.x},${pt.y}`);
            return Boolean(occ && isManualTargetAllowed(unit, occ, { allowSelf, actionData }));
        });
    }

    if (actionData.type === 'lancer_leap' || actionData.type === 'lancer_joust' || actionData.type === 'lancer_ambush_reverse') {
        return candidateTiles;
    }
    if (actionData.pattern === 'bomb') {
        const spread = actionData.spreadRange ?? 1;
        return candidateTiles.filter(pt => hasValidBombTarget(pt, spread, unit, actionData));
    }
    if (isRayAction(actionData)) {
        return candidateTiles.filter(pt => {
            const { hitUnits } = resolveRayTargets(unit, pt, minRange, maxRange, unitMap);
            return hitUnits.some(t => isManualTargetAllowed(unit, t, { allowSelf: false, actionData }));
        });
    }

    const pierceCount = getPierceCount(unit, actionData);
    if (pierceCount > 0) {
        return candidateTiles.filter(pt => resolvePierceTargets(unit, pt, minRange, maxRange, pierceCount, unitMap).targets.length > 0);
    }
    if (isLineWeaponAttack(unit, actionData)) {
        return candidateTiles.filter(pt => {
            const { hitUnit } = resolveLineProjectileTarget(unit, pt, maxRange, unitMap);
            return Boolean(hitUnit && isManualTargetAllowed(unit, hitUnit, { allowSelf: false, actionData }));
        });
    }

    return candidateTiles.filter(pt => {
        const occ = unitMap.get(`${pt.x},${pt.y}`);
        return Boolean(occ && isManualTargetAllowed(unit, occ, { allowSelf, allowKO: allowKOTargets }));
    });
}

// --- 3. Flanking, Accuracy, Elemental & Block Calculations ---
function getFlankingBonus(attackerPos, defender) {
    const fVec = FACING_VECTORS[defender.facing || 'S'];
    const toAttX = attackerPos.x - defender.x;
    const toAttY = attackerPos.y - defender.y;

    if (toAttX === 0 && toAttY === 0) {
        return { angleType: 'front', hitGrads: 0, critGrads: 0, blockGrads: 0, unblockable: false };
    }

    const dot = (toAttX * fVec.dx) + (toAttY * fVec.dy);
    const perp = Math.abs((toAttX * fVec.dy) - (toAttY * fVec.dx));

    let angleType = 'side';
    if (dot >= perp) angleType = 'front';
    else if (dot < 0 && Math.abs(dot) > perp) angleType = 'back';

    const hasOneWithShield = Boolean(
        defender &&
        typeof hasShieldEquipped === 'function' && hasShieldEquipped(defender) &&
        typeof hasEquippedPassiveEffect === 'function' && hasEquippedPassiveEffect(defender, 'knight_one_with_shield')
    );
    if (hasOneWithShield) {
        if (angleType === 'back') angleType = 'side';
        else if (angleType === 'side') angleType = 'front';
    }

    if (angleType === 'back') return { angleType: 'back', hitGrads: 1, critGrads: 1, blockGrads: 0, unblockable: true };
    if (angleType === 'side') return { angleType: 'side', hitGrads: 1, critGrads: 0, blockGrads: -2, unblockable: false };
    return { angleType: 'front', hitGrads: 0, critGrads: 0, blockGrads: 0, unblockable: false };
}

function getBestFacingTowardTargets(unit, targets) {
    if (!targets || targets.length === 0) return unit.facing || 'S';
    let nearest = targets[0];
    let bestDist = Infinity;
    for (let i = 0; i < targets.length; i++) {
        const t = targets[i];
        const d = Math.abs(t.x - unit.x) + Math.abs(t.y - unit.y);
        if (d < bestDist) {
            bestDist = d;
            nearest = t;
        }
    }
    return getStepDirection(unit.x, unit.y, nearest.x, nearest.y, unit.facing || 'S');
}

function isEvadeApplicableAction(attacker, actionData = null) {
    if (!actionData) return true;
    if (isPhysicalBasicOrSkillAction(attacker, actionData)) return true;
    if (actionData.pattern === 'bomb' || actionData.pattern === 'field' || actionData.pattern === 'self_aura') return false;
    if (actionData.isRay || actionData.pattern === 'ray' || actionData.isLineOfFire) return false;
    if (['aoe_loud_cracker', 'aoe_distract', 'physicist_schwarzschild', 'physicist_supermassive', 'physicist_accretion'].includes(actionData.type)) {
        return false;
    }
    return true;
}

function calculateHitChance(attacker, defender) {
    if (isHotokeOroshiAction(gameState.activeActionData)) {
        if (isUnitUnconscious(defender)) return { hitChance: 100, rawHitChance: 100, overflow: 0, displayLabel: '100%' };
        if (isUnitUndead(defender)) {
            const uHit = gameState.activeActionData?.undeadHitChance ?? 75;
            return { hitChance: uHit, rawHitChance: uHit, overflow: 0, displayLabel: `${uHit}%` };
        }
        return { hitChance: 100, rawHitChance: 100, overflow: 0, displayLabel: '100%' };
    }

    const isHealingCommand = Boolean(gameState.activeActionData && gameState.activeActionData.element === 'heal');
    const bypassHealAccuracy = isHealingCommand && !isUnitUndead(defender);
    const isFullShearSelf = Boolean(gameState.activeActionData?.fullShear && attacker && defender && attacker.id === defender.id);

    if (areUnitsTeammates(attacker, defender) || bypassHealAccuracy || isFullShearSelf || gameState.activeActionData?.bypassAccuracyCheck) {
        return { hitChance: 100, rawHitChance: 100, overflow: 0, displayLabel: '100%' };
    }

    const attStats = computeCharacterStats(attacker);
    const defStats = computeCharacterStats(defender);
    const speedGrads = attStats.speed > defStats.speed ? 1 : (attStats.speed < defStats.speed ? -1 : 0);
    const unitHitPct = attStats.hit || 0;
    const evadeApplies = isEvadeApplicableAction(attacker, gameState.activeActionData);
    const targetEvadePct = evadeApplies ? (defStats.evade || 0) : 0;

    let baseChance = (gameState.activeActionData && gameState.activeActionData.hitChance !== undefined)
        ? gameState.activeActionData.hitChance
        : 100;

    const ignoresBlindEffects = Boolean(
        attacker &&
        (isItakoUnit(attacker) || unitHasJoukaNoYa(attacker)) &&
        !(typeof hasPossessedStatus === 'function' ? hasPossessedStatus(attacker) : isHyoiGattaiActive(attacker))
    );
    if (!ignoresBlindEffects && isUnitBlinded(attacker)) {
        baseChance *= 0.5;
    }

    const flank = isPhysicalBasicOrSkillAction(attacker, gameState.activeActionData)
        ? getFlankingBonus({ x: attacker.x, y: attacker.y }, defender)
        : { angleType: 'front', hitGrads: 0, critGrads: 0, blockGrads: 0, unblockable: false };

    const attHand = attacker.mainHand || 'Right';
    const defHand = defender.mainHand || 'Right';
    const handGrads = (attHand !== 'Handless' && defHand !== 'Handless' && attHand !== defHand) ? 1 : 0;

    const elevAdv = typeof getElevationCombatAdvantage === 'function'
        ? getElevationCombatAdvantage(attacker, defender, gameState.activeActionData)
        : { hitGrads: 0 };

    const totalAccuracyGrads = speedGrads + flank.hitGrads + handGrads + (elevAdv.hitGrads || 0);
    const rawChance = Math.round(baseChance + unitHitPct - targetEvadePct + calcGradPercent(totalAccuracyGrads));
    const clampedChance = Math.max(5, Math.min(100, rawChance));

    return {
        hitChance: clampedChance,
        rawHitChance: rawChance,
        overflow: Math.max(0, rawChance - 100),
        displayLabel: `${Math.max(5, rawChance)}%`
    };
}

function getAttackElement(attacker, actionData) {
    const effectiveWeapon = getEffectiveMagicFencerWeapon(attacker, actionData);
    const weaponItem = effectiveWeapon || getUnitMainWeaponItem(attacker);
    const innateOrGemId = getUnitInnateOrGemElementId(attacker);
    const innateOrGemEl = (innateOrGemId && ELEMENTS[innateOrGemId]) ? ELEMENTS[innateOrGemId] : null;
    const isBasicAct = !actionData || Boolean(
        actionData.isBasic || actionData.isBasicAttack || actionData.isBasicPierce || actionData.isBasicWeaponBomb
    );

    if (isBasicAct) {
        if (weaponItem && weaponItem.element === 'heal' && ELEMENTS.heal) return ELEMENTS.heal;
        return innateOrGemEl;
    }
    if (actionData.element === 'elemental') return innateOrGemEl || ELEMENTS.arcane;
    if (actionData.element && ELEMENTS[actionData.element]) return ELEMENTS[actionData.element];
    if (actionData.type === 'magic' || actionData.stat === 'matk') return ELEMENTS.arcane;
    return null;
}

function getZodiacElementGrad(atkElementObj, defender, attacker = null) {
    if (!atkElementObj || !defender) return 0;
    let grad = getZodiacAndAmuletElementGrad(defender, atkElementObj.id, attacker);
    grad += getHalfSubmergedElementGradDelta(defender, atkElementObj.id, false);
    if (attacker) grad += getHalfSubmergedElementGradDelta(attacker, atkElementObj.id, true);
    if (hasInvertedCycleStatus(defender) && grad !== 0) grad = -grad;
    return grad;
}

// --- 4. Displacement, Knockback & Special Movement Helpers ---
function canUnitStandOnTile(unit, tx, ty) {
    if (tx < 0 || tx >= GRID_SIZE || ty < 0 || ty >= GRID_SIZE) return false;
    if (isBridgeTile(tx, ty)) return true;
    if (!canUnitStepOnEmptyTile(unit, tx, ty)) return false;
    if (isColumnTile(tx, ty)) return false;
    if (!canUnitMoveToHazardTile(unit, tx, ty)) return false;
    if (isTileOccupied(tx, ty)) return false;

    const dx = tx - unit.x;
    const dy = ty - unit.y;
    if (Math.abs(dx) + Math.abs(dy) === 1) {
        return Number.isFinite(getTileStepMoveCost(unit.x, unit.y, tx, ty, unit));
    }
    if (Math.abs(dx) === 1 && Math.abs(dy) === 1) {
        const viaXValid = !isColumnTile(unit.x + dx, unit.y)
            && !isTileBlockedByOpposingUnit(unit, unit.x + dx, unit.y)
            && Number.isFinite(getTileStepMoveCost(unit.x, unit.y, unit.x + dx, unit.y, unit))
            && Number.isFinite(getTileStepMoveCost(unit.x + dx, unit.y, tx, ty, unit));
        const viaYValid = !isColumnTile(unit.x, unit.y + dy)
            && !isTileBlockedByOpposingUnit(unit, unit.x, unit.y + dy)
            && Number.isFinite(getTileStepMoveCost(unit.x, unit.y, unit.x, unit.y + dy, unit))
            && Number.isFinite(getTileStepMoveCost(unit.x, unit.y + dy, tx, ty, unit));
        return viaXValid || viaYValid;
    }
    return false;
}

function applyKnockbackDisplacement(sourceUnit, pushedUnit, knockbackPower, sourceDmg = 0) {
    if (!sourceUnit || !pushedUnit || knockbackPower <= 0 || isUnitUnconscious(pushedUnit)) return;
    if (!canUnitMoveOrBeDisplaced(pushedUnit, 'knockback', true)) return;

    const dx = pushedUnit.x - sourceUnit.x;
    const dy = pushedUnit.y - sourceUnit.y;
    const signX = dx === 0 ? 0 : (dx > 0 ? 1 : -1);
    const signY = dy === 0 ? 0 : (dy > 0 ? 1 : -1);
    const allBoardUnits = getAllBattleUnitsIncludingKO();

    const getAnyUnitAt = (tx, ty) => allBoardUnits.find(u => u.id !== pushedUnit.id && u.x === tx && u.y === ty) || null;
    const canStepIntoTile = (fromX, fromY, tx, ty) => {
        if (tx < 0 || tx >= GRID_SIZE || ty < 0 || ty >= GRID_SIZE) return false;
        if (isColumnTile(tx, ty) || isObstacleTile(tx, ty)) return false;
        if (!canUnitMoveToHazardTile(pushedUnit, tx, ty)) return false;
        if (Math.abs(tx - fromX) + Math.abs(ty - fromY) === 1) {
            return Number.isFinite(getTileStepMoveCost(fromX, fromY, tx, ty, pushedUnit));
        }
        const viaX = !isColumnTile(fromX + Math.sign(tx - fromX), fromY) &&
            Number.isFinite(getTileStepMoveCost(fromX, fromY, fromX + Math.sign(tx - fromX), fromY, pushedUnit)) &&
            Number.isFinite(getTileStepMoveCost(fromX + Math.sign(tx - fromX), fromY, tx, ty, pushedUnit));
        const viaY = !isColumnTile(fromX, fromY + Math.sign(ty - fromY)) &&
            Number.isFinite(getTileStepMoveCost(fromX, fromY, fromX, fromY + Math.sign(ty - fromY), pushedUnit)) &&
            Number.isFinite(getTileStepMoveCost(fromX, fromY + Math.sign(ty - fromY), tx, ty, pushedUnit));
        return viaX || viaY;
    };

    let blockingUnit = null;

    if (signX !== 0 && signY !== 0) {
        const diagSteps = Math.floor(knockbackPower / 2);
        const hasOddRemainder = (knockbackPower % 2) === 1;

        for (let s = 0; s < diagSteps; s++) {
            const nextX = pushedUnit.x + signX;
            const nextY = pushedUnit.y + signY;
            const occ = getAnyUnitAt(nextX, nextY);
            if (occ) {
                if (!isUnitUnconscious(occ)) blockingUnit = occ;
                break;
            }
            if (!canStepIntoTile(pushedUnit.x, pushedUnit.y, nextX, nextY)) break;
            pushedUnit.x = nextX;
            pushedUnit.y = nextY;
        }

        if (!blockingUnit && hasOddRemainder) {
            const evalCand = (pt) => {
                const occ = getAnyUnitAt(pt.x, pt.y);
                const walkable = canStepIntoTile(pushedUnit.x, pushedUnit.y, pt.x, pt.y);
                return { ...pt, occ, walkable, isEmptyWalkable: !occ && walkable };
            };
            const resX = evalCand({ x: pushedUnit.x + signX, y: pushedUnit.y });
            const resY = evalCand({ x: pushedUnit.x, y: pushedUnit.y + signY });
            const emptyOptions = [resX, resY].filter(c => c.isEmptyWalkable);

            if (emptyOptions.length > 0) {
                const chosenEmpty = emptyOptions[Math.floor(Math.random() * emptyOptions.length)];
                pushedUnit.x = chosenEmpty.x;
                pushedUnit.y = chosenEmpty.y;
            } else {
                const consciousBlocked = [resX, resY].filter(c => c.occ && !isUnitUnconscious(c.occ));
                if (consciousBlocked.length > 0) blockingUnit = consciousBlocked[0].occ;
            }
        }
    } else if (signX !== 0 || signY !== 0) {
        for (let s = 0; s < knockbackPower; s++) {
            const nextX = pushedUnit.x + signX;
            const nextY = pushedUnit.y + signY;
            const occ = getAnyUnitAt(nextX, nextY);
            if (occ) {
                if (!isUnitUnconscious(occ)) blockingUnit = occ;
                break;
            }
            if (!canStepIntoTile(pushedUnit.x, pushedUnit.y, nextX, nextY)) break;
            pushedUnit.x = nextX;
            pushedUnit.y = nextY;
        }
    }

    syncUnitZ(pushedUnit);
    syncSurroundedStatuses();

    if (blockingUnit && !isUnitUnconscious(blockingUnit) && sourceDmg > 0) {
        const splashDmg = Math.ceil(sourceDmg * 0.05);
        if (typeof revealInvisibleUnit === 'function') revealInvisibleUnit(blockingUnit, 'took collision damage');
        if (isHyoiGattaiActive(blockingUnit)) {
            applyHyoiGattaiMpDamage(blockingUnit, splashDmg);
            if (splashDmg > 0) clearCoverOnHit(blockingUnit);
            triggerUnitsFlash([blockingUnit.id]);
        } else if (hasManaShieldStatus(blockingUnit)) {
            applyManaShieldMpDamage(blockingUnit, splashDmg);
            if (splashDmg > 0) clearCoverOnHit(blockingUnit);
            triggerUnitsFlash([blockingUnit.id]);
        } else {
            blockingUnit.hpCurrent = Math.max(0, blockingUnit.hpCurrent - splashDmg);
            if (splashDmg > 0) clearCoverOnHit(blockingUnit);
            triggerUnitsFlash([blockingUnit.id]);
            if (blockingUnit.hpCurrent <= 0) {
                setUnitStatus(blockingUnit, 'unconscious');
                syncSurroundedStatuses();
            }
        }
    }
}

function getLassoPullDestinationTile(attacker, defender) {
    if (!attacker || !defender) return null;
    const stepX = Math.sign(attacker.x - defender.x);
    const stepY = Math.sign(attacker.y - defender.y);
    if (stepX === 0 && stepY === 0) return null;
    const destX = defender.x + stepX;
    const destY = defender.y + stepY;
    if (destX === attacker.x && destY === attacker.y) return null;
    if (destX < 0 || destX >= GRID_SIZE || destY < 0 || destY >= GRID_SIZE) return null;
    if (!canUnitStepOnEmptyTile(defender, destX, destY)) return null;
    if (isColumnTile(destX, destY) || isObstacleTile(destX, destY)) return null;
    if (!canUnitMoveToHazardTile(defender, destX, destY)) return null;
    const occupied = getAllLivingBattleUnits().some(u => u.id !== defender.id && u.x === destX && u.y === destY);
    return occupied ? null : { x: destX, y: destY };
}

// --- 5. Action Formatting & Core Attack Resolution ---
function formatActionResultLines(unitName, actionLabel, targetEntries = []) {
    const header = `${unitName} used ${actionLabel}.`;
    const entries = Array.isArray(targetEntries) ? targetEntries : [];
    if (entries.length === 0) return header;

    const detailLines = entries.map(entry => {
        const interceptPrefix = entry.interceptPrefix || '';
        const targetLabel = entry.targetName || 'Target';
        const hitLabel = entry.hitLabel || '100%';
        let outcomePart = entry.outcome || 'miss!';
        if (['missed', 'misses', 'evaded', 'misses/evaded'].includes(outcomePart)) outcomePart = 'miss!';
        else if (['blocked', 'blocked!', 'block'].includes(outcomePart)) outcomePart = 'block!';
        else if (['resisted', 'resist'].includes(outcomePart)) outcomePart = 'resist!';

        const signPart = (typeof entry.zodiacGrad === 'number' && entry.zodiacGrad !== 0)
            ? (entry.zodiacGrad > 0 ? ' [weak].' : ' [resist].')
            : '';
        const hpPart = entry.hpText ? ` [${entry.hpText}]` : '';
        const hitLine = `${targetLabel} [${hitLabel}]: ${outcomePart}${signPart}${hpPart}`;
        return interceptPrefix ? `${interceptPrefix.trim()}\n${hitLine}` : hitLine;
    });

    return `${header}\n${detailLines.join('\n')}`;
}

function executeAttack(attacker, defender) {
    if (gameState.activeActionData && typeof getEffectiveMonkActionData === 'function') {
        gameState.activeActionData = getEffectiveMonkActionData(attacker, gameState.activeActionData);
    }
    if (gameState.activeActionData && typeof getEffectiveJoukaActionData === 'function') {
        gameState.activeActionData = getEffectiveJoukaActionData(attacker, gameState.activeActionData);
    }
    if (gameState.activeActionData?.type === 'mf_elemental_wall' && !gameState.activeActionData._wallExpanded) {
        return executeMagicFencerWall(attacker, defender, { ...gameState.activeActionData, _wallExpanded: true });
    }
    if (gameState.activeActionData?.type === 'mf_circular_control' && !gameState.activeActionData._circleExpanded) {
        return executeMagicFencerCircularControl(attacker, { ...gameState.activeActionData, _circleExpanded: true });
    }

    let wasInterceptedByProtect = false;
    let protectInterceptPrefix = '';

    const kagemushaInterceptor = typeof resolveKagemushaSwapInterceptor === 'function'
        ? resolveKagemushaSwapInterceptor(attacker, defender, gameState.activeActionData)
        : null;
    if (kagemushaInterceptor) {
        const originalDefenderName = defender.name;
        defender = kagemushaInterceptor;
        wasInterceptedByProtect = true;
        triggerUnitsFlash([defender.id]);
        protectInterceptPrefix = `[Kagemusha: ${defender.name} swapped positions with ${originalDefenderName} and took their place!] `;
        recordTurnEvent(`${defender.name} triggered Kagemusha, swapping places with ${originalDefenderName} at (${defender.x}, ${defender.y})!`);
    }

    const currentTurnToken = `${gameState.aiTurnNumber || 0}:${attacker?.id || ''}`;
    if (attacker && !isUnitUnconscious(attacker) && attacker.tpChargedTurnId !== currentTurnToken) {
        const tpCost = getEffectiveActionTpCost(attacker, gameState.activeActionData);
        spendUnitTp(attacker, tpCost);
        attacker.tpChargedTurnId = currentTurnToken;
    }

    if (attacker && !isUnitUnconscious(attacker) && gameState.activeActionData) {
        const actRef = gameState.activeActionData;
        const grantsOverflow = Boolean(
            (typeof actRef.grantOverflowPoints === 'number' && actRef.grantOverflowPoints > 0) ||
            ['weapon_rend', 'shield_rend', 'sword_rend', 'mind_rend'].includes(actRef.actionId) ||
            ['Weapon Rend', 'Shield Rend', 'Sword Rend', 'Mind Rend'].includes(actRef.name)
        );
        if (grantsOverflow) {
            const addOv = typeof actRef.grantOverflowPoints === 'number' ? actRef.grantOverflowPoints : 1;
            const newOvCount = addUnitTpOverflow(attacker, addOv);
            recordTurnEvent(`${attacker.name} gained +${addOv} Overflow point${addOv === 1 ? '' : 's'} (now Overflow (${newOvCount})).`);
        }
    }

    const isOffensiveAttack = Boolean(
        attacker && defender && !areUnitsTeammates(attacker, defender) &&
        !(gameState.activeActionData && gameState.activeActionData.element === 'heal' && !isUnitUndead(defender)) &&
        !(gameState.activeActionData && (gameState.activeActionData.type === 'bard_song_buff' || gameState.activeActionData.type === 'buff_pdef'))
    );

    const applyFullDefenseAttackedTrigger = () => {
        if (!isOffensiveAttack || !defender || isUnitUnconscious(defender) || !defender.fullDefenseActive) return '';
        const dStats = computeCharacterStats(defender);
        const dMaxHp = (defender.faction === 'enemy' || defender.faction === 'south_ai') ? (defender.hpMax || dStats.hp) : dStats.hp;
        const hpGain = Math.max(1, Math.ceil(dMaxHp * 0.10));
        const actGain = 10;
        const prevHp = typeof defender.hpCurrent === 'number' ? defender.hpCurrent : dMaxHp;
        defender.hpCurrent = Math.min(dMaxHp, prevHp + hpGain);
        const actualHp = Math.max(0, defender.hpCurrent - prevHp);
        defender.actionBar = (defender.actionBar || 0) + actGain;
        return ` [Full Defense: +${actualHp} HP, +${actGain} Action]`;
    };

    triggerUnitsFlash([defender.id]);
    faceUnitTowardTile(attacker, defender.x, defender.y);

    if (gameState.activeActionData?.turnTargetAway) {
        const awayPlan = getBunshinAwayFacingPlan(attacker, defender);
        if (!awayPlan.valid) {
            const blockedMsg = `Used ${gameState.activeActionData.name || 'Bunshin no Jutsu'} → No empty tile in the away direction!`;
            recordTurnEvent(blockedMsg);
            return blockedMsg;
        }
        defender.facing = awayPlan.dir;
    }

    const weaponItem = getEffectiveMagicFencerWeapon(attacker, gameState.activeActionData);
    const weaponType = (weaponItem && weaponItem.weaponType) ? WEAPON_TYPES[weaponItem.weaponType] : getUnitMainWeaponType(attacker);

    const sizeScaling = getWeaponSizeTpAndDamageScaling(attacker, gameState.activeActionData);
    const weaponSizeDamageMult = sizeScaling.damageMult;
    if (sizeScaling.grantsSpeedGrad) {
        attacker.weaponSizeSpeedMod = (attacker.weaponSizeSpeedMod || 0) + 1;
        if (typeof invalidateCharacterStatsCache === 'function' && attacker.id) invalidateCharacterStatsCache(attacker.id);
    }

    let selfHpCostNote = '';
    const selfHpCostPct = gameState.activeActionData && typeof gameState.activeActionData.selfHpCostPct === 'number'
        ? gameState.activeActionData.selfHpCostPct
        : 0;
    if (selfHpCostPct > 0 && attacker && !isUnitUnconscious(attacker)) {
        const preAttStats = computeCharacterStats(attacker);
        const attMaxHp = (attacker.faction === 'enemy' || attacker.faction === 'south_ai')
            ? (attacker.hpMax || preAttStats.hp || 60)
            : (preAttStats.hp || attacker.baseStats?.hp || 60);
        const rawSelfDmg = Math.max(1, Math.ceil(attMaxHp * selfHpCostPct));
        const survSelfCost = consumeSurvivorOnLethalDamage(attacker, rawSelfDmg);
        const actualSelfDmg = survSelfCost.triggered ? survSelfCost.finalDmg : rawSelfDmg;
        if (!survSelfCost.triggered) {
            attacker.hpCurrent = Math.max(0, (attacker.hpCurrent ?? attMaxHp) - actualSelfDmg);
        }
        if (typeof invalidateCharacterStatsCache === 'function' && attacker.id) invalidateCharacterStatsCache(attacker.id);
        selfHpCostNote = ` [${attacker.name} takes ${actualSelfDmg} self-damage]`;
        if (!survSelfCost.triggered && attacker.hpCurrent <= 0) {
            setUnitProtectStacks(attacker, 0);
            setUnitStatus(attacker, 'unconscious');
            syncSurroundedStatuses();
            const actionNameKo = gameState.activeActionData?.name || 'Rage Fist';
            const koSelfText = formatActionResultLines(attacker.name, actionNameKo, [{
                targetName: defender.name,
                hitLabel: '100%',
                outcome: `collapses from self-damage before striking${selfHpCostNote}`,
                zodiacGrad: 0
            }]);
            recordTurnEvent(koSelfText);
            return koSelfText;
        }
    }

    const hitInfo = calculateHitChance(attacker, defender);
    const hitChance = hitInfo.hitChance;
    const hitDisplay = hitInfo.displayLabel;
    const roll = Math.random() * 100;
    let actionOutcomeText = '';
    let defStats = computeCharacterStats(defender);

    if (roll < hitChance) {
        const activeActForMirror = gameState.activeActionData;
        const isSingleTargetSkill = Boolean(
            activeActForMirror &&
            !activeActForMirror.isBasic &&
            activeActForMirror.pattern !== 'bomb' &&
            activeActForMirror.pattern !== 'field' &&
            activeActForMirror.pattern !== 'self_aura' &&
            activeActForMirror.pattern !== 'ray' &&
            !activeActForMirror.isRay &&
            !activeActForMirror.isBasicPierce &&
            !(typeof activeActForMirror.pierce === 'number' && activeActForMirror.pierce > 0) &&
            !activeActForMirror._wallExpanded &&
            !activeActForMirror._circleExpanded &&
            !['mf_elemental_wall', 'mf_circular_control', 'aoe_loud_cracker', 'aoe_distract', 'physicist_schwarzschild', 'physicist_supermassive', 'physicist_accretion'].includes(activeActForMirror.type)
        );
        const isMagicSkill = Boolean(
            isSingleTargetSkill &&
            (activeActForMirror.type === 'magic' || (unitHasJoukaNoYa(attacker) && isBowRequiringSkill(attacker, activeActForMirror)))
        );
        const defenderHasReflect = Boolean(
            defender && (hasUnitStatus(defender, 'reflect') || hasEquippedPassiveEffect(defender, 'geomancer_bagua_mirror'))
        );
        if (isMagicSkill && defender && attacker && defender.id !== attacker.id && !isUnitUnconscious(defender) && defenderHasReflect) {
            const mirroredFromName = defender.name;
            defender = attacker;
            defStats = computeCharacterStats(defender);
            wasInterceptedByProtect = true;
            triggerUnitsFlash([defender.id]);
            protectInterceptPrefix = `[Reflect: ${mirroredFromName} reflected ${activeActForMirror.name || 'the magic skill'} back onto ${defender.name}!] `;
            recordTurnEvent(`${mirroredFromName}'s Reflect bounced ${activeActForMirror.name || 'the magic skill'} back onto ${defender.name}!`);
        }

        const protectProc = typeof resolveProtectInterceptor === 'function'
            ? resolveProtectInterceptor(attacker, defender, gameState.activeActionData)
            : null;
        if (protectProc && protectProc.interceptor) {
            const originalDefenderName = defender.name;
            defender = protectProc.interceptor;
            defStats = computeCharacterStats(defender);
            wasInterceptedByProtect = true;
            triggerUnitsFlash([defender.id]);
            protectInterceptPrefix = protectProc.usedDefensiveStance
                ? `[Defensive Stance: ${defender.name} intercepted the hit meant for ${originalDefenderName} without spending Protect (Defensive Stance removed from ${originalDefenderName})!] `
                : `[Protect (${protectProc.stacks}): ${defender.name} intercepted the hit meant for ${originalDefenderName} (${protectProc.remainingStacks > 0 ? `Protect (${protectProc.remainingStacks}) remaining` : 'Protect stacks depleted'})!] `;
        }

        clearCoverOnHit(defender);

        const effectiveWeaponDmgType = weaponItem && weaponItem.slot === 'weapon'
            ? getWeaponDamageType(weaponType, weaponItem)
            : (weaponType ? weaponType.damageType : null);
        const isJoukaBowSkill = Boolean(gameState.activeActionData && unitHasJoukaNoYa(attacker) && isBowRequiringSkill(attacker, gameState.activeActionData));
        const isMizukoKuyou = Boolean(!isJoukaBowSkill && gameState.activeActionData?.subType === 'itako_mizuko_kuyou');
        const isMagic = isJoukaBowSkill
            ? true
            : (isMizukoKuyou
                ? false
                : (gameState.activeActionData
                    ? (gameState.activeActionData.type === 'magic')
                    : (effectiveWeaponDmgType ? effectiveWeaponDmgType === 'magic' : ['Mage', 'Cleric', 'Astrologer', 'Elementarist'].includes(attacker.class))));

        const isSelfTargetAction = attacker && defender && attacker.id === defender.id;
        const selfTakesDamage = isSelfTargetAction && isUnitUndead(attacker) && Boolean(gameState.activeActionData?.element === 'heal');
        const keepsInvisibility = Boolean(gameState.activeActionData?.preservesInvisibility) && !selfTakesDamage;
        if (!keepsInvisibility && (!isSelfTargetAction || selfTakesDamage)) {
            revealInvisibleUnit(attacker, 'used an action');
        }

        const rawActionMult = gameState.activeActionData ? getEffectiveActionMultiplier(attacker, gameState.activeActionData) : 1.0;
        const mult = rawActionMult * weaponSizeDamageMult;
        const costMp = getEffectiveActionMpCost(attacker, gameState.activeActionData);
        if (attacker.faction === 'player' && costMp > 0) {
            attacker.mpCurrent = Math.max(0, (attacker.mpCurrent || 0) - costMp);
        }

        const isBasicAttack = !gameState.activeActionData;
        const actionName = isBasicAttack ? 'Basic Attack' : (gameState.activeActionData.name || 'Action');

        // Special Non-Damage Utility Commands
        if (gameState.activeActionData && (gameState.activeActionData.subType === 'cleric_bestow' || gameState.activeActionData.actionId === 'cleric_bestow')) {
            const tpGain = typeof gameState.activeActionData.bestowTp === 'number' ? gameState.activeActionData.bestowTp : 1;
            const actGain = typeof gameState.activeActionData.bestowAction === 'number' ? gameState.activeActionData.bestowAction : 5;
            const maxDefTp = getUnitMaxTp(defender);
            const rawNextTp = getUnitCurrentTp(defender) + tpGain;
            defender.tpCurrent = Math.min(maxDefTp, rawNextTp);
            if (rawNextTp > maxDefTp) addUnitTpOverflow(defender, rawNextTp - maxDefTp);
            syncUnitTpFlowStatuses(defender);
            defender.actionBar = (defender.actionBar || 0) + actGain;
            actionOutcomeText = formatActionResultLines(attacker.name, actionName, [{
                targetName: defender.name, hitLabel: hitDisplay, outcome: `bestows +${tpGain} TP and +${actGain}% Action`, zodiacGrad: 0
            }]);
            recordTurnEvent(actionOutcomeText);
            return actionOutcomeText;
        }

        if (gameState.activeActionData?.grantsSurvivor) {
            const granted = grantSurvivorStatus(defender);
            actionOutcomeText = formatActionResultLines(attacker.name, actionName, [{
                targetName: defender.name, hitLabel: hitDisplay, outcome: granted ? 'grants Survivor' : 'cannot gain Survivor', zodiacGrad: 0
            }]);
            recordTurnEvent(actionOutcomeText);
            return actionOutcomeText;
        }

        if (gameState.activeActionData?.removesNegativeDebuffs) {
            revealInvisibleUnit(defender, 'was hit');
            const clearedList = [];
            if (defender.buffCounters && typeof defender.buffCounters === 'object') {
                Object.keys(defender.buffCounters).forEach(bKey => {
                    const bEntry = defender.buffCounters[bKey];
                    if (bEntry && (bEntry.kind === 'debuff' || Number(bEntry.change ?? 0) < 0)) {
                        delete defender.buffCounters[bKey];
                        clearedList.push(bEntry.name || bEntry.tag || bKey);
                    }
                });
            }
            if (typeof invalidateCharacterStatsCache === 'function' && defender.id) invalidateCharacterStatsCache(defender.id);
            syncSurroundedStatuses();
            actionOutcomeText = formatActionResultLines(attacker.name, gameState.activeActionData.name || 'Kami Oroshi', [{
                targetName: defender.name, hitLabel: hitDisplay, outcome: clearedList.length > 0 ? `removes negative buffs (${clearedList.join(', ')})` : 'removes no negative buffs', zodiacGrad: 0
            }]);
            recordTurnEvent(actionOutcomeText);
            return actionOutcomeText;
        }

        if (gameState.activeActionData?.removesNegativeStatuses && gameState.activeActionData.element !== 'heal') {
            revealInvisibleUnit(defender, 'was hit');
            const clearedList = [];
            if (Array.isArray(defender.statusEffects)) {
                defender.statusEffects.filter(stKey => {
                    const stDef = STATUS_EFFECTS[stKey];
                    return stDef && stDef.type === 'negative' && !isInherentUnitStatus(defender, stKey);
                }).forEach(stKey => {
                    removeStatusFromUnit(defender, stKey);
                    clearedList.push(STATUS_EFFECTS[stKey]?.name || stKey);
                });
            }
            if (defender.status && STATUS_EFFECTS[defender.status]?.type === 'negative' && defender.status !== 'unconscious' && !isInherentUnitStatus(defender, defender.status)) {
                const prevSt = defender.status;
                removeStatusFromUnit(defender, prevSt);
                const label = STATUS_EFFECTS[prevSt]?.name || prevSt;
                if (!clearedList.includes(label)) clearedList.push(label);
            }
            if (defender.buffCounters && typeof defender.buffCounters === 'object') {
                Object.keys(defender.buffCounters).forEach(bKey => {
                    const bEntry = defender.buffCounters[bKey];
                    if (bEntry && bEntry.kind === 'debuff') {
                        delete defender.buffCounters[bKey];
                        const label = bEntry.name || bKey;
                        if (!clearedList.includes(label)) clearedList.push(label);
                    }
                });
            }
            if (typeof invalidateCharacterStatsCache === 'function' && defender.id) invalidateCharacterStatsCache(defender.id);
            syncSurroundedStatuses();
            actionOutcomeText = formatActionResultLines(attacker.name, gameState.activeActionData.name || 'Cleanse', [{
                targetName: defender.name, hitLabel: hitDisplay, outcome: clearedList.length > 0 ? `clears ${clearedList.join(', ')}` : 'clears no negative statuses', zodiacGrad: 0
            }]);
            recordTurnEvent(actionOutcomeText);
            return actionOutcomeText;
        }

        if (gameState.activeActionData && typeof gameState.activeActionData.selfPdefBuffGrads === 'number' && !isUnitUnconscious(attacker)) {
            buffdebuff(attacker, 'pdef', gameState.activeActionData.selfPdefBuffGrads, 2);
        }

        const attStats = computeCharacterStats(attacker);
        const actionElements = getEffectiveDamageElementList(attacker, gameState.activeActionData);
        const atkEl = getAttackElement(attacker, gameState.activeActionData);
        const zodiacGrad = actionElements.length > 0
            ? actionElements.reduce((sum, elItem) => sum + getZodiacElementGrad(elItem, defender, attacker), 0)
            : getZodiacElementGrad(atkEl, defender, attacker);

        const isHealElement = atkEl && atkEl.id === 'heal';
        const isLightElement = atkEl && atkEl.id === 'light';
        const isDarkElement = atkEl && atkEl.id === 'dark';
        const targetIsUndeadHit = Boolean(defender && isUnitUndead(defender));
        const isHealingCommand = Boolean(gameState.activeActionData && gameState.activeActionData.element === 'heal');
        const wouldHealTarget = Boolean(((isHealElement || isHealingCommand) && !targetIsUndeadHit) || (isDarkElement && targetIsUndeadHit));

        // Block / Resist Check
        const actionIsBlockable = canActionBeBlocked(attacker, gameState.activeActionData);
        const physFlankEval = (!isMagic && actionIsBlockable)
            ? getFlankingBonus({ x: attacker.x, y: attacker.y }, defender)
            : { angleType: 'front', hitGrads: 0, critGrads: 0, blockGrads: 0, unblockable: false };
        const sharedLineBlock = (!isMagic && actionIsBlockable && !physFlankEval.unblockable)
            ? getUnitedWeStandEffectiveBlockPct(defender, defStats.block || 0)
            : (defStats.block || 0);
        const adjustedPhysBlock = (!actionIsBlockable || physFlankEval.unblockable)
            ? 0
            : Math.min(100, Math.max(0, sharedLineBlock + calcGradPercent(physFlankEval.blockGrads || 0)));
        const blockChance = wouldHealTarget
            ? 0
            : (isMagic ? Math.min(100, Math.max(0, defStats.resist || 0)) : adjustedPhysBlock);

        if (blockChance > 0 && (Math.random() * 100) < blockChance) {
            const recoveryNote = applyFullDefenseAttackedTrigger();
            actionOutcomeText = formatActionResultLines(attacker.name, actionName, [{
                interceptPrefix: protectInterceptPrefix,
                targetName: defender.name,
                hitLabel: hitDisplay,
                outcome: `${isMagic ? 'resist!' : 'block!'}${recoveryNote}`,
                zodiacGrad: 0,
                hpText: getTargetHpFractionText(defender)
            }]);
            recordTurnEvent(actionOutcomeText);
            return actionOutcomeText;
        }

        // Revive / Hotoke Oroshi
        if (isHotokeOroshiAction(gameState.activeActionData)) {
            if (isUnitUnconscious(defender)) {
                if (isUnitUndead(defender)) {
                    defender.hpCurrent = 0;
                    setUnitStatus(defender, 'unconscious');
                    syncSurroundedStatuses();
                    actionOutcomeText = formatActionResultLines(attacker.name, actionName, [{
                        targetName: defender.name, hitLabel: hitDisplay, outcome: 'cannot be revived (Undead)', zodiacGrad: 0
                    }]);
                    recordTurnEvent(actionOutcomeText);
                    return actionOutcomeText;
                }
                const defMaxHp = (defender.faction === 'enemy' || defender.faction === 'south_ai') ? (defender.hpMax || defStats.hp) : defStats.hp;
                const revivePct = typeof gameState.activeActionData.reviveHpPct === 'number' ? gameState.activeActionData.reviveHpPct : 0.10;
                setUnitStatus(defender, 'healthy');
                defender.hpCurrent = Math.max(1, Math.ceil(defMaxHp * revivePct));
                syncSurroundedStatuses();
                actionOutcomeText = formatActionResultLines(attacker.name, actionName, [{
                    interceptPrefix: protectInterceptPrefix, targetName: defender.name, hitLabel: hitDisplay, outcome: `revives for ${defender.hpCurrent} HP`, zodiacGrad: 0
                }]);
                recordTurnEvent(actionOutcomeText);
                return actionOutcomeText;
            }
            if (isUnitUndead(defender)) {
                const defMaxHp = (defender.faction === 'enemy' || defender.faction === 'south_ai') ? (defender.hpMax || defStats.hp) : defStats.hp;
                defender.hpCurrent = 0;
                setUnitProtectStacks(defender, 0);
                setUnitStatus(defender, 'unconscious');
                syncSurroundedStatuses();
                actionOutcomeText = formatActionResultLines(attacker.name, actionName, [{
                    interceptPrefix: protectInterceptPrefix, targetName: defender.name, hitLabel: hitDisplay, outcome: `instantly vanquishes Undead (${defMaxHp} HP)`, zodiacGrad: 0, hpText: getTargetHpFractionText(defender)
                }]);
                recordTurnEvent(actionOutcomeText);
                return actionOutcomeText;
            }
            actionOutcomeText = formatActionResultLines(attacker.name, actionName, [{
                targetName: defender.name, hitLabel: hitDisplay, outcome: 'no effect (target is neither K.O. nor Undead)', zodiacGrad: 0
            }]);
            recordTurnEvent(actionOutcomeText);
            return actionOutcomeText;
        }

        const isReviveSkill = Boolean(
            gameState.activeActionData &&
            (gameState.activeActionData.subType === 'cleric_raise' || gameState.activeActionData.actionId === 'cleric_raise' || typeof gameState.activeActionData.reviveHpPct === 'number')
        );
        if (isReviveSkill && isUnitUnconscious(defender)) {
            if (isUnitUndead(defender)) {
                defender.hpCurrent = 0;
                setUnitStatus(defender, 'unconscious');
                syncSurroundedStatuses();
                actionOutcomeText = formatActionResultLines(attacker.name, actionName, [{
                    targetName: defender.name, hitLabel: hitDisplay, outcome: 'knocks out (K.O.) due to Undead', zodiacGrad: 0
                }]);
                recordTurnEvent(actionOutcomeText);
                return actionOutcomeText;
            }
            const defMaxHp = (defender.faction === 'enemy' || defender.faction === 'south_ai') ? (defender.hpMax || defStats.hp) : defStats.hp;
            const revivePct = typeof gameState.activeActionData.reviveHpPct === 'number' ? gameState.activeActionData.reviveHpPct : 0.10;
            setUnitStatus(defender, 'healthy');
            defender.hpCurrent = Math.max(1, Math.ceil(defMaxHp * revivePct));
            syncSurroundedStatuses();
            actionOutcomeText = formatActionResultLines(attacker.name, actionName, [{
                targetName: defender.name, hitLabel: hitDisplay, outcome: `revives for ${defender.hpCurrent} HP`, zodiacGrad: 0
            }]);
            recordTurnEvent(actionOutcomeText);
            return actionOutcomeText;
        }

        // Healing Commands & Heal Element
        if (isHealingCommand && !isUnitUndead(defender)) {
            let healPotency = Math.max(1, Math.floor((attStats.mdef || 1) * mult * (0.9 + Math.random() * 0.2)));
            const hasDivineGrace = attacker.class === 'Cleric' || attacker.class === 'Yatiri' || getEquippedClassTraits(attacker).some(t => t.effect === 'divine_grace');
            if (hasDivineGrace) {
                healPotency = Math.ceil(healPotency * (1 + calcGradP(1 + getUnitTpOverflow(attacker))));
            }
            if (unitHasPartyRole(attacker, 'healer')) healPotency = Math.floor(healPotency * 1.05);

            revealInvisibleUnit(defender, 'was hit');
            const defMaxHp = (defender.faction === 'enemy' || defender.faction === 'south_ai') ? (defender.hpMax || defStats.hp) : defStats.hp;
            const beforeHp = defender.hpCurrent;
            defender.hpCurrent = Math.min(defMaxHp, defender.hpCurrent + healPotency);
            actionOutcomeText = formatActionResultLines(attacker.name, actionName, [{
                targetName: defender.name, hitLabel: hitDisplay, outcome: `heals for ${defender.hpCurrent - beforeHp} HP`, zodiacGrad: 0
            }]);
            recordTurnEvent(actionOutcomeText);
        } else if (isHealElement) {
            const defMaxHp = (defender.faction === 'enemy' || defender.faction === 'south_ai') ? (defender.hpMax || defStats.hp || 60) : (defStats.hp || defender.hpMax || 60);
            const isUndeadHealCmd = isHealingCommand && isUnitUndead(defender);
            const sourceStat = isUndeadHealCmd ? (attStats.mdef || 1) : (attStats.matk || 1);
            const targetMdefVal = isUndeadHealCmd ? Math.max(0, defStats.mdef || 0) : 0;
            let healPotency = Math.max(1, Math.floor(sourceStat * mult * (0.9 + Math.random() * 0.2)));
            if (isUndeadHealCmd && targetMdefVal > 0) {
                healPotency = Math.max(1, Math.floor(healPotency * (100 / (100 + targetMdefVal))));
            }
            const hasDivineGrace = attacker.class === 'Cleric' || getEquippedClassTraits(attacker).some(t => t.effect === 'divine_grace');
            if (hasDivineGrace && !isUnitUndead(defender)) {
                healPotency = Math.ceil(healPotency * (1 + calcGradP(1 + getUnitTpOverflow(attacker))));
            }

            revealInvisibleUnit(defender, 'was hit');
            if (isUnitUndead(defender)) {
                const undeadDmg = healPotency * 2;
                if (isHyoiGattaiActive(defender)) {
                    const hyoiRedirect = applyHyoiGattaiMpDamage(defender, undeadDmg);
                    actionOutcomeText = formatActionResultLines(attacker.name, actionName, [{
                        targetName: defender.name, hitLabel: hitDisplay, outcome: `drains ${hyoiRedirect.mpLost} MP${hyoiRedirect.deactivated ? ' (Kamizuke Shiki deactivated)' : ''}`, zodiacGrad: 0
                    }]);
                    recordTurnEvent(actionOutcomeText);
                    return actionOutcomeText;
                }
                if (hasManaShieldStatus(defender)) {
                    const msRedirect = applyManaShieldMpDamage(defender, undeadDmg);
                    actionOutcomeText = formatActionResultLines(attacker.name, actionName, [{
                        targetName: defender.name, hitLabel: hitDisplay, outcome: `drains ${msRedirect.mpLost} MP${msRedirect.removed ? ' (Mana Shield removed)' : ''}`, zodiacGrad: 0
                    }]);
                    recordTurnEvent(actionOutcomeText);
                    return actionOutcomeText;
                }
                const survRes = consumeSurvivorOnLethalDamage(defender, undeadDmg);
                if (!survRes.triggered) defender.hpCurrent = Math.max(0, defender.hpCurrent - undeadDmg);
                actionOutcomeText = formatActionResultLines(attacker.name, actionName, [{
                    targetName: defender.name, hitLabel: hitDisplay, outcome: `hits for ${survRes.finalDmg} damage`, zodiacGrad: 0
                }]);
                if (!survRes.triggered && defender.hpCurrent <= 0) {
                    setUnitStatus(defender, 'unconscious');
                    syncSurroundedStatuses();
                }
            } else {
                const beforeHp = defender.hpCurrent;
                defender.hpCurrent = Math.min(defMaxHp, defender.hpCurrent + Math.max(1, Math.floor(healPotency)));
                actionOutcomeText = formatActionResultLines(attacker.name, actionName, [{
                    targetName: defender.name, hitLabel: hitDisplay, outcome: `heals for ${defender.hpCurrent - beforeHp} HP`, zodiacGrad: 0
                }]);
            }
            recordTurnEvent(actionOutcomeText);
        } else {
            // Standard Physical / Magical Damage Resolution
            const roleAtkGrads = getRangeOrMeleeRoleAttackGrad(attacker, defender, gameState.activeActionData);
            const activeRoleAtkGrad = isMagic ? roleAtkGrads.matkGrad : roleAtkGrads.patkGrad;
            const zodiacMult = 1 + calcGradP(zodiacGrad + activeRoleAtkGrad);

            const useShieldBlockPatk = !isMagic && usesShieldBlockPatkCalculation(attacker, gameState.activeActionData);
            const rawPower = isMagic
                ? attStats.matk
                : (useShieldBlockPatk ? getShieldBlockAsPatkValue(attacker) : attStats.patk);
            const defenseVal = isMagic ? (defStats.mdef || 5) : (defStats.pdef || 5);

            const explicitCrit = gameState.activeActionData?.crit;
            const hasPhysicalWeapon = Boolean(weaponType && effectiveWeaponDmgType === 'physical');
            const weaponForbidsCrit = Boolean(weaponType && (weaponType.canCrit === false || isFirearmWeaponType(weaponType)));
            const canCrit = weaponForbidsCrit
                ? false
                : (explicitCrit === true ? true : (explicitCrit === false ? false : (!isMagic && (isBasicAttack || hasPhysicalWeapon))));

            const wasInvisibleWhenUsed = isUnitInvisible(attacker);
            const extraInvisCritGrads = (wasInvisibleWhenUsed && typeof gameState.activeActionData?.invisibleBonusCritGrads === 'number')
                ? gameState.activeActionData.invisibleBonusCritGrads : 0;
            const flankBonus = !isMagic
                ? getFlankingBonus({ x: attacker.x, y: attacker.y }, defender)
                : { angleType: 'front', hitGrads: 0, critGrads: 0, blockGrads: 0, unblockable: false };
            const extraBackCritGrads = (flankBonus.angleType === 'back' && typeof gameState.activeActionData?.backshotBonusCritGrads === 'number')
                ? gameState.activeActionData.backshotBonusCritGrads : 0;
            const quiverCritGrad = (hasAccessoryEffect(attacker, 'magic_quiver') && weaponType && getWeaponCategory(weaponType) === 'ranged') ? 1 : 0;
            const scopeCritGrad = (hasAccessoryEffect(attacker, 'scope') && getUnitCoverLevel(attacker) > 0) ? 1 : 0;

            const actionCritBonusPct = canCrit ? calcGradPercent((gameState.activeActionData?.bonusCritGrads || 0) + extraBackCritGrads + extraInvisCritGrads + quiverCritGrad + scopeCritGrad) : 0;
            const critChance = canCrit
                ? Math.min(100, Math.max(0, (attStats.crit ?? 5) + actionCritBonusPct + (gameState.activeActionData?.bonusCritPct || 0) + calcGradPercent(flankBonus.critGrads || 0)))
                : 0;
            const isCritical = canCrit && critChance > 0 && (Math.random() * 100) < critChance;
            const critMult = isCritical ? 1.5 : 1.0;

            revealInvisibleUnit(defender, 'was hit');
            const isNoDamageSkill = Boolean(gameState.activeActionData?.noDamage || gameState.activeActionData?.lassoPull || rawActionMult === 0);

            if (isDarkElement && targetIsUndeadHit && !isNoDamageSkill) {
                const healPower = Math.max(1, Math.floor((attStats.matk || 1) * mult * (0.9 + Math.random() * 0.2)));
                const defMaxHp = (defender.faction === 'enemy' || defender.faction === 'south_ai') ? (defender.hpMax || defStats.hp) : defStats.hp;
                const beforeHp = defender.hpCurrent;
                defender.hpCurrent = Math.min(defMaxHp, defender.hpCurrent + healPower);
                actionOutcomeText = formatActionResultLines(attacker.name, actionName, [{
                    targetName: defender.name, hitLabel: hitDisplay, outcome: `heals for ${defender.hpCurrent - beforeHp} HP`, zodiacGrad: 0
                }]);
                recordTurnEvent(actionOutcomeText);
                return actionOutcomeText;
            }

            const elevDmgAdv = (!isNoDamageSkill && typeof getElevationCombatAdvantage === 'function')
                ? getElevationCombatAdvantage(attacker, defender, gameState.activeActionData)
                : { damageGrads: 0 };
            const elevDamageMult = Math.max(0.25, 1 + (elevDmgAdv.damageGrads || 0) * 0.1);
            const lightUndeadMult = (isLightElement && targetIsUndeadHit) ? 1.5 : 1.0;
            const lowGravFalloffMult = !isNoDamageSkill ? getLowGravityRangeFalloffMultiplier(attacker, defender, gameState.activeActionData) : 1;
            const basePower = isNoDamageSkill ? 0 : Math.max(4, Math.round((rawPower * 4.5) - (defenseVal * 1.35)));
            let dmg = isNoDamageSkill ? 0 : Math.floor(basePower * mult * zodiacMult * critMult * lightUndeadMult * lowGravFalloffMult * elevDamageMult * (0.95 + Math.random() * 0.30));

            if (isHyoiGattaiActive(defender)) {
                const hyoiRedirect = applyHyoiGattaiMpDamage(defender, dmg);
                if (hyoiRedirect.mpLost > 0) clearCoverOnHit(defender);
                actionOutcomeText = formatActionResultLines(attacker.name, actionName, [{
                    targetName: defender.name, hitLabel: hitDisplay, outcome: `drains ${hyoiRedirect.mpLost} MP${hyoiRedirect.deactivated ? ' (Kamizuke Shiki deactivated)' : ''}`, zodiacGrad
                }]);
                recordTurnEvent(actionOutcomeText);
                return actionOutcomeText;
            }
            if (hasManaShieldStatus(defender)) {
                const msRedirect = applyManaShieldMpDamage(defender, dmg);
                if (msRedirect.mpLost > 0) clearCoverOnHit(defender);
                actionOutcomeText = formatActionResultLines(attacker.name, actionName, [{
                    targetName: defender.name, hitLabel: hitDisplay, outcome: `drains ${msRedirect.mpLost} MP${msRedirect.removed ? ' (Mana Shield removed)' : ''}`, zodiacGrad
                }]);
                recordTurnEvent(actionOutcomeText);
                return actionOutcomeText;
            }

            const baseRawKnockback = ((gameState.activeActionData && gameState.activeActionData.knockback) || (getUnitMainWeaponItem(attacker) && getUnitMainWeaponItem(attacker).knockback) || 0);
            const totalRawKnockback = isCritical ? Math.max(1, baseRawKnockback) : baseRawKnockback;
            const knockbackPower = wasInterceptedByProtect ? 0 : Math.max(0, Math.floor(Number(totalRawKnockback) || 0));

            const isAdjacentKnockbackToJuebu = Boolean(
                knockbackPower > 0 && attacker && defender && attacker.id !== defender.id && !isUnitUnconscious(defender) &&
                (Math.abs((attacker.x ?? 0) - (defender.x ?? 0)) + Math.abs((attacker.y ?? 0) - (defender.y ?? 0))) === 1 &&
                hasEquippedPassiveEffect(defender, 'mf_juebu_tuibu')
            );

            if (isAdjacentKnockbackToJuebu) {
                const reflectedDmg = dmg;
                const reflectedKb = knockbackPower;
                dmg = 0;

                pendingCounterSequenceQueue.push({
                    counterUnit: defender,
                    attackerUnit: attacker,
                    counterName: 'Juebu Tuibu',
                    applyConsequences: () => {
                        if (isUnitUnconscious(defender) || isUnitUnconscious(attacker)) return '';
                        revealInvisibleUnit(attacker, 'hit by Juebu Tuibu');
                        let outcomeDetail = '';
                        if (isHyoiGattaiActive(attacker)) {
                            const hyoiJb = applyHyoiGattaiMpDamage(attacker, reflectedDmg);
                            if (hyoiJb.mpLost > 0) clearCoverOnHit(attacker);
                            outcomeDetail = `${attacker.name} takes ${hyoiJb.mpLost} MP drain${hyoiJb.deactivated ? ' (Kamizuke Shiki deactivated)' : ''} and Knockback ${reflectedKb}!`;
                        } else if (hasManaShieldStatus(attacker)) {
                            const msJb = applyManaShieldMpDamage(attacker, reflectedDmg);
                            if (msJb.mpLost > 0) clearCoverOnHit(attacker);
                            outcomeDetail = `${attacker.name} takes ${msJb.mpLost} MP drain${msJb.removed ? ' (Mana Shield removed)' : ''} and Knockback ${reflectedKb}!`;
                        } else {
                            const survJb = consumeSurvivorOnLethalDamage(attacker, reflectedDmg);
                            const actualJbDmg = survJb.triggered ? survJb.finalDmg : reflectedDmg;
                            if (!survJb.triggered) attacker.hpCurrent = Math.max(0, (attacker.hpCurrent || 0) - actualJbDmg);
                            if (actualJbDmg > 0) clearCoverOnHit(attacker);
                            if (!survJb.triggered && attacker.hpCurrent <= 0) {
                                setUnitProtectStacks(attacker, 0);
                                setUnitStatus(attacker, 'unconscious');
                                syncSurroundedStatuses();
                            }
                            outcomeDetail = `${attacker.name} takes ${actualJbDmg} damage and Knockback ${reflectedKb}!`;
                        }
                        if (!isUnitUnconscious(attacker)) applyKnockbackDisplacement(defender, attacker, reflectedKb, reflectedDmg);
                        logMessage(`[Juebu Tuibu: ${outcomeDetail}]`);
                        recordTurnEvent(`[Juebu Tuibu: ${outcomeDetail}]`);
                        return outcomeDetail;
                    }
                });
            } else {
                const survHitRes = consumeSurvivorOnLethalDamage(defender, dmg);
                if (survHitRes.triggered) dmg = survHitRes.finalDmg;
                else defender.hpCurrent = Math.max(0, defender.hpCurrent - dmg);

                if (dmg > 0) {
                    clearCoverOnHit(defender);
                    removeMistBodyStatus(defender, 'took damage');
                    wakeUnitFromSleep(defender, 'took damage');
                    const isPhysOrBasicHit = Boolean(isBasicAttack || !isMagic || isPhysicalBasicOrSkillAction(attacker, gameState.activeActionData));
                    breakCharmOnDamage(defender, isPhysOrBasicHit);

                    if (defender && !isUnitUnconscious(defender) && hasEquippedPassiveEffect(defender, 'ninpou_kazumigaeshi')) {
                        pendingCounterSequenceQueue.push({
                            counterUnit: defender,
                            attackerUnit: attacker,
                            counterName: 'Ninpou: Kazumigaeshi',
                            applyConsequences: () => {
                                if (isUnitUnconscious(defender)) return '';
                                grantMistBodyStatus(defender, 0);
                                logMessage(`${defender.name}'s Ninpou: Kazumigaeshi triggers → Gained Mist Body!`);
                                recordTurnEvent(`${defender.name}'s Ninpou: Kazumigaeshi granted Mist Body`);
                                return `${defender.name} gained Mist Body!`;
                            }
                        });
                    }
                }
                if (!wasInterceptedByProtect && dmg > 0) {
                    triggerPlagueDoctorAutoPotion(defender, attacker, dmg);
                    triggerKnightCounterBash(defender, attacker, dmg);
                    if (!isMagic) triggerPlagueDoctorMiasmaCounter(defender, attacker);
                }
            }

            if (!gameState.activeActionData?.noTurnTarget) {
                const faceOrigin = gameState.activeActionData?.conduitOriginPos || attacker;
                faceUnitTowardTile(defender, faceOrigin.x, faceOrigin.y);
            }

            // Secondary Status, Debuff, Rend, Break & Vial Effects
            if (gameState.activeActionData) {
                const actD = gameState.activeActionData;
                const dur = typeof actD.buffTurns === 'number' ? actD.buffTurns : 2;
                if (typeof actD.patkDebuffGrads === 'number' && !isUnitUnconscious(defender)) buffdebuff(defender, 'patk', actD.patkDebuffGrads, dur);
                if (typeof actD.matkDebuffGrads === 'number' && !isUnitUnconscious(defender)) buffdebuff(defender, 'matk', actD.matkDebuffGrads, dur);
                if (typeof actD.moveDebuff === 'number' && !isUnitUnconscious(defender)) buffdebuff(defender, 'move', actD.moveDebuff, dur);
                if (typeof actD.selfSpeedBuffGrads === 'number' && !isUnitUnconscious(attacker)) buffdebuff(attacker, 'speed', actD.selfSpeedBuffGrads, dur);

                if (actD.rendSlot && !isUnitUnconscious(defender) && typeof rend === 'function') {
                    const rendChance = typeof actD.rendChance === 'number' ? actD.rendChance : 100;
                    const slotLabel = actD.rendSlot === 'offHand' ? 'Off-Hand' : (actD.rendSlot.charAt(0).toUpperCase() + actD.rendSlot.slice(1));
                    if (Math.random() * 100 < rendChance) {
                        const rendRes = rend(defender, actD.rendSlot, actD.rendTurns || 2);
                        if (rendRes.applied) recordTurnEvent(`${attacker.name} rent ${defender.name}'s ${slotLabel} for ${rendRes.turns} turns!`);
                    }
                }
                if (actD.breakSlot && !isUnitUnconscious(defender) && typeof breakEquipment === 'function') {
                    const breakRes = breakEquipment(defender, actD.breakSlot);
                    const slotLabel = actD.breakSlot === 'offHand' ? 'Off-Hand' : (actD.breakSlot.charAt(0).toUpperCase() + actD.breakSlot.slice(1));
                    if (breakRes.broken) recordTurnEvent(`${attacker.name} broke ${defender.name}'s ${slotLabel}!`);
                }

                if (actD.fullShear && !isUnitUnconscious(defender)) {
                    if (attacker && attacker.id === defender.id) {
                        attacker.tempTurnMoveBonus = (attacker.tempTurnMoveBonus || 0) + 3;
                        if (typeof invalidateCharacterStatsCache === 'function' && attacker.id) invalidateCharacterStatsCache(attacker.id);
                    } else {
                        defender.fullShearActive = true;
                        if (typeof invalidateCharacterStatsCache === 'function' && defender.id) invalidateCharacterStatsCache(defender.id);
                    }
                }

                const alchemistStatusBonusPct = getAlchemistStatusChanceBonusPct(attacker);
                const equippedVial = getEquippedVialAccessory(attacker);
                const hasPurePhysicalWeapon = Boolean(weaponType && effectiveWeaponDmgType === 'physical');
                if (isBasicAttack && hasPurePhysicalWeapon && equippedVial && !isUnitUnconscious(defender)) {
                    const chance = Math.min(100, (equippedVial.inflictChance || 0) + alchemistStatusBonusPct);
                    const statusKey = equippedVial.vialStatus;
                    if (chance > 0 && statusKey && (Math.random() * 100) < chance) {
                        const coatRes = shouldPreventInflictedStatusWithCoating(defender, statusKey, true);
                        if (!coatRes.prevented) {
                            if (statusKey === 'undead') removeSurvivorStatus(defender);
                            if (!Array.isArray(defender.statusEffects)) defender.statusEffects = [];
                            if (!defender.statusEffects.includes(statusKey)) defender.statusEffects.push(statusKey);
                            recordNegativeStatusApplied(defender, statusKey);
                            applyAlchemistOnStatusInflicted(attacker, defender, statusKey);
                        }
                    }
                }

                const equippedWpnId = weaponType?.id || getUnitMainWeaponType(attacker)?.id || null;
                const vialOrPoisonStatus = actD.inflictVialOrPoison ? (equippedVial?.vialStatus || 'poison') : null;
                const skillStatusKey = actD.inflictStatus || vialOrPoisonStatus ||
                    (equippedWpnId === 'bow' ? actD.bowInflictStatus : null) ||
                    (equippedWpnId === 'crossbow' ? actD.crossbowInflictStatus : null);
                const rawSkillChance = Number(actD.statusChance ?? actD.inflictChance);
                const effectiveSkillStatusChance = Math.min(100, (Number.isFinite(rawSkillChance) ? rawSkillChance : 100) + alchemistStatusBonusPct);

                if (skillStatusKey && (effectiveSkillStatusChance >= 100 || (Math.random() * 100) < effectiveSkillStatusChance) && !isUnitUnconscious(defender)) {
                    try {
                        if (skillStatusKey === 'charm') {
                            const charmTurns = typeof actD.inflictStatusTurns === 'number' ? actD.inflictStatusTurns : null;
                            const charmRes = applyCharmStatusEffect(attacker, defender, charmTurns);
                            if (charmRes.applied) applyAlchemistOnStatusInflicted(attacker, defender, 'charm');
                            else if (charmRes.reason === 'gender_mismatch') {
                                recordTurnEvent(`${attacker.name}'s Charm had no effect on ${defender.name} (incompatible gender).`);
                            }
                        } else {
                            const isPhysInflict = isPhysicalBasicOrSkillAction(attacker, actD);
                            const coatRes = shouldPreventInflictedStatusWithCoating(defender, skillStatusKey, isPhysInflict);
                            if (!coatRes.prevented) {
                                if (skillStatusKey === 'undead') removeSurvivorStatus(defender);
                                if (skillStatusKey === 'low_gravity') {
                                    applyTimedStatusEffect(defender, 'low_gravity', Number(actD.inflictStatusTurns) || 2, { lowGravityN: Number(actD.lowGravityN ?? actD.inflictStatusVal ?? 2) });
                                } else if (typeof actD.inflictStatusTurns === 'number') {
                                    applyTimedStatusEffect(defender, skillStatusKey, actD.inflictStatusTurns);
                                } else {
                                    if (!Array.isArray(defender.statusEffects)) defender.statusEffects = [];
                                    if (!defender.statusEffects.includes(skillStatusKey)) defender.statusEffects.push(skillStatusKey);
                                    recordNegativeStatusApplied(defender, skillStatusKey);
                                }
                                applyAlchemistOnStatusInflicted(attacker, defender, skillStatusKey);
                                if (Number(actD.inflictStatusTurns) > 1 && defender.statusEffectTurns) {
                                    defender.statusEffectTurns[skillStatusKey] = -(Number(actD.inflictStatusTurns) - 1);
                                }
                                if (typeof invalidateCharacterStatsCache === 'function' && defender.id) invalidateCharacterStatsCache(defender.id);
                            }
                        }
                    } catch (statusErr) {
                        console.error('[inflictStatus error]', statusErr);
                        logMessage(`Warning: Status ${skillStatusKey} failed (${statusErr?.message || statusErr})`);
                    }
                }
            }

            let recoilSuffix = '';
            const recoilRatio = gameState.activeActionData && typeof gameState.activeActionData.recoilDamageRatio === 'number'
                ? gameState.activeActionData.recoilDamageRatio : 0;
            if (recoilRatio > 0 && dmg > 0 && attacker && !isUnitUnconscious(attacker)) {
                const rawRecoil = Math.floor(dmg * recoilRatio);
                if (rawRecoil > 0) {
                    if (hasManaShieldStatus(attacker)) {
                        const msRecoil = applyManaShieldMpDamage(attacker, rawRecoil);
                        recoilSuffix = ` [${attacker.name} takes ${msRecoil.mpLost} recoil MP drain${msRecoil.removed ? ' (Mana Shield removed)' : ''}]`;
                    } else {
                        const survRecoil = consumeSurvivorOnLethalDamage(attacker, rawRecoil);
                        const actualRecoil = survRecoil.triggered ? survRecoil.finalDmg : rawRecoil;
                        if (!survRecoil.triggered) attacker.hpCurrent = Math.max(0, (attacker.hpCurrent || 0) - actualRecoil);
                        recoilSuffix = ` [${attacker.name} takes ${actualRecoil} recoil damage]`;
                        if (!survRecoil.triggered && attacker.hpCurrent <= 0) {
                            setUnitProtectStacks(attacker, 0);
                            setUnitStatus(attacker, 'unconscious');
                            syncSurroundedStatuses();
                        }
                    }
                }
            }

            if ((gameState.activeActionData?.subType === 'mf_huo_ke' || gameState.activeActionData?.subType === 'mf_muxing_ke') && attacker && !isUnitUnconscious(attacker)) {
                setUnitWuXingStatus(attacker, true, 'Creation');
            }
            if (gameState.activeActionData?.subType === 'cangaceiro_duck_and_cover' && attacker && !isUnitUnconscious(attacker)) {
                applyTimedStatusEffect(attacker, 'invisible', 2);
            }

            let rollSuffix = '';
            if (gameState.activeActionData?.subType === 'cangaceiro_shoot_and_roll' && attacker && !isUnitUnconscious(attacker)) {
                rollSuffix = executeCangaceiroRollAfterShot(attacker);
            } else if (gameState.activeActionData?.subType === 'cangaceiro_swift_retreat' && attacker && !isUnitUnconscious(attacker)) {
                if (canUnitMoveOrBeDisplaced(attacker, 'Swift Retreat')) {
                    const facingVec = FACING_VECTORS[attacker.facing || 'S'] || { dx: 0, dy: 1 };
                    let stepsBack = 0;
                    for (let step = 0; step < 2; step++) {
                        const nx = attacker.x - facingVec.dx;
                        const ny = attacker.y - facingVec.dy;
                        if (!canUnitStandOnTile(attacker, nx, ny)) break;
                        attacker.x = nx;
                        attacker.y = ny;
                        stepsBack++;
                    }
                    if (stepsBack > 0) {
                        syncUnitZ(attacker);
                        syncSurroundedStatuses();
                        rollSuffix = ` [Rolled back ${stepsBack} tile${stepsBack === 1 ? '' : 's'} to (${attacker.x}, ${attacker.y})]`;
                    }
                }
            }
            if (gameState.activeActionData?.subType === 'cangaceiro_dance_for_me' && defender && !isUnitUnconscious(defender)) {
                const penaltyPct = gameState.activeActionData.actionBarPenaltyPct ?? 10;
                const entry = (gameState.actionBar || []).find(e => e && e.unit && e.unit.id === defender.id);
                if (entry && typeof entry.progress === 'number') {
                    entry.progress = Math.max(0, entry.progress - penaltyPct);
                    rollSuffix += ` [Action -${penaltyPct}%]`;
                }
            }

            if (defender.hpCurrent <= 0) {
                setUnitProtectStacks(defender, 0);
                setUnitStatus(defender, 'unconscious');
                syncSurroundedStatuses();
                checkPartyLeaderRemovedDefeat(defender);
            }

            const critKbTag = (isCritical && !wasInterceptedByProtect && !isAdjacentKnockbackToJuebu) ? ' [Crit + Knockback 1]' : '';
            const hitOutcomeLabel = isNoDamageSkill
                ? (gameState.activeActionData?.lassoPull
                    ? 'lassos and pulls target'
                    : (gameState.activeActionData?.fullShear
                        ? (attacker && defender && attacker.id === defender.id ? 'shears own gear for Move +3 this turn' : 'shears equipment P.Def & M.Def grads to 0 until next turn')
                        : 'inflicts status'))
                : (isAdjacentKnockbackToJuebu ? `countered by Juebu Tuibu${selfHpCostNote}` : `hit for ${dmg} damage${critKbTag}${recoilSuffix}${selfHpCostNote}${rollSuffix}`);

            actionOutcomeText = formatActionResultLines(attacker.name, actionName, [{
                interceptPrefix: protectInterceptPrefix,
                targetName: defender.name,
                hitLabel: hitDisplay,
                outcome: hitOutcomeLabel,
                zodiacGrad: isNoDamageSkill ? 0 : zodiacGrad,
                hpText: getTargetHpFractionText(defender)
            }]);

            if (gameState.activeActionData?.lassoPull && !isUnitUnconscious(defender) && canUnitMoveOrBeDisplaced(defender, 'Lasso Shot', true)) {
                const bestPullTile = getLassoPullDestinationTile(attacker, defender);
                if (bestPullTile && (bestPullTile.x !== defender.x || bestPullTile.y !== defender.y)) {
                    defender.x = bestPullTile.x;
                    defender.y = bestPullTile.y;
                    syncUnitZ(defender);
                    syncSurroundedStatuses();
                }
            }

            if (knockbackPower > 0 && !isAdjacentKnockbackToJuebu && !isUnitUnconscious(defender)) {
                applyKnockbackDisplacement(attacker, defender, knockbackPower, dmg);
            }

            if (useShieldBlockPatk && attacker && !isUnitUnconscious(attacker)) {
                const curProtStacks = getUnitProtectStacks(attacker);
                if (curProtStacks > 0) {
                    const nextProtStacks = setUnitProtectStacks(attacker, curProtStacks - 1);
                    recordTurnEvent(`${attacker.name} consumed 1 Protect stack (now Protect (${nextProtStacks})).`);
                }
            }

            if (!gameState.activeActionData?._suppressTurnEvent) recordTurnEvent(actionOutcomeText);
        }
    } else {
        const actionName = !gameState.activeActionData ? 'Basic Attack' : gameState.activeActionData.name;
        if ((gameState.activeActionData?.subType === 'mf_huo_ke' || gameState.activeActionData?.subType === 'mf_muxing_ke') && attacker && !isUnitUnconscious(attacker)) {
            setUnitWuXingStatus(attacker, true, 'Creation');
        }
        const evadeApplies = isEvadeApplicableAction(attacker, gameState.activeActionData);
        if (evadeApplies && canActivateKawarimiNoJutsu(defender) && canUnitMoveOrBeDisplaced(defender, 'Kawarimi no Jutsu', true)) {
            if (!wasInterceptedByProtect && hasKemurigaeshiPassive(defender) && attacker && !isUnitUnconscious(attacker) && isAttackerWithinUnitWeaponRange(defender, attacker)) {
                pendingCounterSequenceQueue.push({
                    counterUnit: defender,
                    attackerUnit: attacker,
                    counterName: 'Kemurigaeshi',
                    applyConsequences: () => {
                        if (isUnitUnconscious(defender) || isUnitUnconscious(attacker)) return '';
                        const prevActionData = gameState.activeActionData;
                        const prevHasAttacked = defender.hasAttacked;
                        const prevAttackedBeforeMove = defender.attackedBeforeMove;
                        const prevMp = defender.mpCurrent;
                        gameState.activeActionData = null;
                        const kemuriRaw = executeAttack(defender, attacker);
                        const kemuriLines = String(kemuriRaw || '').split('\n').slice(1).filter(Boolean);
                        gameState.activeActionData = prevActionData;
                        defender.hasAttacked = prevHasAttacked;
                        defender.attackedBeforeMove = prevAttackedBeforeMove;
                        if (typeof prevMp === 'number') defender.mpCurrent = prevMp;
                        return kemuriLines.length > 0 ? kemuriLines.join('\n') : `${defender.name} counterattacked ${attacker.name}!`;
                    }
                });
            }
            setUnitInvisible(defender, true, 2);
            syncSurroundedStatuses();
        }
        actionOutcomeText = formatActionResultLines(attacker.name, actionName, [{
            interceptPrefix: protectInterceptPrefix,
            targetName: defender.name,
            hitLabel: hitDisplay,
            outcome: `miss!${selfHpCostNote}`,
            zodiacGrad: 0,
            hpText: getTargetHpFractionText(defender)
        }]);
        if (!gameState.activeActionData?._suppressTurnEvent) recordTurnEvent(actionOutcomeText);
    }

    const fdHitOrMissNote = applyFullDefenseAttackedTrigger();
    if (fdHitOrMissNote) actionOutcomeText += fdHitOrMissNote;

    // Dual Wielding extra weapon strikes
    const actSnap = gameState.activeActionData;
    const isPrimaryStrike = !actSnap || !actSnap._isDualWieldSubStrike;
    const isMainHandRequiringSkill = Boolean(
        actSnap && (
            actSnap.useWeaponRange || actSnap.requiresFirearm || actSnap.requiresRangedWeapon ||
            actSnap.requiresPhysicalWeapon || actSnap.requiresClosePhysicalWeapon ||
            actSnap.requiresCloseCombatWeapon || actSnap.requiresSpear ||
            actSnap.requiresBow || actSnap.requiresBowOrCrossbow
        )
    );
    const isDamagingAction = !actSnap || (!actSnap.noDamage && !actSnap.lassoPull && !actSnap.fullShear && actSnap.element !== 'heal' && (actSnap.mult ?? 1) > 0);
    const dwWeapons = (isPrimaryStrike && isDamagingAction && (!actSnap || isMainHandRequiringSkill))
        ? getUnitDualWieldWeapons(attacker)
        : [];

    if (dwWeapons.length > 1 && defender && !isUnitUnconscious(defender)) {
        const maxSubStrikes = actSnap ? 2 : dwWeapons.length;
        const origMainHand = attacker.equipment.mainHand;
        const origActiveAct = gameState.activeActionData;
        const baseStrikeMult = origActiveAct ? (origActiveAct.mult ?? 1.0) : 1.0;

        for (let wIdx = 1; wIdx < maxSubStrikes; wIdx++) {
            if (isUnitUnconscious(defender) || isUnitUnconscious(attacker)) break;
            const subWeapon = dwWeapons[wIdx] || dwWeapons[0];
            if (!subWeapon) break;
            const scaleMult = Math.pow(0.75, wIdx);
            attacker.equipment.mainHand = subWeapon.id;
            invalidateCharacterStatsCache(attacker.id);

            gameState.activeActionData = {
                ...(origActiveAct || { name: 'Basic Attack', type: 'attack', hitChance: 100 }),
                mult: baseStrikeMult * scaleMult,
                costMp: 0,
                knockback: 0,
                inflictStatus: null,
                inflictVialOrPoison: false,
                rendSlot: null,
                breakSlot: null,
                patkDebuffGrads: null,
                matkDebuffGrads: null,
                moveDebuff: null,
                selfSpeedBuffGrads: null,
                turnTargetAway: false,
                _isDualWieldSubStrike: true,
                _suppressTurnEvent: true
            };

            const subRes = executeAttack(attacker, defender);
            const subLines = String(subRes).split('\n').slice(1).filter(Boolean);
            if (subLines.length > 0) {
                actionOutcomeText += `\n[Off-Hand #${wIdx + 1} (${Math.round(scaleMult * 100)}%)] ${subLines.join('\n')}`;
            }
        }

        attacker.equipment.mainHand = origMainHand;
        gameState.activeActionData = origActiveAct;
        invalidateCharacterStatsCache(attacker.id);
    }

    if (attacker && defender && !areUnitsTeammates(attacker, defender) && !isUnitUnconscious(defender) && hasDistortionTrait(defender)) {
        if (!Array.isArray(pendingDistortionUnitIds)) pendingDistortionUnitIds = [];
        if (!pendingDistortionUnitIds.includes(defender.id)) pendingDistortionUnitIds.push(defender.id);
    }

    checkPartyLeaderRemovedDefeat(defender);
    return actionOutcomeText;
}

// --- 6. Area, Pierce & Ray Execution Helpers ---
function executePierceAttack(attacker, clickedTile, pierceCount, actionData = null) {
    const { minRange, maxRange } = getUnitActionRangeBounds(attacker, actionData);
    const { dir, targets } = resolvePierceTargets(attacker, clickedTile, minRange, maxRange, pierceCount);
    if (!dir) return '';

    attacker.facing = dir;
    if (typeof animateSpearThrust === 'function') {
        animateSpearThrust(attacker, dir, Math.min(2, Math.max(1, maxRange || 2)));
    }
    const costMp = getEffectiveActionMpCost(attacker, actionData);
    if ((attacker.faction === 'player' || attacker.faction === 'south_ai') && costMp > 0) {
        attacker.mpCurrent = Math.max(0, attacker.mpCurrent - costMp);
    }

    const actionLabel = (actionData && !actionData.isBasicAttack && actionData.name) ? actionData.name : 'Basic Attack';
    if (targets.length === 0) {
        const missOutcome = `${attacker.name} used ${actionLabel}.\nNo targets in range!`;
        recordTurnEvent(missOutcome);
        return missOutcome;
    }

    triggerUnitsFlash(targets.map(t => t.id));
    const baseMult = actionData ? (actionData.mult ?? 1.0) : 1.0;
    const falloffRate = hasEquippedPassiveEffect(attacker, 'improved_piercing') ? 0.75 : 0.5;
    const originalActionData = gameState.activeActionData;
    const targetLines = [];

    targets.forEach((targetUnit, idx) => {
        const pierceMult = Math.pow(falloffRate, idx);
        gameState.activeActionData = (actionData && !actionData.isBasicAttack)
            ? { ...actionData, mult: baseMult * pierceMult, costMp: 0 }
            : { name: actionLabel, type: 'attack', mult: baseMult * pierceMult, costMp: 0, hitChance: 100, isBasicPierce: true };

        const singleRes = executeAttack(attacker, targetUnit);
        const lines = String(singleRes).split('\n').slice(1).filter(Boolean);
        targetLines.push(...(lines.length > 0 ? lines : [singleRes]));
    });

    gameState.activeActionData = originalActionData;
    syncSurroundedStatuses();

    const fullOutcome = `${attacker.name} used ${actionLabel}.\n${targetLines.join('\n')}`;
    if (!actionData?._suppressTurnEvent) recordTurnEvent(fullOutcome);
    return fullOutcome;
}

function executeRayAction(attacker, clickedTile, actionData) {
    const { minRange, maxRange } = getUnitActionRangeBounds(attacker, actionData);
    const { dir, hitUnits } = resolveRayTargets(attacker, clickedTile, minRange, maxRange);
    if (!dir) return '';

    attacker.facing = dir;
    const costMp = getEffectiveActionMpCost(attacker, actionData);
    if ((attacker.faction === 'player' || attacker.faction === 'south_ai') && costMp > 0) {
        attacker.mpCurrent = Math.max(0, attacker.mpCurrent - costMp);
    }

    const actionName = actionData?.name || 'Ray';
    const dirLabel = FACING_VECTORS[dir]?.label || dir;

    if (!hitUnits || hitUnits.length === 0) {
        if (actionData?.subType === 'mf_huo_ke' && attacker && !isUnitUnconscious(attacker)) {
            setUnitWuXingStatus(attacker, true, 'Creation');
        }
        const emptyOutcome = `Fired ${actionName} ${dirLabel} (Ray) → No targets in range!`;
        recordTurnEvent(emptyOutcome);
        return emptyOutcome;
    }

    triggerUnitsFlash(hitUnits.map(u => u.id));
    const originalActionData = gameState.activeActionData;
    const perUnitResults = [];

    hitUnits.forEach(targetUnit => {
        revealInvisibleUnit(targetUnit, 'was hit');
        gameState.activeActionData = { ...actionData, name: actionName, costMp: 0 };
        const singleRes = executeAttack(attacker, targetUnit);
        const targetLines = String(singleRes).split('\n').slice(1).filter(Boolean);
        perUnitResults.push(...(targetLines.length > 0 ? targetLines : [singleRes]));
    });

    if (actionData?.subType === 'mf_huo_ke' && attacker && !isUnitUnconscious(attacker)) {
        setUnitWuXingStatus(attacker, true, 'Creation');
    }

    gameState.activeActionData = originalActionData;
    syncSurroundedStatuses();

    const fullOutcome = `${attacker.name} used ${actionName}.\n${perUnitResults.join('\n')}`;
    recordTurnEvent(fullOutcome);
    return fullOutcome;
}

function executeBombAoE(attacker, centerTile, actionData) {
    const baseMult = getEffectiveActionMultiplier(attacker, actionData);
    const spreadRange = actionData?.spreadRange ?? 1;
    const costMp = getEffectiveActionMpCost(attacker, actionData);
    const actionName = actionData?.name || 'Bomb';

    faceUnitTowardTile(attacker, centerTile.x, centerTile.y);
    if (attacker.faction === 'player' && costMp > 0) {
        attacker.mpCurrent = Math.max(0, attacker.mpCurrent - costMp);
    }

    const blastTiles = getBombAffectedTiles(centerTile, spreadRange)
        .filter(bt => !getTileObstacleInfo(bt.x, bt.y).blocksSight && hasClearLineOfSight(centerTile.x, centerTile.y, bt.x, bt.y));

    if (typeof activeBombFlash !== 'undefined') {
        activeBombFlash = { tiles: blastTiles, spreadRange, startTime: performance.now(), durationMs: 550 };
    }

    const isHotokeBomb = isHotokeOroshiAction(actionData);
    const unitMap = buildLivingUnitCoordMap(isHotokeBomb);

    const hitsInOrder = [];
    blastTiles.forEach(tile => {
        const unitOnTile = unitMap.get(`${tile.x},${tile.y}`);
        if (unitOnTile && !(actionData?.excludeSelf && attacker && unitOnTile.id === attacker.id)) {
            hitsInOrder.push({ unit: unitOnTile, distance: tile.distance, falloffMult: tile.falloffMult });
        }
    });

    if (hitsInOrder.length === 0) {
        if (actionData?.subType === 'mf_muxing_ke' && attacker && !isUnitUnconscious(attacker)) {
            setUnitWuXingStatus(attacker, true, 'Creation');
        }
        const emptyOutcome = `Used ${actionName} at (${centerTile.x}, ${centerTile.y}) [Spread ${spreadRange}] → No targets in blast radius!`;
        recordTurnEvent(emptyOutcome);
        return emptyOutcome;
    }

    triggerUnitsFlash(hitsInOrder.map(h => h.unit.id));
    const originalActionData = gameState.activeActionData;
    const perUnitResults = [];

    hitsInOrder.forEach(({ unit: targetUnit, falloffMult }) => {
        revealInvisibleUnit(targetUnit, 'was hit');
        gameState.activeActionData = {
            ...actionData,
            ...(typeof actionData?.potency === 'number' ? { potency: actionData.potency * falloffMult } : {}),
            mult: baseMult * falloffMult,
            costMp: 0,
            _suppressTurnEvent: true
        };
        const singleRes = executeAttack(attacker, targetUnit);
        const targetLines = String(singleRes).split('\n').slice(1).filter(Boolean);
        perUnitResults.push(...(targetLines.length > 0 ? targetLines : [singleRes]));
    });

    if (actionData?.subType === 'mf_muxing_ke' && attacker && !isUnitUnconscious(attacker)) {
        setUnitWuXingStatus(attacker, true, 'Creation');
    }

    gameState.activeActionData = originalActionData;
    syncSurroundedStatuses();

    const fullOutcome = `${attacker.name} used ${actionName}.\n${perUnitResults.join('\n')}`;
    recordTurnEvent(fullOutcome);
    return fullOutcome;
}

function executeConsumableOnTarget(user, target, itemId) {
    const item = CONSUMABLE_ITEMS[itemId];
    if (!item) return false;

    const isKO = isUnitUnconscious(target);
    if (item.targetFilter === 'ko' && !isKO) {
        logMessage(`${item.name} can only be used on a K.O. unit!`);
        return false;
    }
    if (item.targetFilter === 'conscious' && isKO) {
        logMessage(`${item.name} cannot be used on a K.O. unit!`);
        return false;
    }

    if ((user.faction === 'enemy') || (gameState.isAiVsAiBattle && user.faction === 'south_ai')) {
        const teamStash = user.faction === 'enemy' ? gameState.aiNorthStash : gameState.aiSouthStash;
        if (!Array.isArray(teamStash)) return false;
        const aiIdx = teamStash.indexOf(itemId);
        if (aiIdx === -1) return false;
        teamStash.splice(aiIdx, 1);
    } else {
        const stash = ensureGameStash();
        const idx = stash.indexOf(itemId);
        if (idx === -1) return false;
        stash.splice(idx, 1);
    }

    const targetStats = computeCharacterStats(target);
    const maxHp = target.faction === 'enemy' ? target.hpMax : targetStats.hp;
    const maxMp = target.faction === 'enemy' ? (target.mpMax || 20) : targetStats.mp;
    triggerUnitsFlash([target.id]);

    let outcomeText = '';
    const targetIsUndead = isUnitUndead(target);
    const hasDivineGraceUser = Boolean(
        user && (user.class === 'Cleric' || getEquippedClassTraits(user).some(t => t && t.effect === 'divine_grace'))
    );
    const divineGraceItemMult = hasDivineGraceUser ? (1 + calcGradP(1 + getUnitTpOverflow(user))) : 1;
    const healItemPower = item.fullHp ? maxHp : Math.max(1, Math.ceil((item.amount || 20) * divineGraceItemMult));

    if (item.effectType === 'cure_status') {
        outcomeText = cureStatusWithConsumable(user, target, item);
        recordTurnEvent(outcomeText);
    } else if (item.element === 'heal' && targetIsUndead) {
        revealInvisibleUnit(target, 'took Heal damage');
        const undeadDmg = healItemPower * 2;
        if (isHyoiGattaiActive(target)) {
            const hyoiRedirect = applyHyoiGattaiMpDamage(target, undeadDmg);
            outcomeText = `Used ${item.name} [💚 Heal] on Undead ${target.name} → Drained ${hyoiRedirect.mpLost} MP (2x)! (${hyoiRedirect.remainingMp}/${maxMp} MP)${hyoiRedirect.deactivated ? ' — MP reached 0 and Kamizuke Shiki deactivated!' : ''}`;
        } else if (hasManaShieldStatus(target)) {
            const msRedirect = applyManaShieldMpDamage(target, undeadDmg);
            outcomeText = `Used ${item.name} [💚 Heal] on Undead ${target.name} → Drained ${msRedirect.mpLost} MP from Mana Shield (2x)! (${msRedirect.remainingMp}/${maxMp} MP)${msRedirect.removed ? ' — MP reached 0 and Mana Shield wore off!' : ''}`;
        } else {
            target.hpCurrent = Math.max(0, target.hpCurrent - undeadDmg);
            outcomeText = `Used ${item.name} [💚 Heal] on Undead ${target.name} → Took ${undeadDmg} damage (2x)! (${target.hpCurrent}/${maxHp} HP)`;
            if (target.hpCurrent <= 0) {
                setUnitStatus(target, 'unconscious');
                syncSurroundedStatuses();
                outcomeText += ` — ${target.name} knocked unconscious (K.O.)!`;
            }
        }
        recordTurnEvent(outcomeText);
    } else if (item.effectType === 'heal_hp') {
        const beforeHp = Math.max(0, target.hpCurrent ?? maxHp);
        const healAmount = item.fullHp ? maxHp : (item.amount || 20);
        const actualHeal = Math.max(0, Math.min(maxHp - beforeHp, healAmount));
        target.hpCurrent = beforeHp + actualHeal;
        outcomeText = `Used ${item.name} on ${target.name} → Recovered ${actualHeal} HP (${target.hpCurrent}/${maxHp} HP)`;
        recordTurnEvent(outcomeText);
    } else if (item.effectType === 'heal_mp') {
        const before = target.mpCurrent || 0;
        target.mpCurrent = Math.min(maxMp, before + healItemPower);
        outcomeText = `Used ${item.name} on ${target.name} → Recovered ${target.mpCurrent - before} MP (${target.mpCurrent}/${maxMp} MP)`;
        recordTurnEvent(outcomeText);
    } else if (item.effectType === 'revive') {
        if (isUnitUndead(target)) {
            target.hpCurrent = 0;
            setUnitStatus(target, 'unconscious');
            syncSurroundedStatuses();
            outcomeText = `Used ${item.name} on Undead ${target.name} → Knocked out (K.O.) instead of reviving!`;
        } else {
            setUnitStatus(target, 'healthy');
            target.hpCurrent = Math.max(1, Math.ceil(maxHp * (item.hpPct || 0.5)));
            syncSurroundedStatuses();
            outcomeText = `Used ${item.name} on ${target.name} → Removed K.O. and restored ${target.hpCurrent}/${maxHp} HP!`;
        }
        recordTurnEvent(outcomeText);
    }

    spendUnitTp(user, 1);
    user.hasAttacked = true;
    gameState.selectedAction = null;
    gameState.activeConsumableId = null;
    if (typeof itemTargetTiles !== 'undefined') itemTargetTiles = [];
    if (typeof reachableTiles !== 'undefined') reachableTiles = [];
    if (typeof attackableTiles !== 'undefined') attackableTiles = [];
    syncSurroundedStatuses();
    if (gameState.activeTab === 'status' && typeof renderStatusTab === 'function') renderStatusTab();
    return outcomeText;
}

// --- 7. Turn Order, Action Bar & Turn Lifecycle ---
function computeRoundTrackerSpeed() {
    const livingUnits = getAllLivingBattleUnits();
    if (livingUnits.length === 0) return 1;
    let slowestSpeed = Infinity;
    for (let i = 0; i < livingUnits.length; i++) {
        const st = computeCharacterStats(livingUnits[i]);
        const spd = typeof st.speed === 'number' ? st.speed : 1;
        if (spd < slowestSpeed) slowestSpeed = spd;
    }
    return Math.max(1, (Number.isFinite(slowestSpeed) ? slowestSpeed : 1) - 1);
}

function ensureRoundTracker() {
    const speed = computeRoundTrackerSpeed();
    if (!gameState.roundTracker || typeof gameState.roundTracker !== 'object') {
        gameState.roundTracker = {
            id: ROUND_TRACKER_ID,
            name: 'Round Tracker',
            class: 'RoundTracker',
            faction: 'system',
            isRoundTracker: true,
            round: 0,
            speed,
            actionBar: 100,
            bonusSpeed: 0
        };
    } else {
        gameState.roundTracker.id = ROUND_TRACKER_ID;
        gameState.roundTracker.name = 'Round Tracker';
        gameState.roundTracker.class = 'RoundTracker';
        gameState.roundTracker.faction = 'system';
        gameState.roundTracker.isRoundTracker = true;
        gameState.roundTracker.bonusSpeed = 0;
        if (typeof gameState.roundTracker.speed !== 'number' || gameState.roundTracker.speed < 1) {
            gameState.roundTracker.speed = speed;
        }
    }
    return gameState.roundTracker;
}

function getActiveBattleUnits() {
    const southUnits = getSouthTeamUnits().map((u, idx) => ({
        unit: u,
        type: u.faction === 'south_ai' ? 'south_ai' : 'player',
        orderIndex: idx
    }));
    const enemies = (gameState.enemies || [])
        .filter(e => isUnitInBattle(e))
        .map((u, idx) => ({ unit: u, type: 'enemy', orderIndex: 100 + idx }));
    const list = [...southUnits, ...enemies];
    if (gameState.phase === 'battle') {
        list.push({ unit: ensureRoundTracker(), type: 'round_tracker', orderIndex: 9999 });
    }
    return list;
}

function getUnitCombatStats(unit) {
    if (isRoundTrackerUnit(unit)) {
        const spd = typeof unit.speed === 'number' && unit.speed >= 1 ? unit.speed : computeRoundTrackerSpeed();
        return { speed: spd, move: 0 };
    }
    return computeCharacterStats(unit);
}

function compareTurnPriority(a, b) {
    const aIsTracker = isRoundTrackerUnit(a.unit) || a.type === 'round_tracker';
    const bIsTracker = isRoundTrackerUnit(b.unit) || b.type === 'round_tracker';

    if (aIsTracker && (a.unit.round || 0) === 0 && !bIsTracker) return -1;
    if (bIsTracker && (b.unit.round || 0) === 0 && !aIsTracker) return 1;
    if (aIsTracker && !bIsTracker) return 1;
    if (bIsTracker && !aIsTracker) return -1;

    const overA = Math.max(0, (a.unit.actionBar || 0) - 100);
    const overB = Math.max(0, (b.unit.actionBar || 0) - 100);
    if (overB !== overA) return overB - overA;

    const statsA = getUnitCombatStats(a.unit);
    const statsB = getUnitCombatStats(b.unit);
    if (statsB.speed !== statsA.speed) return statsB.speed - statsA.speed;

    const moveA = statsA.move || 3;
    const moveB = statsB.move || 3;
    if (moveB !== moveA) return moveB - moveA;

    const factionA = a.type === 'player' ? 0 : 1;
    const factionB = b.type === 'player' ? 0 : 1;
    if (factionA !== factionB) return factionA - factionB;

    return a.orderIndex - b.orderIndex;
}

function initTurnOrder() {
    if (typeof lastActedTurnUnitId !== 'undefined') lastActedTurnUnitId = null;
    gameState.roundTracker = null;
    const tracker = ensureRoundTracker();
    tracker.round = 0;
    tracker.speed = computeRoundTrackerSpeed();
    tracker.actionBar = 100;
    tracker.bonusSpeed = 0;

    getActiveBattleUnits().forEach(item => {
        if (isRoundTrackerUnit(item.unit)) return;
        const stats = getUnitCombatStats(item.unit);
        const baseStart = (!gameState.isAiVsAiBattle && item.type === 'enemy') ? 50 : 0;
        const randomX = Math.floor(Math.random() * 10) + 1;
        item.unit.actionBar = baseStart + (stats.speed || 1) + randomX;
        item.unit.bonusSpeed = 0;
    });

    rebuildTurnOrderList(tracker.id);
    gameState.currentTurnIndex = 0;
    startCurrentTurn();
}

function advanceActionBars(justActedUnitId) {
    const active = getActiveBattleUnits();
    if (active.length === 0) return;

    active.forEach(item => {
        if (item.unit.id !== justActedUnitId) {
            if (isRoundTrackerUnit(item.unit)) {
                item.unit.bonusSpeed = 0;
                item.unit.actionBar = (item.unit.actionBar || 0) + (item.unit.speed || 1);
                return;
            }
            const stats = getUnitCombatStats(item.unit);
            const speedMult = typeof getBetweenTurnActionSpeedMultiplier === 'function'
                ? getBetweenTurnActionSpeedMultiplier(item.unit)
                : 1;
            item.unit.actionBar = (item.unit.actionBar || 0) + ((stats.speed || 1) + (item.unit.bonusSpeed || 0)) * speedMult;
        }
    });

    let ready = active.filter(item => (item.unit.actionBar || 0) >= 100);
    if (ready.length === 0) {
        const maxBar = Math.max(...active.map(item => item.unit.actionBar || 0));
        if (maxBar > 0) {
            const multX = 100 / maxBar;
            active.forEach(item => {
                item.unit.actionBar = Math.round((item.unit.actionBar || 0) * multX * 100) / 100;
            });
        } else {
            active.forEach(item => { item.unit.actionBar = 100; });
        }
        ready = active.filter(item => (item.unit.actionBar || 0) >= 100);
    }

    ready.sort(compareTurnPriority);
    const nextActor = ready[0];
    nextActor.unit.actionBar = 100;

    rebuildTurnOrderList(nextActor.unit.id);
    gameState.currentTurnIndex = 0;
}

function rebuildTurnOrderList(forcedFirstId = null, minPreviewCount = 8) {
    const active = getActiveBattleUnits();
    if (active.length === 0) {
        gameState.turnOrder = [];
        return;
    }

    const simUnits = active.map(item => {
        const isTracker = isRoundTrackerUnit(item.unit) || item.type === 'round_tracker';
        const stats = getUnitCombatStats(item.unit);
        return {
            unit: item.unit,
            type: item.type,
            isTracker,
            orderIndex: item.orderIndex,
            speed: stats.speed || 1,
            move: isTracker ? 0 : (stats.move || 3),
            simBar: item.unit.actionBar || 0,
            simBonus: isTracker ? 0 : (item.unit.bonusSpeed || 0)
        };
    });

    const queue = [];
    const maxPreview = Math.max(active.length, minPreviewCount, 8);

    for (let step = 0; step < maxPreview; step++) {
        let chosen = (step === 0 && forcedFirstId)
            ? simUnits.find(s => s.unit.id === forcedFirstId)
            : null;

        if (!chosen) {
            let ready = simUnits.filter(s => s.simBar >= 100);
            if (ready.length === 0) {
                const maxSimBar = Math.max(...simUnits.map(s => s.simBar));
                if (maxSimBar > 0) {
                    const multX = 100 / maxSimBar;
                    simUnits.forEach(s => { s.simBar = Math.round(s.simBar * multX * 100) / 100; });
                } else {
                    simUnits.forEach(s => { s.simBar = 100; });
                }
                ready = simUnits.filter(s => s.simBar >= 100);
            }
            ready.sort((a, b) => {
                if (a.isTracker && !b.isTracker) return 1;
                if (b.isTracker && !a.isTracker) return -1;
                const overA = Math.max(0, a.simBar - 100);
                const overB = Math.max(0, b.simBar - 100);
                if (overB !== overA) return overB - overA;
                if (b.speed !== a.speed) return b.speed - a.speed;
                if (b.move !== a.move) return b.move - a.move;
                const fA = a.type === 'player' ? 0 : 1;
                const fB = b.type === 'player' ? 0 : 1;
                if (fA !== fB) return fA - fB;
                return a.orderIndex - b.orderIndex;
            });
            chosen = ready[0];
        }

        queue.push({ unit: chosen.unit, type: chosen.type, speed: chosen.speed });

        chosen.simBar = 0;
        chosen.simBonus = 0;
        simUnits.forEach(s => {
            if (s.unit.id !== chosen.unit.id) {
                if (s.isTracker) {
                    s.simBonus = 0;
                    s.simBar += s.speed;
                } else {
                    s.simBonus += 1;
                    const simSpeedMult = typeof getBetweenTurnActionSpeedMultiplier === 'function'
                        ? getBetweenTurnActionSpeedMultiplier(s.unit)
                        : 1;
                    s.simBar += (s.speed + s.simBonus) * simSpeedMult;
                }
            }
        });
        if (chosen.isTracker) {
            const unitSims = simUnits.filter(s => !s.isTracker && !isUnitUnconscious(s.unit));
            const lowestSimAp = unitSims.length > 0 ? Math.min(...unitSims.map(s => s.simBar || 0)) : 1;
            chosen.simBar = Math.max(1, lowestSimAp - 1);
        }
    }

    gameState.turnOrder = queue;
}

function executeRoundTrackerMaintenance(tracker) {
    if (!tracker) return;
    tracker.round = (tracker.round || 0) + 1;
    tracker.speed = computeRoundTrackerSpeed();
    tracker.bonusSpeed = 0;

    const roundLabel = `Round ${tracker.round}`;
    appendBattleLog(`=== ${roundLabel.toUpperCase()} (Tracker Speed: ${tracker.speed}) ===`);
    if (typeof updateBattleTurnSequenceWindows === 'function') updateBattleTurnSequenceWindows();
    if ((gameState.activeTab === 'status' || (typeof isTurnOrderStatusModalOpen !== 'undefined' && isTurnOrderStatusModalOpen)) && typeof renderStatusTab === 'function') {
        renderStatusTab();
    }

    const applyLowestUnitMinusOneAp = () => {
        const livingUnitAps = getActiveBattleUnits()
            .filter(item => !isRoundTrackerUnit(item.unit) && !isUnitUnconscious(item.unit))
            .map(item => Number(item.unit.actionBar) || 0);
        const lowestAp = livingUnitAps.length > 0 ? Math.min(...livingUnitAps) : 1;
        tracker.actionBar = Math.max(1, lowestAp - 1);
        tracker.bonusSpeed = 0;
    };

    if (typeof isTurnTransitioning !== 'undefined') isTurnTransitioning = true;
    if (typeof updateCommandsTab === 'function') updateCommandsTab();
    showBoardActionToast(tracker.name, roundLabel, () => {
        if (gameState.phase !== 'battle') return;
        if (typeof lastActedTurnUnitId !== 'undefined') lastActedTurnUnitId = tracker.id;
        tracker.actionBar = 0;
        tracker.bonusSpeed = 0;
        advanceActionBars(tracker.id);
        applyLowestUnitMinusOneAp();
        rebuildTurnOrderList(gameState.turnOrder?.[0]?.unit?.id || null);
        syncSurroundedStatuses();
        if (typeof updateBattleTurnSequenceWindows === 'function') updateBattleTurnSequenceWindows();
        startCurrentTurn();
    });
}

function startCurrentTurn() {
    if (gameState.phase !== 'battle' || !Array.isArray(gameState.turnOrder) || gameState.turnOrder.length === 0) return;

    const current = gameState.turnOrder[0];
    if (isRoundTrackerUnit(current.unit) || current.type === 'round_tracker') {
        gameState.activeUnitId = current.unit.id;
        gameState.highlightedUnitId = null;
        executeRoundTrackerMaintenance(current.unit);
        return;
    }

    if (typeof activeTurnGenerationId !== 'undefined') activeTurnGenerationId += 1;
    gameState.aiTurnNumber = (gameState.aiTurnNumber || 0) + 1;
    beginTurnLog(current.unit);
    const cameraFocusUnit = current.unit;
    gameState.activeUnitId = cameraFocusUnit.id;
    gameState.highlightedUnitId = null;

    getActiveBattleUnits().forEach(item => {
        if (isRoundTrackerUnit(item.unit)) {
            item.unit.bonusSpeed = 0;
            return;
        }
        if (item.unit.id === current.unit.id) {
            item.unit.bonusSpeed = 0;
            if (item.unit.weaponSizeSpeedMod) {
                item.unit.weaponSizeSpeedMod = 0;
                if (typeof invalidateCharacterStatsCache === 'function' && item.unit.id) {
                    invalidateCharacterStatsCache(item.unit.id);
                }
            }
        } else {
            item.unit.bonusSpeed = (item.unit.bonusSpeed || 0) + 1;
        }
    });

    if (current.unit.bodyguardBlockActive) {
        current.unit.bodyguardBlockActive = false;
        if (typeof invalidateCharacterStatsCache === 'function' && current.unit.id) invalidateCharacterStatsCache(current.unit.id);
    }
    if (current.unit.fullShearActive) {
        current.unit.fullShearActive = false;
        if (typeof invalidateCharacterStatsCache === 'function' && current.unit.id) invalidateCharacterStatsCache(current.unit.id);
        recordTurnEvent(`${current.unit.name}'s sheared equipment defenses returned to normal.`);
    }
    if (hasUnitStatus(current.unit, 'defensive_stance')) {
        if (Array.isArray(current.unit.statusEffects)) {
            current.unit.statusEffects = current.unit.statusEffects.filter(s => s !== 'defensive_stance');
        }
        delete current.unit.defensiveStanceKnightId;
        if (current.unit.buffCounters?.defensive_stance) delete current.unit.buffCounters.defensive_stance;
        if (typeof invalidateCharacterStatsCache === 'function' && current.unit.id) invalidateCharacterStatsCache(current.unit.id);
        recordTurnEvent(`${current.unit.name}'s Defensive Stance ended.`);
    }

    decrementUnitProtectAtTurnStart(current.unit);
    if (typeof processInfectionTurnStart === 'function') processInfectionTurnStart(current.unit);
    applyRegenTurnEndEffect(current.unit);

    if (processSuddenDeathTurnStart(current.unit)) {
        endUnitTurn();
        return;
    }

    processTurnStartFixedStatusDurations(current.unit);
    processTurnStartNegativeStatusRecovery(current.unit);

    const maxUnitTp = getUnitMaxTp(current.unit);
    current.unit.tpMax = maxUnitTp;
    const prevUnitTp = typeof current.unit.tpCurrent === 'number' ? Math.round(current.unit.tpCurrent) : 0;
    let tpGainPenalty = 0;
    if (hasUnitStatus(current.unit, 'tired')) tpGainPenalty += 1;
    if (hasUnitStatus(current.unit, 'exhausted')) tpGainPenalty += 2;
    const effectiveTpGain = Math.max(0, maxUnitTp - tpGainPenalty);
    const rawRecoveredTp = prevUnitTp + effectiveTpGain;
    current.unit.tpCurrent = Math.min(maxUnitTp, rawRecoveredTp);
    current.unit.tpOverflow = Math.max(0, rawRecoveredTp - maxUnitTp);

    syncUnitTpFlowStatuses(current.unit);
    applyDragonVeinOnTurnStart(current.unit);
    applyWuXingTurnStartEffect(current.unit);

    if (current.unit.phalanxRepelActive) {
        current.unit.phalanxRepelActive = false;
        recordTurnEvent(`${current.unit.name}'s Repel Zone of Influence returned to 1 tile deep.`);
    }
    if (hasPhalanxTrait(current.unit)) {
        const startOv = getUnitTpOverflow(current.unit);
        current.unit.phalanxTurnStartOverflow = startOv;
        current.unit.phalanxOverflowRangeBonus = startOv;
        if (startOv > 0) {
            const widthCount = 3 + startOv * 2;
            const phxStartMsg = `${current.unit.name}'s Phalanx expands Zone of Influence to ${widthCount} tiles (${startOv} Overflow) until next turn!`;
            logMessage(phxStartMsg);
            recordTurnEvent(phxStartMsg);
        }
    } else {
        current.unit.phalanxTurnStartOverflow = 0;
        current.unit.phalanxOverflowRangeBonus = 0;
    }

    applyPincerTurnStartEffect(current.unit);
    if (typeof syncHudElementVisibility === 'function') syncHudElementVisibility();

    current.unit.tpChargedTurnId = null;
    current.unit.movesUsedThisTurn = 0;
    current.unit.actionsUsedThisTurn = 0;
    current.unit.hasMoved = false;
    current.unit.hasAttacked = false;
    current.unit.attackedBeforeMove = false;
    current.unit.tempTurnMoveBonus = 0;
    if (typeof current.unit.finalTranseMoveTurnsRemaining === 'number' && current.unit.finalTranseMoveTurnsRemaining > 0) {
        current.unit.tempTurnMoveBonus += 4;
        current.unit.finalTranseMoveTurnsRemaining -= 1;
        if (typeof invalidateCharacterStatsCache === 'function' && current.unit.id) invalidateCharacterStatsCache(current.unit.id);
    }
    current.unit.turnStartX = current.unit.x;
    current.unit.turnStartY = current.unit.y;
    current.unit.turnStartFacing = current.unit.facing;
    current.unit.startedTurnInvisible = isUnitInvisible(current.unit);

    const isPlayerTurnUnit = current.type === 'player' || current.unit.faction === 'player' || (!current.unit.faction && current.type !== 'enemy' && current.type !== 'south_ai');
    if (!gameState.isAiVsAiBattle && isPlayerTurnUnit) {
        try {
            gameState.turnStartSnapshot = JSON.parse(JSON.stringify(gameState));
        } catch (_e) {
            gameState.turnStartSnapshot = null;
        }
    } else {
        gameState.turnStartSnapshot = null;
    }

    if (current.unit.buffCounters) {
        Object.keys(current.unit.buffCounters).forEach(buffKey => {
            const entry = current.unit.buffCounters[buffKey];
            if (entry && typeof entry.turns === 'number') {
                entry.turns -= 1;
                if (entry.turns <= 0) {
                    delete current.unit.buffCounters[buffKey];
                    recordTurnEvent(`${current.unit.name}'s ${entry.name || buffKey} expired.`);
                }
            }
        });
    }

    gameState.selectedAction = null;
    gameState.activeConsumableId = null;
    if (typeof reachableTiles !== 'undefined') reachableTiles = [];
    if (typeof attackableTiles !== 'undefined') attackableTiles = [];
    if (typeof itemTargetTiles !== 'undefined') itemTargetTiles = [];

    if (typeof updateBattleTurnSequenceWindows === 'function') updateBattleTurnSequenceWindows();
    if (typeof isTurnTransitioning !== 'undefined') isTurnTransitioning = true;
    triggerUnitsFlash([current.unit.id]);
    if (typeof updateCommandsTab === 'function') updateCommandsTab();
    if (gameState.activeTab === 'status' && typeof renderStatusTab === 'function') renderStatusTab();

    let cameraDone = false;
    let flashDone = false;
    let introFinished = false;
    const introTurnGen = typeof activeTurnGenerationId !== 'undefined' ? activeTurnGenerationId : 0;

    const proceedAfterTurnStartIntro = () => {
        if (introFinished || !cameraDone || !flashDone) return;
        if (typeof activeTurnGenerationId !== 'undefined' && introTurnGen !== activeTurnGenerationId) return;
        introFinished = true;
        clearTimeout(introGuardTimer);
        if (typeof isTurnTransitioning !== 'undefined') isTurnTransitioning = false;
        if (gameState.phase !== 'battle') return;
        if (gameState.turnOrder?.[0]?.unit?.id !== current.unit.id) return;

        if (isUnitUnconscious(current.unit)) {
            if (typeof current.unit.koTimer !== 'number') current.unit.koTimer = 3;
            const nextCount = current.unit.koTimer - 1;

            if (nextCount < 0) {
                if (hasAccessoryEffect(current.unit, 'talisman_of_regret')) {
                    if (!Array.isArray(current.unit.statusEffects)) current.unit.statusEffects = [];
                    if (!current.unit.statusEffects.includes('undead')) current.unit.statusEffects.push('undead');
                    current.unit.hpCurrent = 1;
                    current.unit.koTimer = null;
                    setUnitStatus(current.unit, 'healthy');
                    if (!current.unit.statusEffects.includes('undead')) current.unit.statusEffects.push('undead');
                    syncSurroundedStatuses();
                    recordTurnEvent(`${current.unit.name}'s Talisman of Regret triggers → Revived as Undead with 1 HP!`);
                    endUnitTurn();
                    return;
                }
                const wasPlayer = current.unit.faction !== 'enemy';
                recordTurnEvent(`K.O. counter expired → Removed from battle${wasPlayer ? ' (Fatigue 0)' : ''}`);
                finalizeTurnLog(current.unit);
                const removedId = current.unit.id;
                removeUnitFromBattle(current.unit);
                if (current.unit.isPartyLeader && handleLeaderIconRemovedFromField(current.unit)) return;
                checkBattleOver();
                if (gameState.phase === 'battle') {
                    advanceActionBars(removedId);
                    startCurrentTurn();
                }
            } else {
                current.unit.koTimer = nextCount;
                recordTurnEvent(`Unconscious (K.O. counter: ${current.unit.koTimer}) — Turn skipped`);
                endUnitTurn();
            }
            return;
        }

        const isFrenzied = hasUnitStatus(current.unit, 'berserk') || hasUnitStatus(current.unit, 'confused') || hasUnitStatus(current.unit, 'fear') || isUnitCharmed(current.unit);
        if (current.type === 'enemy' || current.type === 'south_ai' || isFrenzied) {
            const scheduledTurnGen = typeof activeTurnGenerationId !== 'undefined' ? activeTurnGenerationId : 0;
            if (typeof updateCommandsTab === 'function') updateCommandsTab();
            setTimeout(() => {
                if (gameState.phase !== 'battle') return;
                if (typeof activeTurnGenerationId !== 'undefined' && scheduledTurnGen !== activeTurnGenerationId) return;
                if (gameState.turnOrder?.[0]?.unit?.id !== current.unit.id) return;
                if (current.unit.hasMoved || current.unit.hasAttacked) return;
                if (typeof executeEnemyAI === 'function') executeEnemyAI(current.unit);
            }, 350);
        } else if (typeof updateCommandsTab === 'function') {
            updateCommandsTab();
        }
    };

    const introGuardTimer = setTimeout(() => {
        cameraDone = true;
        flashDone = true;
        proceedAfterTurnStartIntro();
    }, 3000);

    centerCameraOnUnit(cameraFocusUnit, false, () => {
        cameraDone = true;
        proceedAfterTurnStartIntro();
    });

    setTimeout(() => {
        flashDone = true;
        proceedAfterTurnStartIntro();
    }, 650);
}

function endUnitTurn() {
    if ((typeof pendingBoardActionToastCallback !== 'undefined' && pendingBoardActionToastCallback !== null) ||
        (typeof boardActionToastQueue !== 'undefined' && boardActionToastQueue.length > 0)) {
        return;
    }
    if (typeof endedTurnGenerationId !== 'undefined' && typeof activeTurnGenerationId !== 'undefined' &&
        endedTurnGenerationId === activeTurnGenerationId && !(typeof pendingPausedEndTurn !== 'undefined' && pendingPausedEndTurn)) {
        return;
    }

    if (typeof isTurnTransitioning !== 'undefined') isTurnTransitioning = false;
    const current = gameState.turnOrder[0];

    if (typeof endedTurnGenerationId !== 'undefined' && typeof activeTurnGenerationId !== 'undefined' && endedTurnGenerationId !== activeTurnGenerationId) {
        endedTurnGenerationId = activeTurnGenerationId;
        if (current && current.unit) {
            if (typeof lastActedTurnUnitId !== 'undefined') lastActedTurnUnitId = current.unit.id;
            applyBushCoverOnTurnEnd(current.unit);
            applyGauchoSteadfastTurnEndEffect(current.unit);
            applyKnightDefensiveStanceIfEligible(current.unit);
            applyLavaTurnEndEffect(current.unit);
            applyPoisonTurnEndEffect(current.unit);
            if (typeof processAdjacentInfectionSpreadOnTurnEnd === 'function') processAdjacentInfectionSpreadOnTurnEnd(current.unit);
            applyGloryOfBloodTurnEndEffect(current.unit);
            applyInspiredTurnEndEffect(current.unit);
            applyWuXingTurnEndEffect(current.unit);

            // Doratismos (Hoplite T2 Counter Passive)
            if (current.unit && !isUnitUnconscious(current.unit)) {
                const hoplitesWithDoratismos = getAllLivingBattleUnits().filter(h =>
                    h && h.id !== current.unit.id && !isUnitUnconscious(h) && !areUnitsTeammates(h, current.unit) &&
                    hasEquippedPassiveEffect(h, 'hoplite_doratismos') &&
                    getPhalanxSideZoneTiles(h).some(pt => pt.x === current.unit.x && pt.y === current.unit.y)
                );
                hoplitesWithDoratismos.forEach(hoplite => {
                    if (isUnitUnconscious(current.unit) || isUnitUnconscious(hoplite)) return;
                    const prevAct = gameState.activeActionData;
                    const prevHasAtk = hoplite.hasAttacked;
                    const prevTok = hoplite.tpChargedTurnId;
                    hoplite.tpChargedTurnId = `${gameState.aiTurnNumber || 0}:${hoplite.id}`;
                    gameState.activeActionData = null;
                    const doraRes = executeAttack(hoplite, current.unit);
                    gameState.activeActionData = prevAct;
                    hoplite.hasAttacked = prevHasAtk;
                    hoplite.tpChargedTurnId = prevTok;
                    const doraLines = String(doraRes || '').split('\n').slice(1).filter(Boolean);
                    const doraMsg = `[Doratismos (${hoplite.name}): ${doraLines.join(' ') || 'attacked!'}]`;
                    logMessage(doraMsg);
                    recordTurnEvent(doraMsg);
                });
            }

            if (typeof tickUnitRentEquipment === 'function') tickUnitRentEquipment(current.unit);
            current.unit.tempTurnMoveBonus = 0;

            if (isUnitInvisible(current.unit) && current.unit.startedTurnInvisible) {
                const prevTurns = typeof current.unit.invisibleTurnsRemaining === 'number' ? current.unit.invisibleTurnsRemaining : 2;
                if (prevTurns - 1 <= 0) revealInvisibleUnit(current.unit, 'duration expired');
                else current.unit.invisibleTurnsRemaining = prevTurns - 1;
            }
            if (current.unit.fullDefenseActive) {
                if (current.unit.turnStartCountedFullDefense) {
                    current.unit.fullDefenseActive = false;
                    current.unit.turnStartCountedFullDefense = false;
                } else {
                    current.unit.turnStartCountedFullDefense = true;
                }
            }
            finalizeTurnLog(current.unit);
        }
    }

    if (typeof isBattleBetweenTurnsPaused === 'function' && isBattleBetweenTurnsPaused()) {
        if (typeof pendingPausedEndTurn !== 'undefined') pendingPausedEndTurn = true;
        if (typeof updateCommandsTab === 'function') updateCommandsTab();
        return;
    }
    if (typeof pendingPausedEndTurn !== 'undefined') pendingPausedEndTurn = false;
    const finishedId = current ? current.unit.id : null;

    if (current && current.unit) {
        processBerserkrTurnEndFury(current.unit);
        current.unit.tpOverflow = 0;
        syncUnitTpFlowStatuses(current.unit);
        const unspentTp = Math.min(2, Math.max(0, getUnitCurrentTp(current.unit)));
        current.unit.actionBar = unspentTp * 5;
    }

    advanceActionBars(finishedId);
    syncSurroundedStatuses();
    if (typeof updateBattleTurnSequenceWindows === 'function') updateBattleTurnSequenceWindows();
    startCurrentTurn();
}

// --- 8. Leader Removal & Battle Outcome / Rewards ---
function handleLeaderIconRemovedFromField(unit) {
    if (!unit || !unit.isPartyLeader || gameState.phase !== 'battle') return false;
    const isEnemyTeam = unit.faction === 'enemy';
    const losingTeam = isEnemyTeam ? (gameState.enemies || []) : getSouthTeamUnits();

    unit.isRemovedFromField = true;
    unit.leaderIconRemoved = true;
    setUnitStatus(unit, 'unconscious');

    const aliveWhenLeaderRemovedIds = [];
    losingTeam.forEach(member => {
        if (!member) return;
        member.isRemovedFromField = true;
        if (!isUnitUnconscious(member)) {
            aliveWhenLeaderRemovedIds.push(member.id);
            member.hpCurrent = 0;
            setUnitProtectStacks(member, 0);
            setUnitStatus(member, 'unconscious');
        }
    });

    gameState.leaderDefeatReason = {
        losingFaction: isEnemyTeam ? 'enemy' : 'player',
        leaderName: unit.name,
        leaderId: unit.id,
        skipCouponRollForAliveIds: aliveWhenLeaderRemovedIds
    };

    const teamLabel = isEnemyTeam ? 'Enemy Team' : 'Player Team';
    const msg = `${unit.name}'s Party Leader icon was removed from the field — ${teamLabel} is defeated and removed from the field!`;
    logMessage(msg);
    recordTurnEvent(msg);
    syncSurroundedStatuses();
    checkBattleOver();
    return true;
}

function checkPartyLeaderRemovedDefeat(unit) {
    if (!unit || !unit.isPartyLeader || gameState.phase !== 'battle') return false;
    const koExpiredOrGone = Boolean(
        unit.isRemovedFromField || unit.isRemovedFromBattle || unit.leaderIconRemoved ||
        (typeof unit.koTimer === 'number' && unit.koTimer < 0) ||
        (typeof unit.koTurnsRemaining === 'number' && unit.koTurnsRemaining <= 0) ||
        (typeof unit.koCounter === 'number' && unit.koCounter <= 0)
    );
    if (!koExpiredOrGone) return false;
    return handleLeaderIconRemovedFromField(unit);
}

function checkBattleOver() {
    const southUnits = getSouthTeamUnits();
    const southAlive = southUnits.some(c => !isUnitUnconscious(c));
    const northAlive = (gameState.enemies || []).filter(e => isUnitInBattle(e)).some(e => !isUnitUnconscious(e));

    if (!northAlive || !southAlive) {
        const activeCurrent = gameState.turnOrder?.[0];
        if (activeCurrent && activeCurrent.unit && typeof activeTurnLog !== 'undefined' && activeTurnLog) {
            finalizeTurnLog(activeCurrent.unit);
        }

        if (gameState.isAiVsAiBattle) {
            if (typeof isAiBattlePaused !== 'undefined') isAiBattlePaused = false;
            if (typeof pendingPausedEndTurn !== 'undefined') pendingPausedEndTurn = false;
            gameState.phase = !northAlive ? 'victory' : 'defeat';
            gameState.lastBattleSummary = [];
            gameState.lastBattleLootDrops = [];
            gameState.lastBattleSoldDrops = [];
            gameState.lastBattleLootGold = 0;
            if (typeof updateAiPauseButtonUI === 'function') updateAiPauseButtonUI();
            appendBattleLog(!northAlive ? '=== SOUTH TEAM (GREEN) WINS! ===' : '=== NORTH TEAM (RED) WINS! ===');
            if (typeof updateBanner === 'function') updateBanner();
            return;
        }

        if (!northAlive) {
            gameState.phase = 'victory';
            const defeatedEnemies = (gameState.battleEnemies && gameState.battleEnemies.length > 0)
                ? gameState.battleEnemies
                : gameState.enemies;
            const baseExpReward = defeatedEnemies.reduce((sum, enemy) => sum + calculateEnemyExpValue(enemy), 0);
            const strengthMod = Math.min(10, Math.max(-10, parseInt(gameState.battleConfig?.strengthModifier ?? 0, 10) || 0));
            const charExpReward = Math.max(1, Math.round(baseExpReward * (1 + 0.05 * strengthMod)));

            gameState.lastBattleSummary = southUnits.map(c => awardBattleExp(c, charExpReward, charExpReward));

            const survivingPartyUnits = southUnits.filter(u => isUnitInBattle(u) && !isUnitUnconscious(u));
            const survivingPartyLuckSum = survivingPartyUnits.reduce((sum, u) => {
                const st = computeCharacterStats(u);
                return sum + (typeof st.loot === 'number' ? st.loot : 5);
            }, 0);
            const basePartyDropChancePct = survivingPartyLuckSum + (strengthMod * 5);

            const droppedItems = [];
            const soldItems = [];
            let totalSoldGold = 0;
            const stash = ensureGameStash();
            const leaderRemovedAliveSet = new Set(
                gameState.leaderDefeatReason?.losingFaction === 'enemy' && Array.isArray(gameState.leaderDefeatReason?.skipCouponRollForAliveIds)
                    ? gameState.leaderDefeatReason.skipCouponRollForAliveIds
                    : []
            );

            if (leaderRemovedAliveSet.size > 0) {
                appendBattleLog('Party Leader removed: skipping coupon rolls only for enemy units that were still alive.');
            }

            const eligibleCouponCandidates = [];
            defeatedEnemies.forEach(enemy => {
                const skipCouponForThisEnemy = leaderRemovedAliveSet.has(enemy.id);
                const eq = enemy?.equipment || {};
                const equippedIds = [eq.mainHand, ...(Array.isArray(eq.offHands) ? eq.offHands : []), eq.armor, eq.accessory1, eq.accessory2].filter(Boolean);

                equippedIds.forEach(itemId => {
                    const itemObj = getCatalogItem(itemId);
                    const itemName = itemObj ? itemObj.name : itemId;
                    const rolledItemLevel = Math.max(0, Number(itemObj?.level) || 0);
                    const itemDropPassProb = Math.min(1, Math.max(0, (basePartyDropChancePct - rolledItemLevel) / 100));
                    if (!skipCouponForThisEnemy) {
                        eligibleCouponCandidates.push({ itemId, itemObj, itemName, enemyName: enemy.name });
                    }
                    if (!skipCouponForThisEnemy && Math.random() < itemDropPassProb) {
                        const couponId = getCouponIdForItem(itemObj);
                        const couponObj = getCatalogItem(couponId);
                        stash.push(couponId);
                        droppedItems.push({ id: couponId, name: couponObj ? couponObj.name : couponId, fromItem: itemName, fromEnemy: enemy.name });
                    } else {
                        const sellGold = typeof getItemSellPrice === 'function' ? getItemSellPrice(itemObj) : Math.max(1, Math.floor(((itemObj && itemObj.cost) || 0) * 0.5));
                        gameState.gold += sellGold;
                        totalSoldGold += sellGold;
                        soldItems.push({ id: itemId, name: itemName, fromEnemy: enemy.name, gold: sellGold });
                    }
                });
            });

            if (droppedItems.length === 0) {
                const fallbackPool = eligibleCouponCandidates.length > 0
                    ? eligibleCouponCandidates
                    : defeatedEnemies.flatMap(enemy => {
                        const eq = enemy?.equipment || {};
                        return [eq.mainHand, ...(Array.isArray(eq.offHands) ? eq.offHands : []), eq.armor, eq.accessory1, eq.accessory2]
                            .filter(Boolean)
                            .map(id => {
                                const obj = getCatalogItem(id);
                                return { itemId: id, itemObj: obj, itemName: obj ? obj.name : id, enemyName: enemy.name };
                            });
                    });

                if (fallbackPool.length > 0) {
                    const picked = fallbackPool[Math.floor(Math.random() * fallbackPool.length)];
                    const couponId = getCouponIdForItem(picked.itemObj);
                    const couponObj = getCatalogItem(couponId);
                    stash.push(couponId);
                    droppedItems.push({ id: couponId, name: couponObj ? couponObj.name : couponId, fromItem: picked.itemName, fromEnemy: picked.enemyName });
                } else {
                    const minEnemyLvl = Math.max(0, Math.min(10, Math.min(...defeatedEnemies.map(e => e.level ?? 0))));
                    const fallbackCouponId = getGearCouponIdForLevel(minEnemyLvl);
                    const fallbackCoupon = getCatalogItem(fallbackCouponId);
                    stash.push(fallbackCouponId);
                    droppedItems.push({ id: fallbackCouponId, name: fallbackCoupon ? fallbackCoupon.name : `Gear Coupon (Lv. ${minEnemyLvl})`, fromItem: 'Victory Reward', fromEnemy: 'Battle' });
                }
            }

            gameState.lastBattleLootDrops = droppedItems;
            gameState.lastBattleSoldDrops = soldItems;
            gameState.lastBattleLootGold = totalSoldGold;

            if (droppedItems.length > 0) {
                appendBattleLog(`Loot Drops (Base ${basePartyDropChancePct}% − Item Lv.): ${droppedItems.map(d => `${d.name} (from ${d.fromEnemy})`).join(', ')}`);
            }
            if (soldItems.length > 0) {
                appendBattleLog(`Sold Unclaimed Enemy Gear (+${totalSoldGold}G): ${soldItems.map(s => `${s.name} for ${s.gold}G`).join(', ')}`);
            }

            applyPostBattleFatigue();
            appendBattleLog('=== VICTORY! ===');
            if (typeof updateBanner === 'function') updateBanner();
            gameState.phase = 'prep';
            if (typeof autoSavePrepState === 'function') autoSavePrepState('pve_victory_rewards');
            gameState.phase = 'victory';
        } else {
            gameState.phase = 'defeat';
            gameState.lastBattleSummary = [];
            applyPostBattleFatigue();
            appendBattleLog('=== DEFEAT ===');
            if (typeof updateBanner === 'function') updateBanner();
            gameState.phase = 'prep';
            if (typeof autoSavePrepState === 'function') autoSavePrepState('pve_defeat');
            gameState.phase = 'defeat';
        }
    }
}