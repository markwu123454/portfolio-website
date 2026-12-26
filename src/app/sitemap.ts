/**
 * /sitemap.xml. Add new pages to STATIC_PATHS. Projects are panels on the
 * home page, so they have no entries of their own.
 */

import type { MetadataRoute } from 'next';

const SITE = 'https://markwu.org';

const STATIC_PATHS = [
    '',
    '/privacy',
    '/experiments/digital-footprint',
    '/experiments/pull-planner',
    '/experiments/snake',
    '/experiments/snake-versus',
    '/experiments/state-space',
];

export default function sitemap(): MetadataRoute.Sitemap {
    return STATIC_PATHS.map((path) => ({ url: `${SITE}${path}` }));
}
