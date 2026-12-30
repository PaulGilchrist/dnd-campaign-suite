// three.js scene for the sidebar dice tray: a transparent full-viewport
// overlay. The die is thrown from the tray corner, tumbles across the window
// with a bounce, and settles face-up with its engraved number square to the
// camera. The tray's d100 throws a percentile PAIR (two d10s, tens + ones)
// that lands side by side and reports one combined value. A projected
// hit-box element follows the die(s) so clicking dismisses, and the result
// badge is anchored under the settled die(s). Ported from the dnd-tools
// project's dice-roller package, extended for the pair.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
    computeTargetQuaternion,
    displayValueFor,
    faceMappingUrl,
    modelUrl,
    percentileValue,
    rollDie,
} from './diceUtils';

const FOV = 40;
const DIE_SCREEN_FRACTION = 0.085;  // die radius as a fraction of viewport height
const ROLL_MS = 1600;
const REDUCED_MS = 300;
const TUMBLE_END = 0.72;            // flight ends, settle slerp begins
const SETTLE_END = 0.92;            // slerp ends, micro-hop settles
const LANDING_MARGIN = 2.4;         // keep the settled die clear of window edges
const PAIR_SEPARATION = 2.6;        // world units between the two percentile dice
const PAIR_Y_JITTER = 0.5;          // opposing vertical offset — never a stamped line

function easeOutCubic(t) {
    return 1 - Math.pow(1 - t, 3);
}

function easeOutQuad(t) {
    return 1 - (1 - t) * (1 - t);
}

function randomQuaternion() {
    return new THREE.Quaternion().setFromEuler(new THREE.Euler(
        Math.random() * Math.PI * 2,
        Math.random() * Math.PI * 2,
        Math.random() * Math.PI * 2,
    ));
}

// Spreads 3-5 clacks across the tumble phase: stratified slots with jitter
// inside each, so impacts never bunch up or crowd the landing. Times are
// fractions of the roll duration, consumed once each by _fireAudioPhase.
function clackSchedule() {
    const count = 3 + Math.floor(Math.random() * 3);
    const start = 0.06;
    const end = TUMBLE_END - 0.04;
    const slot = (end - start) / count;
    const times = [];
    for (let i = 0; i < count; i += 1) {
        times.push(start + slot * (i + Math.random()));
    }
    return times;
}

// Landing spots in world space, clamped to keep every die clear of the window
// edges (margin). One die lands anywhere (with the same +0.4 y bias dnd-tools
// shipped); the percentile pair lands side by side, PAIR_SEPARATION apart,
// with a small opposing vertical jitter. Pure + rng-injected for unit tests.
export function landingSpots(count, halfW, halfH, margin, rng = Math.random) {
    const maxX = Math.max(0, halfW - margin);
    const maxY = Math.max(0, halfH - margin);
    if (count === 1) {
        return [{
            x: (rng() * 2 - 1) * maxX,
            y: (rng() * 2 - 1) * maxY + 0.4,
        }];
    }
    const cxRange = Math.max(0, maxX - PAIR_SEPARATION / 2);
    const cx = (rng() * 2 - 1) * cxRange;
    const cy = (rng() * 2 - 1) * maxY;
    const jitter = rng() * PAIR_Y_JITTER;
    const clampY = (y) => Math.min(maxY, Math.max(-maxY, y));
    return [
        { x: cx - PAIR_SEPARATION / 2, y: clampY(cy + jitter) },
        { x: cx + PAIR_SEPARATION / 2, y: clampY(cy - jitter) },
    ];
}

export class DiceScene {
    constructor(canvas, hitEl, badgeEl, audio = null) {
        this.hitEl = hitEl;
        this.badgeEl = badgeEl;
        this.audio = audio;
        this.renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        this.scene = new THREE.Scene();
        this.camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 100);
        // Kept modest: hotter lights washed the saturated die bodies to pastels.
        this.scene.add(new THREE.HemisphereLight(0xffffff, 0x334455, 0.85));
        const sun = new THREE.DirectionalLight(0xffffff, 1.9);
        sun.position.set(2, 3, 6);
        this.scene.add(sun);
        this.dice = [];             // live die entries ({mesh, ...anim state})
        this.models = new Map();
        this.mappingPromise = null;
        this.anim = null;
        this.reducedMotion = window.matchMedia
            ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
            : false;
        this._onResize = () => {
            this._layout();
            if (this.dice.length > 0 && !this.anim) {
                this._placeOverlay();
                this._placeBadge();
            }
        };
        window.addEventListener('resize', this._onResize);
        this._layout();
        this._tick = this._tick.bind(this);
        this._raf = requestAnimationFrame(this._tick);
    }

    // Fit the view so a radius-1 die covers DIE_SCREEN_FRACTION of the height.
    _layout() {
        const w = window.innerWidth;
        const h = window.innerHeight;
        this.renderer.setSize(w, h, false);
        const tanHalf = Math.tan((FOV * Math.PI) / 360);
        this.dist = 0.5 / (DIE_SCREEN_FRACTION * tanHalf);
        this.halfH = this.dist * tanHalf;
        this.halfW = this.halfH * (w / Math.max(h, 1));
        this.rPx = DIE_SCREEN_FRACTION * h;
        this.camera.aspect = w / Math.max(h, 1);
        this.camera.position.set(0, 0, this.dist);
        this.camera.updateProjectionMatrix();
    }

    // Whole mapping file once; rejected loads are dropped so a retry can work.
    _mapping() {
        if (!this.mappingPromise) {
            const promise = fetch(faceMappingUrl()).then((res) => {
                if (!res.ok) {
                    throw new Error(`dice face mapping failed (${res.status})`);
                }
                return res.json();
            });
            promise.catch(() => { this.mappingPromise = null; });
            this.mappingPromise = promise;
        }
        return this.mappingPromise;
    }

    // One load per die type; each roll CLONES the prototype so a pair can put
    // two d10s in the scene at once (geometry/material stay shared).
    _model(dieType) {
        if (!this.models.has(dieType)) {
            const promise = new GLTFLoader().loadAsync(modelUrl(dieType)).then((gltf) => {
                // Recentre so the die spins about its own middle regardless of
                // where Blender parked the object when exporting.
                const box = new THREE.Box3().setFromObject(gltf.scene);
                gltf.scene.position.sub(box.getCenter(new THREE.Vector3()));
                return gltf.scene;
            });
            promise.catch(() => { this.models.delete(dieType); });
            this.models.set(dieType, promise);
        }
        return this.models.get(dieType);
    }

    _clearDice() {
        for (const die of this.dice) {
            this.scene.remove(die.mesh);
        }
        this.dice = [];
    }

    _addDie(prototype, face, spot) {
        const mesh = prototype.clone(true);
        this.scene.add(mesh);
        return {
            mesh,
            q0: randomQuaternion(),
            qTarget: computeTargetQuaternion(face.normal, face.up),
            axis: new THREE.Vector3(
                Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5,
            ).normalize(),
            spin: (Math.PI * (2 + Math.random() * 3)) * (Math.random() < 0.5 ? -1 : 1),
            p0: new THREE.Vector3(-this.halfW - 0.6, -this.halfH - 0.6, 0),
            p1: new THREE.Vector3(spot.x, spot.y, 0),
            arcH: 2.2 + Math.random() * 1.4,
            clackAt: this.reducedMotion ? [] : clackSchedule(),
            phaseQ: null,
        };
    }

    // The value the badge shows and the campaign log stamps: the d10 zero
    // reads 10 on a single d10; the percentile pair sums raw faces (00+0=100).
    _resultValue(dieType, faces) {
        if (dieType === 'd100') {
            return percentileValue(faces[0].value, faces[1].value);
        }
        return displayValueFor(dieType, faces[0].value);
    }

    async roll(dieType, callbacks = {}) {
        try {
            const mapping = await this._mapping();
            // d100 is the tray's percentile pair: two d10s (tens + ones).
            const dieTypes = dieType === 'd100' ? ['d10', 'd10'] : [dieType];
            const prototypes = await Promise.all(dieTypes.map((t) => this._model(t)));
            const faces = dieTypes.map((t) => rollDie(mapping[t].faces));
            this._clearDice();
            const spots = landingSpots(dieTypes.length, this.halfW, this.halfH, LANDING_MARGIN);
            this.dice = dieTypes.map((t, i) => this._addDie(prototypes[i], faces[i], spots[i]));
            this.anim = {
                // Seeded on the first RAF tick (_tick's `now` — the RAF clock,
                // never performance.now(): the hex3dScene precedent keeps the
                // eslint browser-globals list untouched).
                start: null,
                duration: this.reducedMotion ? REDUCED_MS : ROLL_MS,
                value: this._resultValue(dieType, faces),
                callbacks,
                done: false,
                impactPlayed: false,
                settlePlayed: false,
            };
            this.audio?.playThrow();
        } catch (err) {
            // A failed load must leave the stage bare: the documented invariant
            // is "a failed die-asset load leaves the error message on screen
            // with no die to click (the hit-box is never placed)". That holds
            // for a FIRST-roll failure only because the dice array starts empty;
            // on a RE-roll the previous die is still resting and its placed
            // hit-box still covers page content. Clear both here so a failed
            // re-roll renders exactly like a failed first roll (error chip, no
            // die, no placed click-absorber). Mirrors dispose()'s teardown.
            this.anim = null;
            this._clearDice();
            this._resetOverlay();
            callbacks.onError?.(err);
        }
    }

    // Flight path: arc from the tray corner to the landing spot, one bounce,
    // then a micro-hop into place.
    _positionAt(die, s, out) {
        if (s < TUMBLE_END) {
            const u = s / TUMBLE_END;
            out.lerpVectors(die.p0, die.p1, u);
            out.y += die.arcH * 4 * u * (1 - u);
            return;
        }
        out.copy(die.p1);
        if (s < SETTLE_END) {
            const u = (s - TUMBLE_END) / (SETTLE_END - TUMBLE_END);
            out.y += die.arcH * 0.16 * 4 * u * (1 - u);
        } else if (s < 1) {
            const u = (s - SETTLE_END) / (1 - SETTLE_END);
            out.y += die.arcH * 0.04 * 4 * u * (1 - u);
        }
    }

    // Screen-space position of one die, for the dismiss hit-box and badge.
    _screenCenter(mesh) {
        const v = mesh.position.clone().project(this.camera);
        return {
            x: ((v.x + 1) / 2) * window.innerWidth,
            y: ((1 - v.y) / 2) * window.innerHeight,
        };
    }

    _placeOverlay() {
        if (!this.hitEl || this.dice.length === 0) {
            return;
        }
        const centers = this.dice.map((die) => this._screenCenter(die.mesh));
        let minX = Infinity;
        let maxX = -Infinity;
        let minY = Infinity;
        let maxY = -Infinity;
        for (const c of centers) {
            minX = Math.min(minX, c.x);
            maxX = Math.max(maxX, c.x);
            minY = Math.min(minY, c.y);
            maxY = Math.max(maxY, c.y);
        }
        this.hitEl.style.left = `${minX - this.rPx}px`;
        this.hitEl.style.top = `${minY - this.rPx}px`;
        this.hitEl.style.width = `${maxX - minX + this.rPx * 2}px`;
        this.hitEl.style.height = `${maxY - minY + this.rPx * 2}px`;
    }

    // The inverse of _placeOverlay: drop the imperatively-placed hit-box
    // geometry so it returns to its unplaced default state (the state a
    // FIRST-roll failure leaves it in). Called from roll()'s catch so a
    // failed RE-roll never keeps the previous die's placed click-absorber.
    _resetOverlay() {
        if (!this.hitEl) {
            return;
        }
        this.hitEl.style.left = '';
        this.hitEl.style.top = '';
        this.hitEl.style.width = '';
        this.hitEl.style.height = '';
    }

    // Badge under the pair: horizontally centered between the dice, below the
    // lower one.
    _placeBadge() {
        if (!this.badgeEl || this.dice.length === 0) {
            return;
        }
        const centers = this.dice.map((die) => this._screenCenter(die.mesh));
        const sumX = centers.reduce((sum, c) => sum + c.x, 0);
        const maxY = Math.max(...centers.map((c) => c.y));
        this.badgeEl.style.left = `${sumX / centers.length}px`;
        this.badgeEl.style.top = `${maxY + this.rPx + 10}px`;
    }

    // One-shot audio cues pinned to the animation timeline: clacks during the
    // tumble (from every die's schedule, capped at one per frame so a
    // backgrounded tab's catch-up never machine-guns), the landing thud at
    // TUMBLE_END, the settle click at SETTLE_END. The throw fires in roll();
    // reduced motion keeps only throw + settle.
    _fireAudioPhase(anim, s) {
        if (!this.audio) {
            return;
        }
        let clackPlayed = false;
        for (const die of this.dice) {
            while (die.clackAt.length > 0 && s >= die.clackAt[0]) {
                die.clackAt.shift();
                if (!clackPlayed) {
                    this.audio.playClack();
                    clackPlayed = true;
                }
            }
        }
        if (!this.reducedMotion && s >= TUMBLE_END && !anim.impactPlayed) {
            anim.impactPlayed = true;
            this.audio.playImpact();
        }
        if (s >= SETTLE_END && !anim.settlePlayed) {
            anim.settlePlayed = true;
            this.audio.playSettle();
        }
    }

    _advanceDie(die, s) {
        if (this.reducedMotion) {
            die.mesh.position.copy(die.p1);
            die.mesh.quaternion.copy(die.q0).slerp(die.qTarget, easeOutCubic(s));
            return;
        }
        this._positionAt(die, s, die.mesh.position);
        if (s < TUMBLE_END) {
            const u = s / TUMBLE_END;
            die.mesh.quaternion.copy(die.q0)
                .multiply(new THREE.Quaternion().setFromAxisAngle(
                    die.axis, die.spin * easeOutQuad(u),
                ));
            return;
        }
        if (!die.phaseQ) {
            die.phaseQ = die.mesh.quaternion.clone();
        }
        const u = easeOutCubic((s - TUMBLE_END) / (SETTLE_END - TUMBLE_END));
        die.mesh.quaternion.copy(die.phaseQ).slerp(die.qTarget, u);
    }

    _finishRoll(anim) {
        anim.done = true;
        for (const die of this.dice) {
            die.mesh.quaternion.copy(die.qTarget);
            die.mesh.position.copy(die.p1);
        }
        this.anim = null;
        this._placeOverlay();
        this._placeBadge();
        anim.callbacks.onResult?.(anim.value);
    }

    _tick(now) {
        this._raf = requestAnimationFrame(this._tick);
        const anim = this.anim;
        if (anim && this.dice.length > 0) {
            if (anim.start === null) {
                anim.start = now;
            }
            const s = Math.min(1, (now - anim.start) / anim.duration);
            for (const die of this.dice) {
                this._advanceDie(die, s);
            }
            this._fireAudioPhase(anim, s);
            this._placeOverlay();
            if (s >= 1 && !anim.done) {
                this._finishRoll(anim);
            }
        } else if (this.dice.length > 0) {
            this._placeOverlay();
        }
        this.renderer.render(this.scene, this.camera);
    }

    dispose() {
        cancelAnimationFrame(this._raf);
        window.removeEventListener('resize', this._onResize);
        this.anim = null;
        this._clearDice();
        this.renderer.dispose();
    }
}