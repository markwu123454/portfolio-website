import { Shot } from '@/app/components/project/media';
import { defineProject } from '../types';
import electronicsBay from './electronics-bay.png';
import turretAngle from './turret-angle.webp';

export default defineProject({
    slug: 'harbinger',
    title: 'Harbinger',
    subtitle: 'pan and tilt camera tracker.',
    summary: 'Motorized pan and tilt mount that follows a selected face or hand.',
    domain: 'Robotics',
    status: 'paused',
    years: { start: 2026, end: 2026 },
    role: 'Solo',

    hero: (
        <Shot
            src={turretAngle}
            alt="Harbinger’s yellow base at an angle: a black ring gear on bearings, driven by two blue pinions."
            priority
        />
    ),
    thumb: turretAngle,

    stack: ['ESP32', 'SimpleFOC', 'Tauri'],
    links: [
        { kind: 'repo', label: 'Harbinger', href: 'https://github.com/markwu123454/Harbinger' },
        { kind: 'repo', label: 'HarbingerApp', href: 'https://github.com/markwu123454/HarbingerApp' },
    ],
    stats: [
        { label: 'MCU', value: 'ESP32' },
        { label: 'Drive', value: 'Gimbal motors · FOC' },
    ],

    highlights: [
        {
            media: <Shot src={electronicsBay} alt="Harbinger’s yellow base from above, full of wiring, a mesh-covered power supply, the ESP32 board and motor drivers." />,
            wide: true,
            caption: 'Inside the base: the ESP32 board, motor drivers and power supply.',
        },
    ],

    outlook: {
        now: 'Two gimbal motors drive the mount through a geared differential, with field-oriented control on an ESP32 and detection on a laptop.',
    },
});
