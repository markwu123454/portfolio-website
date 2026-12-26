/**
 * Privacy — /privacy
 *
 * Server component. Has to match what src/lib/visitors.ts records, so
 * update both together. Linked from the footer and the digital
 * footprint experiment.
 */

import type { Metadata } from 'next';
import { Page, PageHeader } from '@/app/components/site/primitives';

export const metadata: Metadata = {
    title: 'Privacy',
    description: 'What this site logs about visits, and why.',
};

export default function PrivacyPage() {
    return (
        <Page>
            <PageHeader tag={['PRIVACY', '2026']} title="Privacy" />
            <p className="m-0 mb-16 text-[15.5px] leading-[1.65] text-fg-muted max-w-[620px]">
                This site logs visits so I can tell real people from bots: your IP address, country,
                browser details, the pages you view, where you came from, how long you stay and
                whether you interact. I don’t sell it or use it for ads.{' '}
                <a href="mailto:me@markwu.org?subject=Privacy" className="text-accent hover:underline underline-offset-4">
                    Contact me
                </a>{' '}
                to have yours deleted.
            </p>
        </Page>
    );
}
