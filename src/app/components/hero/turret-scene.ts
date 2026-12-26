/**
 * The 3D turret in the Harbinger panel. It's the CAD model, moved by the
 * angles the real turret logged.
 *
 * There's one scene for the whole visit. The panel puts its canvas on the
 * page when the clip comes round, so looping doesn't load anything again.
 * It only draws when update() is called or someone drags it.
 *
 * The model comes from scripts/turret-model.py.
 */

import {
    DirectionalLight, EqualDepth, Group, HemisphereLight, Mesh, MeshBasicMaterial, MeshStandardMaterial,
    PerspectiveCamera, Scene, Vector3, WebGLRenderer, type Object3D,
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

/** Degrees. */
export type Aim = { pan: number; tilt: number };

export type TurretScene = {
    canvas: HTMLCanvasElement;
    update: (turret: Aim, hand: Aim) => void;
    resize: () => void;
    /** Back to the angle the video was filmed from. */
    reset: () => void;
};

const RAD = Math.PI / 180;

/** Logged angles to CAD angles, from fitting the CAD to the video. Pan is good to about 0.4 degrees. */
const PAN_AT_ZERO = 224.67;
const TILT_AT_ZERO = -23.1;

/** Along the tilt shaft, in the CAD's own pose. */
const SHAFT = new Vector3(0.9951, 0, 0.0987);
/** Degrees a ring gear turns against the frame per degree of tilt: a 4:1 belt, then 15 teeth on 110. */
const RING_PER_TILT = (4 * 15) / 110;
const BELT = 4;
/** 120 teeth on the rings, 20 on the motors. */
const DRIVE = 120 / 20;

/** Where the phone was, in mm from the middle of the turret. */
const PHONE = new Vector3(361, 273, -30);
const LOOK_AT = new Vector3(0, 12, 0);

const PIECES = ['base', 'upper', 'lower', 'frame', 'arms', 'tilt', 'pinion', 'idler', 'driveA', 'driveB'] as const;
type Piece = (typeof PIECES)[number];

function aim(head: Object3D, tilt: Object3D, { pan, tilt: up }: Aim) {
    head.rotation.y = (PAN_AT_ZERO - pan) * RAD;
    tilt.quaternion.setFromAxisAngle(SHAFT, (up + TILT_AT_ZERO) * RAD);
}

/**
 * A see-through copy of the parts that aim. Drawn in two passes, so only its
 * nearest surface shows, and set back a little, so it's hidden by the real one
 * while they line up.
 */
function ghostOf(arms: Object3D, tilt: Object3D) {
    const behind = { polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 8 };
    const depth = new MeshBasicMaterial({ colorWrite: false, ...behind });
    const tint = new MeshBasicMaterial({ color: '#4ade80', transparent: true, opacity: 0.55, depthFunc: EqualDepth, depthWrite: false, ...behind });
    const copy = (from: Object3D) => {
        const group = new Group();
        group.position.copy(from.position);
        from.traverse((o) => {
            if (!(o instanceof Mesh)) return;
            for (const [material, order] of [[depth, 1], [tint, 2]] as const) {
                const mesh = new Mesh(o.geometry, material);
                mesh.scale.copy(from.scale);
                mesh.renderOrder = order;
                group.add(mesh);
            }
        });
        return group;
    };
    // Marked see-through so that it's drawn after the real turret.
    depth.transparent = true;
    const ghost = { head: copy(arms), tilt: copy(tilt) };
    ghost.head.add(ghost.tilt);
    return ghost;
}

async function create(): Promise<TurretScene> {
    const renderer = new WebGLRenderer({ antialias: true, alpha: true });
    const { scene: model } = await new GLTFLoader().loadAsync('/hero/turret.glb');

    model.traverse((o) => {
        if (!(o instanceof Mesh) || !(o.material instanceof MeshStandardMaterial)) return;
        // The file has no normals, which the loader takes to mean flat shading everywhere.
        if (o.material.name.endsWith('-flat')) return;
        o.geometry.computeVertexNormals();
        o.material.flatShading = false;
        o.material.needsUpdate = true;
    });
    const part = Object.fromEntries(PIECES.map((name) => [name, model.getObjectByName(name)!])) as Record<Piece, Object3D>;
    const ghost = ghostOf(part.arms, part.tilt);
    // Everything that pans.
    const head = new Group();
    head.add(part.frame, part.arms, part.tilt, part.pinion, part.idler);

    const scene = new Scene();
    const sun = new DirectionalLight('#fff', 2);
    sun.position.set(200, 400, 160);
    const fill = new DirectionalLight('#cfe4ff', 0.6);
    fill.position.set(120, 120, -300);
    scene.add(new HemisphereLight('#fff', '#6b6f78', 1), sun, fill, model, head, ghost.head);

    const camera = new PerspectiveCamera(41, 4 / 3, 50, 1500);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableZoom = false;
    controls.enablePan = false;
    controls.minPolarAngle = 0.15;
    controls.maxPolarAngle = 1.55;
    // Swiping up or down over it on a tablet should still scroll the page.
    renderer.domElement.style.touchAction = 'pan-y';

    const draw = () => renderer.render(scene, camera);
    const reset = () => {
        camera.position.copy(PHONE);
        controls.target.copy(LOOK_AT);
        controls.update();
    };
    reset();
    controls.addEventListener('change', draw);

    return {
        canvas: renderer.domElement,
        reset,
        resize() {
            const box = renderer.domElement.parentElement;
            if (!box?.clientWidth) return;
            renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
            renderer.setSize(box.clientWidth, box.clientHeight);
            camera.aspect = box.clientWidth / box.clientHeight;
            camera.updateProjectionMatrix();
            draw();
        },
        update(turret, hand) {
            aim(head, part.tilt, turret);
            aim(ghost.head, ghost.tilt, hand);

            const tilt = (turret.tilt + TILT_AT_ZERO) * RAD;
            const pan = head.rotation.y;
            part.pinion.quaternion.setFromAxisAngle(SHAFT, BELT * tilt);
            part.idler.quaternion.setFromAxisAngle(SHAFT, -BELT * tilt);
            part.upper.rotation.y = pan - RING_PER_TILT * tilt;
            part.lower.rotation.y = pan + RING_PER_TILT * tilt;
            part.driveB.rotation.y = -DRIVE * part.upper.rotation.y;
            part.driveA.rotation.y = -DRIVE * part.lower.rotation.y;
            draw();
        },
    };
}

let made: Promise<TurretScene> | null = null;

/** Rejects if the browser can't do WebGL or the model doesn't load. */
export function loadTurretScene() {
    made ??= create();
    return made;
}
