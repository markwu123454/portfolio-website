/**
 * Home — /
 *
 * Nearly the whole site: the video, the projects, a short bio and contact.
 * Projects are in content/work and the video's clips in hero/. Everything
 * else is written right here.
 *
 * #work, #about, #experiments and #contact are linked from the menu, the
 * footer and redirects in next.config.ts. Any project's #slug opens its panel,
 * and #play-slug starts the video on its clip.
 */

import Link from 'next/link';
import type { ReactNode } from 'react';
import type { Metadata } from 'next';
import { HeroShowcase } from '../components/hero/showcase';
import { WorkGallery } from '../components/work/work-gallery';
import { WorkPanel } from '../components/work/work-panel';

export const metadata: Metadata = {
    title: { absolute: 'Mark Wu' },
};

const SKILLS: Array<[string, string]> = [
    ['Software', 'TypeScript, Python, React / Next.js, FastAPI, Tauri'],
    ['Familiar', 'Rust, C++'],
    ['Hardware', 'Pixhawk, Raspberry Pi, ESP32, Arduino, MAVLink'],
    ['CAD', 'SolidWorks (primary), Onshape, Fusion 360'],
    ['Workshop', '3D printing, Soldering'],
];

const THANKS: Array<[string, string]> = [
    ['Combat', 'Mark Duffield: mentor of Team Infernope.'],
    ['FRC', 'Gabriel Aguilar & Luis De La Cruz: mentors of Team 3473.'],
];

const EXPERIMENTS: Array<[title: string, href: string]> = [
    ['Snake', '/experiments/snake'],
    ['Snake Versus', '/experiments/snake-versus'],
    ['State Space', '/experiments/state-space'],
    ['Digital Footprint Mirror', '/experiments/digital-footprint'],
    ['Pull Planner', '/experiments/pull-planner'],
    ['UI Collection', '/experiments/ui-collection'],
];

const LINKS: Array<{ kicker: string; label: string; href: string; glyph?: string }> = [
    { kicker: 'Email', label: 'me@markwu.org', href: 'mailto:me@markwu.org' },
    { kicker: 'GitHub', label: 'github.com/markwu123454', href: 'https://github.com/markwu123454' },
    { kicker: 'LinkedIn', label: 'linkedin.com/in/mark-mai-wu', href: 'https://linkedin.com/in/mark-mai-wu' },
    { kicker: 'GrabCAD', label: 'grabcad.com/mark.wu-20', href: 'https://grabcad.com/mark.wu-20' },
    { kicker: 'MuseScore', label: 'musescore.com/user/50654162', href: 'https://musescore.com/user/50654162' },
    { kicker: 'Resume', label: 'resume.pdf', href: '/resume.pdf#view=FitV', glyph: '↓' },
];

export default function HomePage() {
    return (
        <main>
            <HeroShowcase />
            <div className="max-w-275 mx-auto px-4 sm:px-8 pb-16 sm:pb-24">
                <section className="pt-8 sm:pt-12 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-6">
                    <div>
                        <h1 className="m-0 font-semibold leading-[1.05] tracking-[-0.025em] text-[clamp(34px,5vw,56px)]">
                            Mark Wu
                        </h1>
                        <p className="mt-2 sm:mt-3 mb-0 text-base sm:text-lg leading-normal text-fg-muted">
                            Mechanical engineering at UC Merced, aerospace emphasis.
                        </p>
                    </div>
                    <div className="flex gap-3 shrink-0">
                        <Button href="/resume.pdf#view=FitV" primary>Resume</Button>
                        <Button href="mailto:me@markwu.org">Email me</Button>
                    </div>
                </section>

                <Section id="work" num="01" title="Work">
                    <WorkGallery />
                </Section>

                <Section id="about" num="02" title="About">
                    <div className="mt-5 sm:mt-6 grid md:grid-cols-2 gap-x-12 gap-y-8 items-start">
                        <div className="grid gap-4 text-[15.5px] leading-[1.7] text-fg-muted">
                            <p className="m-0">
                                Mechanical engineering student at UC Merced, aerospace emphasis, with a minor in Data
                                Science and Computing, class of 2030. I started engineering with VEX IQ and LEGO FLL in
                                middle school, moved on to combat robotics for three years, then FRC with Team 3473, on
                                the CAD subteam and as the scouting app’s technical lead.
                            </p>
                            <p className="m-0">
                                At UC Merced I’m an undergraduate researcher in Robotics@UCMerced, on the Robotics Society’s
                                BattleBots team, and in AIAA on the UAV and CubeSat subteams.
                            </p>
                        </div>
                        <div className="grid gap-6">
                            <Facts label="Skills" rows={SKILLS} />
                            <Facts label="Acknowledgements" rows={THANKS} />
                        </div>
                    </div>
                </Section>

                <Section id="experiments" num="03" title="Experiments">
                    <ul className="list-none m-0 mt-5 p-0 flex flex-wrap gap-2">
                        {EXPERIMENTS.map(([title, href]) => (
                            <li key={href}>
                                <Link
                                    href={href}
                                    className="block py-2 px-3.5 rounded-full border border-rule-strong text-[14px] text-fg no-underline hover:border-accent hover:text-accent transition-colors duration-150"
                                >
                                    {title}
                                </Link>
                            </li>
                        ))}
                    </ul>
                </Section>

                <Section id="contact" num="04" title="Reach out any time." kicker="GET IN TOUCH">
                    <p className="mt-5 mb-6 text-base text-fg-muted max-w-155 leading-relaxed">
                        Email preferably, you can check out this website or my github while you wait. Please don’t use
                        LinkedIn or phone number since I don’t check them.
                    </p>
                    <ul className="list-none m-0 p-0">
                        {LINKS.map((l) => (
                            <li key={l.kicker} className="border-t border-rule">
                                <a
                                    href={l.href}
                                    {...newTab(l.href)}
                                    className="
                                        py-3.5 text-fg no-underline items-baseline group
                                        flex flex-col gap-0.5
                                        sm:grid sm:grid-cols-[110px_minmax(0,1fr)_24px] sm:gap-4
                                    "
                                >
                                    <Label>{l.kicker}</Label>
                                    <span className="text-[15px] sm:text-base text-fg font-medium group-hover:text-accent transition-colors duration-150">
                                        {l.label}
                                    </span>
                                    <span aria-hidden className="hidden sm:block font-mono text-accent text-sm text-right">
                                        {l.glyph ?? '↗'}
                                    </span>
                                </a>
                            </li>
                        ))}
                    </ul>
                </Section>
            </div>
            <WorkPanel />
        </main>
    );
}

/** Email links open the mail app, so a new tab would just stay empty. */
const newTab = (href: string) => href.startsWith('mailto:') ? {} : { target: '_blank', rel: 'noopener noreferrer' };

function Section({ id, num, title, kicker, children }: {
    id?: string;
    num: string;
    title: string;
    kicker?: string;
    children: ReactNode;
}) {
    return (
        <section id={id} className="pt-12 sm:pt-16 scroll-mt-12">
            <header className="flex items-baseline gap-4 pb-3.5 border-b border-rule-strong">
                <span className="font-mono text-xs tracking-[0.16em] text-accent shrink-0">{num}</span>
                <div className="min-w-0 flex-1">
                    {kicker && <div className="mb-1.5"><Label>{kicker}</Label></div>}
                    <h2 className={`m-0 font-semibold tracking-tight-2 leading-tight ${kicker ? 'text-[18px] sm:text-[22px]' : 'text-[22px] sm:text-[28px]'}`}>
                        {title}
                    </h2>
                </div>
            </header>
            {children}
        </section>
    );
}

function Facts({ label, rows }: { label: string; rows: Array<[string, string]> }) {
    return (
        <dl aria-label={label} className="m-0 border-b border-rule">
            {rows.map(([k, v]) => (
                <div key={k} className="grid grid-cols-[90px_minmax(0,1fr)] gap-4 py-2.5 border-t border-rule items-baseline">
                    <dt><Label>{k}</Label></dt>
                    <dd className="m-0 text-[14.5px] leading-normal text-fg">{v}</dd>
                </div>
            ))}
        </dl>
    );
}

function Label({ children }: { children: ReactNode }) {
    return <span className="font-mono text-[10px] tracking-kicker uppercase text-fg-soft">{children}</span>;
}

function Button({ href, primary, children }: { href: string; primary?: boolean; children: ReactNode }) {
    return (
        <a
            href={href}
            {...newTab(href)}
            className={`
                inline-flex items-center py-2.5 px-4 rounded border
                text-[13.5px] font-medium tracking-tight-1 no-underline
                transition-[background-color,opacity] duration-150
                ${primary ? 'bg-fg text-bg border-fg hover:opacity-90' : 'bg-transparent text-fg border-rule-strong hover:bg-bg-elev'}
            `}
        >
            {children}
        </a>
    );
}
