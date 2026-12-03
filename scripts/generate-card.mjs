import fs from 'node:fs';
import path from 'node:path';

const USERNAME = process.env.GITHUB_ACTOR || 'ayana0409';
const TOKEN = process.env.PROFILE_STATS_TOKEN;
const EXCLUDED_LANGS = new Set(['go', 'python', 'html', 'css', 'shell', 'dockerfile']);

if (!TOKEN) {
  throw new Error('Missing PROFILE_STATS_TOKEN environment variable');
}

const query = `
  query($login: String!) {
    user(login: $login) {
      contributionsCollection {
        totalPullRequestContributions
        contributionCalendar {
          totalContributions
          weeks {
            contributionDays {
              date
              contributionCount
            }
          }
        }
      }
      repositories(first: 100, ownerAffiliations: OWNER, isFork: false) {
        totalCount
        nodes {
          languages(first: 10, orderBy: { field: SIZE, direction: DESC }) {
            edges {
              size
              node {
                name
              }
            }
          }
        }
      }
    }
  }
`;

async function fetchGitHubStats() {
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: {
      Authorization: `bearer ${TOKEN}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ query, variables: { login: USERNAME } }),
  });

  const json = await res.json();
  if (json.errors) {
    throw new Error(JSON.stringify(json.errors));
  }
  return json.data.user;
}

function calculateStreak(weeks) {
  const days = weeks.flatMap((w) => w.contributionDays);
  let currentStreak = 0;
  let longestStreak = 0;
  let tempStreak = 0;

  for (const day of days) {
    if (day.contributionCount > 0) {
      tempStreak++;
      if (tempStreak > longestStreak) longestStreak = tempStreak;
    } else {
      tempStreak = 0;
    }
  }

  for (let i = days.length - 1; i >= 0; i--) {
    if (days[i].contributionCount > 0) {
      currentStreak++;
    } else if (i === days.length - 1) {
      continue;
    } else {
      break;
    }
  }

  return { currentStreak, longestStreak };
}

function aggregateLanguages(repos) {
  const sizes = new Map();
  for (const repo of repos) {
    for (const edge of repo.languages.edges) {
      const name = edge.node.name;
      if (EXCLUDED_LANGS.has(name.toLowerCase())) continue;
      sizes.set(name, (sizes.get(name) || 0) + edge.size);
    }
  }

  const sorted = [...sizes.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);

  const total = sorted.reduce((acc, [, s]) => acc + s, 0) || 1;
  // Thang sắc độ monochrome tinh tế từ trắng sáng đến xám than
  const palette = ['#FAFAFA', '#A1A1AA', '#71717A', '#52525B', '#3F3F46'];

  return sorted.map(([name, size], idx) => ({
    name,
    pct: ((size / total) * 100).toFixed(1),
    ratio: size / total,
    color: palette[idx % palette.length],
  }));
}

function renderSVG({ totalContribs, totalPRs, repoCount, currentStreak, longestStreak, langs }) {
  const updatedAt = new Date().toISOString().slice(0, 10);
  const padX = 36;
  const barWidth = 840 - padX * 2;
  const gap = 4;
  let currentX = padX;

  const barSegments = langs
    .map((l, i) => {
      const w = Math.max(6, Math.round(l.ratio * barWidth) - (i < langs.length - 1 ? gap : 0));
      const rect = `<rect x="${currentX}" y="142" width="${w}" height="6" rx="3" fill="${l.color}" />`;
      currentX += w + gap;
      return rect;
    })
    .join('\n    ');

  const legendItems = langs
    .map((l, i) => {
      const x = padX + i * 155;
      return `
      <g transform="translate(${x}, 170)">
        <circle cx="4" cy="-4" r="3.5" fill="${l.color}" />
        <text x="14" y="0" fill="#D4D4D8" font-size="12" font-weight="500">${l.name}</text>
        <text x="92" y="0" fill="#71717A" font-size="12">${l.pct}%</text>
      </g>`;
    })
    .join('');

  return `<svg width="840" height="196" viewBox="0 0 840 196" fill="none" xmlns="http://www.w3.org/2000/svg">
  <style>
    .sans { font-family: -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", Roboto, sans-serif; }
    .num { font-variant-numeric: tabular-nums; }
  </style>

  <!-- Clean Matte Surface -->
  <rect x="0.5" y="0.5" width="839" height="195" rx="14" fill="#09090B" stroke="#27272A" />

  <!-- Minimal Header -->
  <g class="sans">
    <text x="${padX}" y="34" fill="#FAFAFA" font-size="13" font-weight="600" letter-spacing="-0.01em">@${USERNAME}</text>
    <text x="${840 - padX}" y="34" text-anchor="end" fill="#52525B" font-size="11.5">Updated ${updatedAt}</text>
  </g>

  <!-- 4 Clean KPI Columns (No vertical dividers) -->
  <g class="sans">
    <!-- Contributions -->
    <text x="${padX}" y="68" fill="#71717A" font-size="12" font-weight="500">Contributions</text>
    <text x="${padX}" y="102" class="num" fill="#FAFAFA" font-size="28" font-weight="600" letter-spacing="-0.03em">${totalContribs.toLocaleString('en-US')}</text>

    <!-- Streak -->
    <text x="242" y="68" fill="#71717A" font-size="12" font-weight="500">Current streak</text>
    <text x="242" y="102" class="num" fill="#FAFAFA" font-size="28" font-weight="600" letter-spacing="-0.03em">${currentStreak}d<tspan font-size="13" font-weight="400" fill="#52525B">  / ${longestStreak}d best</tspan></text>

    <!-- Pull Requests -->
    <text x="480" y="68" fill="#71717A" font-size="12" font-weight="500">Pull requests</text>
    <text x="480" y="102" class="num" fill="#FAFAFA" font-size="28" font-weight="600" letter-spacing="-0.03em">${totalPRs}</text>

    <!-- Repositories -->
    <text x="668" y="68" fill="#71717A" font-size="12" font-weight="500">Repositories</text>
    <text x="668" y="102" class="num" fill="#FAFAFA" font-size="28" font-weight="600" letter-spacing="-0.03em">${repoCount}</text>
  </g>

  <!-- Subtle Hairline -->
  <line x1="${padX}" y1="124" x2="${840 - padX}" y2="124" stroke="#18181B" stroke-width="1" />

  <!-- Language Pill Bar & Inline Legend -->
  <g class="sans">
    ${barSegments}
    ${legendItems}
  </g>
</svg>`;
}

async function main() {
  const user = await fetchGitHubStats();
  const cal = user.contributionsCollection.contributionCalendar;
  const { currentStreak, longestStreak } = calculateStreak(cal.weeks);
  const langs = aggregateLanguages(user.repositories.nodes);

  const svg = renderSVG({
    totalContribs: cal.totalContributions,
    totalPRs: user.contributionsCollection.totalPullRequestContributions,
    repoCount: user.repositories.totalCount,
    currentStreak,
    longestStreak,
    langs,
  });

  fs.mkdirSync('profile', { recursive: true });
  fs.writeFileSync(path.join('profile', 'dashboard.svg'), svg, 'utf8');
  console.log('Generated profile/dashboard.svg successfully.');
}

main();
