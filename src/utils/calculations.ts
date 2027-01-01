interface ContributionDay {
  contributionCount: number;
  date: string;
}

function getDateKeyInTimezone(date: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const part = (type: string) => parts.find(item => item.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

function shiftDateKey(dateKey: string, days: number): string {
  const date = new Date(`${dateKey}T12:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function calculateStats(
  weeks: { contributionDays: ContributionDay[] }[],
  options: { carryForwardDays?: number; carryForwardEndDate?: string } = {}
) {
  const allDays = weeks.flatMap(week => week.contributionDays)
    .filter(day => /^\d{4}-\d{2}-\d{2}$/.test(day.date))
    .sort((a, b) => a.date.localeCompare(b.date));

  let longestStreak = 0;
  let totalContributions = 0;
  let tempStreak = 0;
  let tempStreakStart = '';
  let longestStreakStart = '';
  let longestStreakEnd = '';

  for (let i = 0; i < allDays.length; i++) {
    const day = allDays[i];
    totalContributions += day.contributionCount;
    const previousDate = i > 0 ? allDays[i - 1].date : '';

    if (day.contributionCount > 0) {
      if (tempStreak === 0 || previousDate !== shiftDateKey(day.date, -1)) {
        if (tempStreak > longestStreak) {
          longestStreak = tempStreak;
          longestStreakStart = tempStreakStart;
          longestStreakEnd = previousDate;
        }
        tempStreak = 0;
        tempStreakStart = day.date;
      }
      tempStreak++;
    } else {
      if (tempStreak > longestStreak) {
        longestStreak = tempStreak;
        longestStreakStart = tempStreakStart;
        longestStreakEnd = previousDate;
      }
      tempStreak = 0;
      tempStreakStart = '';
    }
  }

  if (tempStreak > longestStreak) {
    longestStreak = tempStreak;
    longestStreakStart = tempStreakStart;
    longestStreakEnd = allDays[allDays.length - 1]?.date ?? '';
  }

  const timeZone = process.env.STREAK_TIMEZONE || 'UTC';
  const today = getDateKeyInTimezone(new Date(), timeZone);
  const yesterday = shiftDateKey(today, -1);
  const todayHasContribution = allDays.some(day => day.date === today && day.contributionCount > 0);
  const eligibleEndDate = todayHasContribution ? today : yesterday;
  const endIndex = allDays.findIndex(day => day.date === eligibleEndDate);

  let currentStreak = 0;
  let currentStreakStart = '';
  let currentStreakEnd = '';

  if (endIndex >= 0 && allDays[endIndex].contributionCount > 0) {
    currentStreakEnd = allDays[endIndex].date;
    currentStreakStart = currentStreakEnd;
    currentStreak = 1;

    for (let i = endIndex - 1; i >= 0; i--) {
      if (allDays[i].date !== shiftDateKey(allDays[i + 1].date, -1) ||
          allDays[i].contributionCount === 0) break;
      currentStreak++;
      currentStreakStart = allDays[i].date;
    }
  }

  const format = (dateStr: string) => {
    if (!dateStr) return '';
    const [year, month, day] = dateStr.split('-').map(Number);
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return `${months[month - 1]} ${day}, ${year}`;
  };

  // A custom historical carry-forward is display-only. It is added only while a
  // real current streak is active; it never fabricates contribution days.
  const carryForwardDays = Math.max(0, options.carryForwardDays ?? 0);
  const displayedCurrentStreak = currentStreak > 0
    ? currentStreak + carryForwardDays
    : 0;
  const customLongestStreak = Math.max(longestStreak, displayedCurrentStreak);
  const customLongestStreakRange = displayedCurrentStreak > longestStreak && currentStreak > 0
    ? `${format('2026-08-17')} - ${format(currentStreakEnd)}`
    : longestStreak > 0
      ? `${format(longestStreakStart)} - ${format(longestStreakEnd)}`
      : 'No streaks found';

  return {
    totalContributions,
    totalDateRange: `${format(allDays[0]?.date ?? '')} - ${format(eligibleEndDate && endIndex >= 0 ? eligibleEndDate : allDays[allDays.length - 1]?.date ?? '')}`,
    currentStreak: displayedCurrentStreak,
    currentStreakRange: currentStreak > 0
      ? `${format(carryForwardDays > 0 ? '2026-08-17' : currentStreakStart)} - ${format(currentStreakEnd)}`
      : 'No current streak',
    longestStreak: customLongestStreak,
    longestStreakRange: customLongestStreakRange,
  };
}

interface LanguageUserData {
  repositories: {
    nodes: {
      languages: { edges: { size: number; node: { name: string; color: string | null } }[] };
    }[];
  };
}

export function processLanguageStats(userData: LanguageUserData, excludeLangs: string[] = []) {
  const languageMap = new Map<string, { size: number; color: string }>();
  let totalSize = 0;
  
  const excludes = excludeLangs.map(l => l.toLowerCase().trim());

  const repos = userData.repositories.nodes;
  for (const repo of repos) {
    for (const edge of repo.languages.edges) {
      const name = edge.node.name;
      if (excludes.includes(name.toLowerCase())) continue;
      
      const color = edge.node.color || '#cccccc';
      const size = edge.size;
      
      if (!languageMap.has(name)) {
        languageMap.set(name, { size: 0, color });
      }
      languageMap.get(name)!.size += size;
      totalSize += size;
    }
  }

  const topLanguages = Array.from(languageMap.entries())
    .map(([name, data]) => ({
      name,
      color: data.color,
      size: data.size,
      percent: (data.size / totalSize) * 100,
    }))
    .sort((a, b) => b.size - a.size)
    .slice(0, 5);

  return topLanguages;
}

interface RankUserData {
  followers: { totalCount: number };
  issues: { totalCount: number };
  pullRequests: { totalCount: number };
  contributionsCollection: { totalCommitContributions: number; restrictedContributionsCount: number };
  repositories: { nodes: { stargazerCount: number }[] };
}

export function calculateRank(userData: RankUserData) {
  const followers = userData.followers.totalCount;
  const issues = userData.issues.totalCount;
  const pullRequests = userData.pullRequests.totalCount;
  const commits = userData.contributionsCollection.totalCommitContributions + userData.contributionsCollection.restrictedContributionsCount;
  
  const stars = userData.repositories.nodes.reduce((acc, repo) => acc + repo.stargazerCount, 0);

  const score = (stars * 100) + (commits * 1) + (pullRequests * 50) + (issues * 50) + (followers * 20);

  let rank = 'C';
  let percentile = 0;

  if (score >= 20000) { rank = 'S+'; percentile = 1; }
  else if (score >= 5000) { rank = 'S'; percentile = 5; }
  else if (score >= 2000) { rank = 'A'; percentile = 15; }
  else if (score >= 500) { rank = 'B'; percentile = 35; }
  else { rank = 'C'; percentile = 60; }

  return {
    rank,
    percentile,
    stars,
    commits,
    pullRequests,
    issues,
    followers,
    score
  };
}
