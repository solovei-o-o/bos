export const aioTrackerRoute = '/buyer/tracker';
export const aioTrackerApi = '/api/leadgen/buying/tracker';

export const aioSections = {
  dashboard: 'https://app.aio.tech/app/dashboard',
  campaigns: 'https://app.aio.tech/app/mtk/tracker/campaigns',
  sources: 'https://app.aio.tech/app/mtk/tracker/sources',
  destinations: 'https://app.aio.tech/app/mtk/tracker/destinations',
} as const;
export const aioHome='https://app.aio.tech/app/';
export type AioTrackerSections = Record<'dashboard' | 'campaigns' | 'sources' | 'destinations', string>;
