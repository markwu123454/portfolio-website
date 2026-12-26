/**
 * Photo tiles on the home page, one per project in content/work. A tile is
 * a plain link to #slug, and WorkPanel opens the project over the page.
 */

import Image from 'next/image';
import { WORK } from '@/content/work';

const SIZE = {
    big: 'col-span-2 aspect-[4/3] sm:aspect-[2/1] lg:aspect-auto lg:row-span-2',
    wide: 'col-span-2 aspect-[2/1] lg:aspect-auto',
    normal: 'aspect-square sm:aspect-[3/2] lg:aspect-auto',
};

export function WorkGallery() {
    return (
        <ul className="list-none m-0 mt-5 sm:mt-6 p-0 grid grid-cols-2 lg:grid-cols-4 lg:auto-rows-[200px] grid-flow-dense gap-2 sm:gap-3">
            {WORK.map((w) => (
                <li key={w.slug} className={SIZE[w.size ?? 'normal']}>
                    <a
                        href={`#${w.slug}`}
                        aria-haspopup="dialog"
                        className="group relative block w-full h-full overflow-hidden rounded-md border border-rule bg-bg-elev no-underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                    >
                        <Image
                            src={w.tile.src}
                            alt=""
                            fill
                            placeholder="blur"
                            sizes={w.size ? '(max-width: 1023px) 100vw, 520px' : '(max-width: 1023px) 50vw, 260px'}
                            className="object-cover transition-transform duration-300 group-hover:scale-[1.03] motion-reduce:transition-none"
                            style={w.tile.position ? { objectPosition: w.tile.position } : undefined}
                        />
                        <span className={`absolute inset-x-0 bottom-0 px-3 sm:px-4 pb-2.5 sm:pb-3.5 bg-linear-to-t from-black/85 via-black/60 to-transparent ${w.size === 'big' ? 'pt-14' : 'pt-7 sm:pt-10'}`}>
                            <span className={`block font-semibold tracking-[-0.01em] leading-tight text-white ${w.size === 'big' ? 'text-[20px] sm:text-[24px]' : 'text-[15px] sm:text-[17px]'}`}>
                                {w.title}
                            </span>
                            <span className={`block mt-0.5 leading-snug text-white/80 ${w.size === 'big' ? 'text-[14px] sm:text-[15px]' : 'text-[12px] sm:text-[13px]'}`}>
                                {w.line}
                            </span>
                        </span>
                    </a>
                </li>
            ))}
        </ul>
    );
}
