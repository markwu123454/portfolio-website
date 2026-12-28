/**
 * The projects in the gallery on the home page, in the order they show up.
 * To add one: put its photos next to this file, then add an entry to WORK.
 * Its panel opens at /#<slug>, and old /projects/<slug> links land there too.
 *
 * Keep the text to things that stay true. No status, next steps, version
 * numbers or user counts, so nothing here needs updating later.
 */

import type { StaticImageData } from 'next/image';

import aetheriusPark from './aetherius-park.webp';
import aetheriusTurn from './aetherius-turn.webp';
import caeliferHop from './caelifer-hop.webp';
import harbingerTurret from './harbinger-turret.webp';

import gcsConnected from '../projects/aetherius-gcs/gcs-hardware.png';
import gcsFlashing from '../projects/aetherius-gcs/gcs-firmware.png';
import aetheriusAirframe from '../projects/aetherius/hero-airframe.jpg';
import caeliferTube from '../projects/caelifer/cad-transparent.png';
import caeliferPlatformCad from '../projects/caelifer/cad-frame.png';
import caeliferAvionics from '../projects/caelifer/build-avionics-top.webp';
import caeliferBench from '../projects/caelifer/bench-run-poster.webp';
import caeliferFlow from '../projects/caelifer/flow-sim.png';
import crowdPlaza from '../projects/crowd-flow/dashboard-riverside-plaza.png';
import crowdEgress from '../projects/crowd-flow/egress.png';
import crowdCpu from '../projects/crowd-flow/early-cpu-draft.png';
import harbingerBase from '../projects/harbinger/turret-angle.webp';
import harbingerBay from '../projects/harbinger/electronics-bay.png';
import goodGame from '../projects/infernope/good-game-03.jpg';
import goodGameCad from '../projects/infernope/good-game-01.png';
import goodGameParts from '../projects/infernope/good-game-04.jpg';
import mad from '../projects/infernope/mad-02.jpg';
import madSpinning from '../projects/infernope/mad-03.png';
import madIterations from '../projects/infernope/mad-04.png';
import opCad from '../projects/infernope/op-01.png';
import opCalc from '../projects/infernope/op-02.png';
import helloKitty from '../projects/infernope/hello-kitty.png';
import reynolds from '../projects/infernope/reynolds-pamphlet.png';
import bot300g from '../projects/infernope/300g-bot-02.png';
import rightAngle from '../projects/infernope/right-angle.png';
import doomstone from '../projects/infernope/doomstone.png';
import thwack from '../projects/infernope/thwack-01.png';
import mtFind from '../projects/mercedtime/find-classes.png';
import mtPlan from '../projects/mercedtime/plan.png';
import mtSchedule from '../projects/mercedtime/schedule.png';
import mtDegree from '../projects/mercedtime/degree.png';
import frcPit from '../projects/sprocket-frc/pit-banner.webp';
import frc2025 from '../projects/sprocket-frc/robot-pits.webp';
import frc2025Cad from '../projects/sprocket-frc/2025-reefscape.png';
import frc2026Cad from '../projects/sprocket-frc/2026-rebuilt.png';
import scoutingApp from '../projects/sprocketstats/scouting-app-2026-event2.png';
import scoutingReview from '../projects/sprocketstats/scouting-2026.png';
import scoutingTracking from '../projects/sprocketstats/yolo-bytetrack-tracking.png';
import scoutingPaths from '../projects/sprocketstats/v3/field-trajectories.png';

export interface WorkPhoto {
    src: StaticImageData;
    alt: string;
    caption: string;
    /** Plays over the photo as a muted loop. */
    video?: string;
    /** `contain` shows the whole image on the drafting grid, for CAD and odd shapes. */
    fit?: 'cover' | 'contain';
    /** CSS object-position, for photos that get cropped. */
    position?: string;
    /** Spans both columns of the panel, uncropped. */
    wide?: boolean;
}

export interface WorkItem {
    slug: string;
    title: string;
    /** Under the title on the tile. A few words. */
    line: string;
    /** In the panel. One to three sentences. */
    text: string;
    tile: Pick<WorkPhoto, 'src' | 'position'>;
    /** `big` takes four spots in the gallery, `wide` takes two next to each other. */
    size?: 'big' | 'wide';
    /** Shape of the photos in the panel that aren't `wide`. 4/3 unless set. */
    ratio?: string;
    links?: Array<{ label: string; href: string }>;
    photos: WorkPhoto[];
}

export const WORK: WorkItem[] = [
    {
        slug: 'infernope',
        title: 'Team Infernope',
        line: 'Twelve combat robots in three years',
        text: 'Three years of combat robotics. Twelve robots, one end-of-year tournament win.',
        tile: { src: mad, position: '50% 45%' },
        size: 'big',
        links: [
            { label: 'Team blog', href: 'https://teaminfernope.wordpress.com/' },
            { label: 'YouTube', href: 'https://www.youtube.com/@TeamInfernope/featured' },
        ],
        photos: [
            { src: goodGame, alt: 'Good Game, 3D printed in white and teal, seen from above.', caption: 'Good Game. 1st place. Modular weapon, wedges, wheels and wheel guard.' },
            { src: goodGameCad, fit: 'contain', alt: 'CAD of Good Game: a teal and white chassis with a vertical disk weapon and three front wedges.', caption: 'Good Game in CAD, with the disk.' },
            { src: mad, alt: 'MAD printed in white and teal, sitting on a tiled floor.', caption: 'MAD. 2nd place. Horizontal bar spinner on 6S.' },
            { src: madSpinning, alt: 'MAD spinning on a checkered floor, its weapon blurred.', caption: 'MAD, weapon test.' },
            { src: helloKitty, fit: 'contain', alt: 'CAD of Hello Kitty: a teal drum-style egg-beater with red wheels and a cat-shaped top plate.', caption: 'Hello Kitty. 3rd place. Egg-beater built in 3 days.' },
            { src: reynolds, fit: 'contain', alt: 'CAD of The Reynolds Pamphlet: a teal wedge-shaped hammer bot with an orange feather-shaped hammer.', caption: 'The Reynolds Pamphlet. 4th place. Hammer on a torsion spring and sector herringbone gear.' },
            { src: opCad, fit: 'contain', alt: 'CAD of OP: a vertical disk spinner with large yellow and orange wheels.', caption: 'OP. Vertical disk spinner storing over 200 J.' },
            { src: opCalc, fit: 'contain', alt: 'OP’s weapon test calculations: a spectrogram, then the working for weapon speed and stored energy.', caption: 'OP’s weapon speed, worked out from its sound.' },
            { src: bot300g, alt: 'The 300g Bot, printed in white, driving in an arena with a blue light on.', caption: '300g Bot. Vertical beater bar with a pocketed chassis.' },
            { src: rightAngle, fit: 'contain', alt: 'CAD of Right Angle: an orange horizontal disk under a teal frame.', caption: 'Right Angle. Bristle-drive horizontal spinner.' },
            { src: doomstone, fit: 'contain', alt: 'CAD of Doomstone: a teal chassis with a long orange horizontal bar weapon.', caption: 'Doomstone. My first fully working robot with an active weapon.' },
            { src: thwack, fit: 'contain', alt: 'CAD of Thwack!: a teal box chassis with its internals and orange wheels visible.', caption: 'Thwack! Swappable attachments on one chassis.' },
            { src: madIterations, fit: 'contain', alt: 'MAD’s parts laid out flat in CAD.', caption: 'Every CAD iteration of MAD.' },
            { src: goodGameParts, fit: 'contain', alt: 'Good Game’s printed parts, motors and wiring laid out on a white board.', caption: 'Good Game, taken apart.' },
        ],
    },
    {
        slug: 'sprocket-frc',
        title: 'FRC Team 3473',
        line: 'Two seasons on the CAD subteam',
        text: 'I designed the intake and climb in 2025, then the indexer in 2026, which includes the storage and superstructure. I also repaired the team’s 60 W CO2 laser cutter and ran it.',
        tile: { src: frc2025, position: '50% 62%' },
        size: 'big',
        links: [
            { label: '2025 CAD', href: 'https://grabcad.com/library/frc-team-3473-reefscape-cad-1' },
            { label: '2026 CAD', href: 'https://grabcad.com/library/frc-team-3473-rebuilt-cad-1' },
            { label: 'The Blue Alliance', href: 'https://www.thebluealliance.com/team/3473' },
        ],
        photos: [
            { src: frc2025, position: '50% 60%', alt: 'Team 3473’s 2025 robot on the pit floor: a tall elevator, white intake rollers and blue 3473 bumpers.', caption: '2025 robot.' },
            { src: frc2025Cad, fit: 'contain', alt: 'CAD of Team 3473’s 2025 Reefscape robot: a tall elevator on purple bumpers.', caption: '2025 robot CAD.' },
            { src: frc2026Cad, fit: 'contain', alt: 'CAD of Team 3473’s 2026 Rebuilt robot with purple TEAM SPROCKET bumpers.', caption: '2026 robot CAD.' },
            { src: frcPit, alt: 'Team Sprocket FRC 3473’s pit: purple banners showing every robot since 2013, a sponsor banner and a cardboard rocket.', caption: 'The pit.' },
        ],
    },
    {
        slug: 'mercedtime',
        title: 'MercedTime',
        line: 'Class search and planning extension',
        text: 'Chrome extension that replaces the read side of UC Merced’s registration pages: class search, schedules, planning and a degree roadmap. An independent student project.',
        tile: { src: mtSchedule, position: '0% 0%' },
        size: 'wide',
        ratio: '16/10',
        links: [
            { label: 'Chrome Web Store', href: 'https://chromewebstore.google.com/detail/hjppipajfmgbkocbjejafmmdommjbnpg?utm_source=portfolio-website-project' },
            { label: 'mercedtime.com', href: 'https://mercedtime.com' },
        ],
        photos: [
            { src: mtFind, alt: 'Find classes: a searchable course list with open seats, times and a section detail panel.', caption: 'Class search, with seats, waitlists, exams and prerequisites in one view.' },
            { src: mtSchedule, alt: 'Schedule: a weekly calendar of registered classes with free time between them.', caption: 'The week, with a one-click image export.' },
            { src: mtPlan, alt: 'Plan: every semester listed with planned courses and unit totals.', caption: 'Multi-semester plan.' },
            { src: mtDegree, alt: 'Degree: each requirement marked done, in progress, planned or needed.', caption: 'Unofficial degree roadmap, built from the uAchieve audit and your plan.' },
        ],
    },
    {
        slug: 'aetherius-gcs',
        title: 'Aetherius GCS',
        line: 'Ground station for ArduPilot',
        text: 'Desktop ground station for ArduCopter and ArduPlane: firmware flashing, calibration, setup, prearm, missions and a Lua IDE. Tauri, Rust and React.',
        tile: { src: gcsConnected, position: '30% 100%' },
        links: [{ label: 'GitHub', href: 'https://github.com/markwu123454/Aetherius-GCS-v3' }],
        photos: [
            { src: gcsConnected, wide: true, alt: 'Aetherius GCS: console log on the left, satellite map in the centre, prearm failures on the right, attitude indicator and telemetry below.', caption: 'Connected to the flight controller, with prearm checks on the right.' },
            { src: gcsFlashing, wide: true, alt: 'Aetherius GCS firmware installer: a checklist of steps from connecting the board to flashing, with a progress bar partway through.', caption: 'Firmware flashing as a step-by-step checklist.' },
        ],
    },
    {
        slug: 'aetherius',
        title: 'Aetherius UAV',
        line: '2 m twin-boom fixed wing',
        text: 'Off-the-shelf twin-boom airframe in foam and carbon fiber, with avionics I sourced and fitted: Pixhawk 6X, ArduPlane and SiK telemetry. Flown on RC in FBWA, with my own ground station.',
        tile: { src: aetheriusTurn },
        photos: [
            { src: aetheriusPark, wide: true, alt: 'Aetherius flying level toward the camera, just above a tree and some houses.', caption: 'In FBWA over the park.' },
            { src: aetheriusAirframe, alt: 'Aetherius’s white twin-boom airframe on a table, with wiring and parts around it.', caption: 'The airframe on the table, with avionics going in.' },
            { src: aetheriusTurn, alt: 'Aetherius banking in a turn above some trees.', caption: 'Banked into a turn.' },
        ],
    },
    {
        slug: 'caelifer',
        title: 'Caelifer',
        line: 'Tube-launchable coaxial EDF drone',
        text: 'Tube-launchable coaxial EDF tailsitter in a 150 mm finless airframe, steered by servo-actuated exhaust vanes with no external control surfaces. Both fans get the same throttle, so yaw comes from the vanes too. The photos show its test platform.',
        tile: { src: caeliferHop },
        photos: [
            { src: caeliferHop, alt: 'The Caelifer test platform just off a garage floor, blowing dust under it.', caption: 'The test platform during a hop test.' },
            { src: caeliferAvionics, position: '50% 14%', alt: 'The test platform’s top ring from above, with the flight controller, GPS and wiring.', caption: 'From above: Pixhawk 6C Mini and M10 GPS on the top ring.' },
            { src: caeliferBench, alt: 'The test platform on a desk, held down by hand during a bench run.', caption: 'Bench test, held down by hand.' },
            { src: caeliferTube, fit: 'contain', alt: 'Transparent CAD render of Caelifer: a tall tube with a rounded nose, the EDF pair and fins visible inside.', caption: 'The drone’s airframe in SolidWorks.' },
            { src: caeliferPlatformCad, fit: 'contain', alt: 'SolidWorks render of the test platform: the EDF tube with vane servos and four legs at the base, battery and avionics rings above.', caption: 'The test platform in SolidWorks.' },
            { src: caeliferFlow, fit: 'contain', alt: 'SolidWorks Flow Simulation: streamlines flowing past a cutaway of Caelifer’s nose and tube.', caption: 'Flow Simulation, used to catch geometry that would spike drag.' },
        ],
    },
    {
        slug: 'sprocketstats',
        title: 'SprocketStats',
        line: 'Match scouting for FRC',
        text: 'Scouting app, match prediction and data sharing for Team 3473, plus computer vision work on match video. Used live at 3 competitions, now handed off to the team. The video work locates the camera from the field’s AprilTags, and scores each bumper read against the six teams in the match.',
        tile: { src: scoutingApp, position: '60% 40%' },
        ratio: '16/10',
        links: [{ label: 'sprocketstats.com', href: 'https://sprocketstats.com' }],
        photos: [
            { src: scoutingApp, wide: true, alt: 'Scouting app mid-match: task buttons on the left, field map in the middle, made and missed shot sliders on the right.', caption: 'The scouting app during a match.' },
            { src: scoutingTracking, alt: 'Competition broadcast with a labelled box around every robot, such as “blue 0.82” and “red 0.86”.', caption: 'Robot detection on a match broadcast.' },
            { src: scoutingPaths, fit: 'contain', alt: 'Top-down field map covered in red and blue robot paths.', caption: 'Robot paths mapped onto the field.' },
            { src: scoutingReview, wide: true, alt: 'Match review: red and blue bars comparing each robot’s scouted contributions.', caption: 'Match review: what each robot contributed.' },
        ],
    },
    {
        slug: 'harbinger',
        title: 'Harbinger',
        line: 'Pan and tilt camera tracker',
        text: 'Motorized pan and tilt mount that turns a small camera to follow a face or hand. Two gimbal motors drive it through a geared differential, with field-oriented control on an ESP32. A Kalman filter on each axis makes up for the 100 ms or so that hand detection takes.',
        tile: { src: harbingerTurret, position: '50% 40%' },
        links: [
            { label: 'Firmware (older version)', href: 'https://github.com/markwu123454/Harbinger' },
            { label: 'App (older version)', href: 'https://github.com/markwu123454/HarbingerApp' },
        ],
        photos: [
            { src: harbingerTurret, wide: true, alt: 'Harbinger from the front: a camera mount on two blue arms inside a black ring gear, driven by two small pinions.', caption: 'The mount while tracking.' },
            { src: harbingerBase, alt: 'Harbinger’s yellow base at an angle: a black ring gear on bearings, driven by two blue pinions.', caption: 'An earlier base, with the ring gear on bearings.' },
            { src: harbingerBay, alt: 'Harbinger’s yellow base from above, full of wiring, a mesh-covered power supply, the ESP32 board and motor drivers.', caption: 'Inside that base: ESP32 board, motor drivers and power supply.' },
        ],
    },
    {
        slug: 'crowd-flow',
        title: 'Crowd Flow',
        line: 'Crowd simulation on the GPU',
        text: 'Crowd simulation prototype in Godot, with the per-agent work moved into GPU shaders.',
        tile: { src: crowdEgress, position: '45% 60%' },
        ratio: '16/10',
        links: [{ label: 'GitHub', href: 'https://github.com/markwu123454/CrowdFlow' }],
        photos: [
            { src: crowdEgress, wide: true, alt: 'Crowd Flow at 18:45: dense green crowds streaming toward four exits of the plaza.', caption: '2,362 people still on site, draining through four exits.' },
            { src: crowdPlaza, alt: 'Crowd Flow at 18:03: a top-down plaza with scattered green agents, a clock and occupancy panel, and a schedule bar.', caption: 'The plaza earlier in the evening.' },
            { src: crowdCpu, fit: 'contain', alt: 'The first CPU-only simulation: a dark window of orange and blue agent dots with a stats line along the bottom.', caption: 'The first version, running on the CPU.' },
        ],
    },
];
