import fs from 'node:fs';
import path from 'node:path';

const USERNAME = process.env.GITHUB_ACTOR || 'ayana0409';
const TOKEN = process.env.PROFILE_STATS_TOKEN;
const EXCLUDED_LANGS = new Set([
  'go',
  'python',
  'html',
  'css',
  'scss',
  'sass',
  'less',
  'shell',
  'dockerfile',
]);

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
  // Thang trắng tinh khiết -> xám thép đặc trưng của SpaceX UI
  const palette = ['#FFFFFF', '#A3A3A3', '#737373', '#404040', '#262626'];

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
  const gap = 3;
  let currentX = padX;

  // Thanh tỷ lệ góc vuông sắc cạnh (rx="0")
  const barSegments = langs
    .map((l, i) => {
      const w = Math.max(4, Math.round(l.ratio * barWidth) - (i < langs.length - 1 ? gap : 0));
      const rect = `<rect x="${currentX}" y="142" width="${w}" height="5" fill="${l.color}" />`;
      currentX += w + gap;
      return rect;
    })
    .join('\n    ');

  const legendItems = langs
    .map((l, i) => {
      const x = padX + i * 155;
      return `
      <g transform="translate(${x}, 168)">
        <rect x="0" y="-7" width="7" height="7" fill="${l.color}" />
        <text x="13" y="0" class="sans" fill="#E5E5E5" font-size="11.5" font-weight="500" letter-spacing="0.02em">${l.name.toUpperCase()}</text>
        <text x="13" y="14" class="mono" fill="#737373" font-size="10.5">${l.pct}%</text>
      </g>`;
    })
    .join('');

  return `<svg width="840" height="204" viewBox="0 0 840 204" fill="none" xmlns="http://www.w3.org/2000/svg">
  <style>
    .sans { font-family: -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", Roboto, sans-serif; }
    .mono { font-family: ui-monospace, SFMono-Regular, "JetBrains Mono", Menlo, monospace; font-variant-numeric: tabular-nums; }
  </style>

  <!-- Pure Black Aerospace Surface -->
  <rect x="0.5" y="0.5" width="839" height="203" fill="#000000" stroke="#262626" />

  <!-- Corner Precision Brackets -->
  <path d="M 1 13 V 1 H 13" stroke="#FFFFFF" stroke-width="1.5" />
  <path d="M 827 1 H 839 V 13" stroke="#FFFFFF" stroke-width="1.5" />
  <path d="M 1 191 V 203 H 13" stroke="#FFFFFF" stroke-width="1.5" />
  <path d="M 827 203 H 839 V 191" stroke="#FFFFFF" stroke-width="1.5" />

  <!-- Minimal Telemetry Header -->
  <g>
    <rect x="${padX}" y="26" width="6" height="6" fill="#FFFFFF" />
    <text x="${padX + 14}" y="33" class="mono" fill="#FFFFFF" font-size="11.5" font-weight="600" letter-spacing="0.14em">SYS // ${USERNAME.toUpperCase()}</text>
    <text x="${840 - padX}" y="33" text-anchor="end" class="mono" fill="#737373" font-size="10.5" letter-spacing="0.1em">TELEMETRY NOMINAL · ${updatedAt}</text>
  </g>

  <line x1="${padX}" y1="48" x2="${840 - padX}" y2="48" stroke="#1A1A1A" stroke-width="1" />

  <!-- 4 Clean KPI Blocks -->
  <g>
    <!-- Contributions -->
    <text x="${padX}" y="72" class="mono" fill="#737373" font-size="10" letter-spacing="0.14em">CONTRIBUTIONS</text>
    <text x="${padX}" y="106" class="sans" fill="#FFFFFF" font-size="30" font-weight="600" letter-spacing="-0.03em">${totalContribs.toLocaleString('en-US')}</text>

    <!-- Streak -->
    <text x="242" y="72" class="mono" fill="#737373" font-size="10" letter-spacing="0.14em">ACTIVE STREAK</text>
    <text x="242" y="106" class="sans" fill="#FFFFFF" font-size="30" font-weight="600" letter-spacing="-0.03em">${currentStreak}D<tspan class="mono" font-size="11.5" font-weight="400" fill="#525252" letter-spacing="0.06em"> / MAX ${longestStreak}D</tspan></text>

    <!-- Pull Requests -->
    <text x="480" y="72" class="mono" fill="#737373" font-size="10" letter-spacing="0.14em">PULL REQUESTS</text>
    <text x="480" y="106" class="sans" fill="#FFFFFF" font-size="30" font-weight="600" letter-spacing="-0.03em">${totalPRs}</text>

    <!-- Repositories -->
    <text x="668" y="72" class="mono" fill="#737373" font-size="10" letter-spacing="0.14em">REPOSITORIES</text>
    <text x="668" y="106" class="sans" fill="#FFFFFF" font-size="30" font-weight="600" letter-spacing="-0.03em">${repoCount}</text>
  </g>

  <line x1="${padX}" y1="126" x2="${840 - padX}" y2="126" stroke="#1A1A1A" stroke-width="1" />

  <!-- Linear Stack Bar & Legend -->
  <g>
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
