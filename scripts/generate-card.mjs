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
      createdAt
      contributionsCollection {
        totalCommitContributions
        restrictedContributionsCount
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

  // Tính chuỗi liên tiếp tính từ hôm nay (hoặc hôm qua nếu hôm nay chưa commit)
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
  // Bảng màu monochrome tương phản cao từ trắng sáng xuống xám đậm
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
  const barWidth = 776;
  let currentX = 32;

  const barSegments = langs
    .map((l, i) => {
      const w = Math.max(4, Math.round(l.ratio * barWidth) - (i < langs.length - 1 ? 3 : 0));
      const rect = `<rect x="${currentX}" y="152" width="${w}" height="8" rx="2" fill="${l.color}" />`;
      currentX += w + 3;
      return rect;
    })
    .join('\n    ');

  const legendItems = langs
    .map((l, i) => {
      const x = 32 + i * 156;
      return `
      <g transform="translate(${x}, 182)">
        <rect x="0" y="-8" width="8" height="8" rx="1.5" fill="${l.color}" />
        <text x="14" y="0" fill="#E4E4E7" font-size="12" font-weight="600">${l.name}</text>
        <text x="14" y="15" fill="#71717A" font-size="11" font-family="ui-monospace, SFMono-Regular, Menlo, monospace">${l.pct}%</text>
      </g>`;
    })
    .join('');

  return `<svg width="840" height="220" viewBox="0 0 840 220" fill="none" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <pattern id="grid" width="24" height="24" patternUnits="userSpaceOnUse">
      <path d="M 24 0 L 0 0 0 24" fill="none" stroke="#18181B" stroke-width="1"/>
    </pattern>
  </defs>

  <!-- Base Card -->
  <rect x="0.5" y="0.5" width="839" height="219" rx="12" fill="#09090B" stroke="#27272A"/>
  <rect x="1" y="1" width="838" height="218" rx="11.5" fill="url(#grid)" opacity="0.65"/>

  <!-- Header Telemetry Bar -->
  <g font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif">
    <circle cx="36" cy="30" r="4" fill="#FAFAFA"/>
    <text x="48" y="34" fill="#FAFAFA" font-size="13" font-weight="700" letter-spacing="0.08em">GITHUB TELEMETRY // ${USERNAME.toUpperCase()}</text>
    <text x="808" y="34" text-anchor="end" fill="#71717A" font-size="11" font-family="ui-monospace, SFMono-Regular, Menlo, monospace">SYNCED ${updatedAt} UTC</text>
  </g>

  <line x1="32" y1="48" x2="808" y2="48" stroke="#27272A" stroke-width="1"/>

  <!-- 4 Metric Blocks -->
  <g font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif">
    <!-- Block 1 -->
    <text x="32" y="74" fill="#71717A" font-size="11" font-weight="600" letter-spacing="0.06em">CONTRIBUTIONS (1Y)</text>
    <text x="32" y="106" fill="#FAFAFA" font-size="28" font-weight="700" font-family="ui-monospace, SFMono-Regular, Menlo, monospace">${totalContribs.toLocaleString('en-US')}</text>

    <line x1="220" y1="62" x2="220" y2="112" stroke="#27272A" stroke-width="1"/>

    <!-- Block 2 -->
    <text x="240" y="74" fill="#71717A" font-size="11" font-weight="600" letter-spacing="0.06em">ACTIVE STREAK</text>
    <text x="240" y="106" fill="#FAFAFA" font-size="28" font-weight="700" font-family="ui-monospace, SFMono-Regular, Menlo, monospace">${currentStreak}<tspan font-size="14" fill="#A1A1AA"> days</tspan></text>
    <text x="355" y="104" fill="#52525B" font-size="11" font-family="ui-monospace, SFMono-Regular, Menlo, monospace">(MAX ${longestStreak}d)</text>

    <line x1="448" y1="62" x2="448" y2="112" stroke="#27272A" stroke-width="1"/>

    <!-- Block 3 -->
    <text x="468" y="74" fill="#71717A" font-size="11" font-weight="600" letter-spacing="0.06em">PULL REQUESTS</text>
    <text x="468" y="106" fill="#FAFAFA" font-size="28" font-weight="700" font-family="ui-monospace, SFMono-Regular, Menlo, monospace">${totalPRs}</text>

    <line x1="636" y1="62" x2="636" y2="112" stroke="#27272A" stroke-width="1"/>

    <!-- Block 4 -->
    <text x="656" y="74" fill="#71717A" font-size="11" font-weight="600" letter-spacing="0.06em">REPOSITORIES</text>
    <text x="656" y="106" fill="#FAFAFA" font-size="28" font-weight="700" font-family="ui-monospace, SFMono-Regular, Menlo, monospace">${repoCount}</text>
  </g>

  <line x1="32" y1="126" x2="808" y2="126" stroke="#27272A" stroke-width="1"/>

  <!-- Language Distribution -->
  <g font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif">
    <text x="32" y="143" fill="#71717A" font-size="10" font-weight="600" letter-spacing="0.08em">CORE CODEBASE DISTRIBUTION</text>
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
