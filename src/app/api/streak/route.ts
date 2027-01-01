import { fetchContributions } from '@/lib/github';
import { cachedFetch } from '@/lib/redis';
import { calculateStats } from '@/utils/calculations';
import { generateSVG } from '@/svg/streakSvg';
import { getLocale } from '@/config/locales';
import { handleSvgRequest, UserNotFoundError } from '@/lib/api';

export const runtime = 'edge';

const FRESH_SECONDS = 300;
const STALE_SECONDS = 900;

export function GET(request: import('next/server').NextRequest) {
  return handleSvgRequest(request, {
    defaultHideTitle: true,
    customKeys: ['bg_color', 'border_color', 'title_color', 'text_color', 'ring_color', 'fire_color', 'currStreakNum_color', 'sideNums_color', 'currStreakLabel_color', 'sideLabels_color', 'dates_color'],
    errorSize: { width: 495, height: hideTitle => hideTitle ? 150 : 195 },
    cacheControl: 'public, max-age=300, s-maxage=300, stale-while-revalidate=600',
    render: async ({ searchParams, username, theme, hideTitle }) => {
      const localeStrings = getLocale(searchParams.get('locale') || 'en');
      const contributions = await cachedFetch(`contrib:v2:${username}`, () => fetchContributions(username), {
        freshSeconds: FRESH_SECONDS,
        staleSeconds: STALE_SECONDS,
      });
      if (!contributions) throw new UserNotFoundError();
      const isOwner = username.toLowerCase() === 'asadullah-shz';
      const stats = calculateStats(
        contributions.contributionsCollection.contributionCalendar.weeks,
        isOwner ? { carryForwardDays: 133, carryForwardEndDate: '2026-12-27' } : {}
      );
      return generateSVG(username, stats, theme, localeStrings, { hideTitle });
    },
  });
}
