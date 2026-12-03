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
  const palette = ['#FFFFFF', '#B5B5B5', '#828282', '#525252', '#333333'];

  return sorted.map(([name, size], idx) => ({
    name,
    pct: ((size / total) * 100).toFixed(1),
    ratio: size / total,
    color: palette[idx % palette.length],
  }));
}

function renderSVG({ totalContribs, totalPRs, repoCount, currentStreak, longestStreak, langs }) {
  const updatedAt = new Date().toISOString().slice(0, 10);
  const padX = 32;
  const barWidth = 800 - padX * 2;
  const gap = 3;
  let currentX = padX;

  const barSegments = langs
    .map((l, i) => {
      const w = Math.max(6, Math.round(l.ratio * barWidth) - (i < langs.length - 1 ? gap : 0));
      const rect = `<rect x="${currentX}" y="140" width="${w}" height="6" fill="${l.color}" />`;
      currentX += w + gap;
      return rect;
    })
    .join('\n      ');

  const legendItems = langs
    .map((l, i) => {
      const x = padX + i * 148;
      const delay = (0.45 + i * 0.06).toFixed(2);
      return `
      <g class="fade-in" style="animation-delay: ${delay}s" transform="translate(${x}, 168)">
        <rect x="0" y="-9" width="8" height="8" fill="${l.color}" />
        <text x="14" y="0" class="sans" fill="#F5F5F5" font-size="12" font-weight="700" letter-spacing="0.03em">${l.name.toUpperCase()}</text>
        <text x="14" y="16" class="mono" fill="#999999" font-size="11.5" font-weight="600">${l.pct}%</text>
      </g>`;
    })
    .join('');

  return `<svg width="800" height="202" viewBox="0 0 800 202" fill="none" text-rendering="geometricPrecision" xmlns="http://www.w3.org/2000/svg">
  <style>
    .sans { font-family: "Segoe UI", Arial, Helvetica, sans-serif; }
    .mono { font-family: Consolas, "Liberation Mono", Menlo, Courier, monospace; font-variant-numeric: tabular-nums; }

    @keyframes pulse {
      0%, 100% { opacity: 1; }
      50% { opacity: 0.2; }
    }

    @keyframes slideUp {
      from { opacity: 0; transform: translateY(6px); }
      to { opacity: 1; transform: translateY(0); }
    }

    @keyframes fadeIn {
      from { opacity: 0; }
      to { opacity: 1; }
    }

    @keyframes expandBar {
      from { transform: scaleX(0); }
      to { transform: scaleX(1); }
    }

    .beacon {
      animation: pulse 2.4s ease-in-out infinite;
    }

    .kpi {
      opacity: 0;
      animation: slideUp 0.5s cubic-bezier(0.16, 1, 0.3, 1) forwards;
    }

    .fade-in {
      opacity: 0;
      animation: fadeIn 0.5s ease-out forwards;
    }

    .bar-track {
      transform-box: fill-box;
      transform-origin: left center;
      animation: expandBar 0.85s cubic-bezier(0.16, 1, 0.3, 1) 0.35s both;
    }
  </style>

  <!-- Pure Black Aerospace Surface -->
  <rect x="0.5" y="0.5" width="799" height="201" fill="#000000" stroke="#2E2E2E" />

  <!-- Corner Precision Brackets -->
  <g class="fade-in" style="animation-delay: 0.05s">
    <path d="M 1 14 V 1 H 14" stroke="#FFFFFF" stroke-width="2" />
    <path d="M 786 1 H 799 V 14" stroke="#FFFFFF" stroke-width="2" />
    <path d="M 1 188 V 201 H 14" stroke="#FFFFFF" stroke-width="2" />
    <path d="M 786 201 H 799 V 188" stroke="#FFFFFF" stroke-width="2" />
  </g>

  <!-- Telemetry Header -->
  <g>
    <rect class="beacon" x="${padX}" y="24" width="7" height="7" fill="#FFFFFF" />
    <text x="${padX + 15}" y="32" class="mono" fill="#FFFFFF" font-size="12.5" font-weight="700" letter-spacing="0.1em">SYS // ${USERNAME.toUpperCase()}</text>
    <text x="${800 - padX}" y="32" text-anchor="end" class="mono" fill="#8C8C8C" font-size="11.5" font-weight="600" letter-spacing="0.06em">NOMINAL · ${updatedAt}</text>
  </g>

  <line x1="${padX}" y1="46" x2="${800 - padX}" y2="46" stroke="#222222" stroke-width="1" />

  <!-- 4 Bold KPI Blocks -->
  <g>
    <!-- Contributions -->
    <g class="kpi" style="animation-delay: 0.08s">
      <text x="${padX}" y="70" class="mono" fill="#999999" font-size="11" font-weight="700" letter-spacing="0.1em">CONTRIBUTIONS</text>
      <text x="${padX}" y="106" class="sans" fill="#FFFFFF" font-size="32" font-weight="700">${totalContribs.toLocaleString('en-US')}</text>
    </g>

    <!-- Streak -->
    <g class="kpi" style="animation-delay: 0.16s">
      <text x="228" y="70" class="mono" fill="#999999" font-size="11" font-weight="700" letter-spacing="0.1em">ACTIVE STREAK</text>
      <text x="228" y="106" class="sans" fill="#FFFFFF" font-size="32" font-weight="700">${currentStreak}D<tspan class="mono" font-size="12.5" font-weight="600" fill="#737373"> / MAX ${longestStreak}D</tspan></text>
    </g>

    <!-- Pull Requests -->
    <g class="kpi" style="animation-delay: 0.24s">
      <text x="456" y="70" class="mono" fill="#999999" font-size="11" font-weight="700" letter-spacing="0.1em">PULL REQUESTS</text>
      <text x="456" y="106" class="sans" fill="#FFFFFF" font-size="32" font-weight="700">${totalPRs}</text>
    </g>

    <!-- Repositories -->
    <g class="kpi" style="animation-delay: 0.32s">
      <text x="636" y="70" class="mono" fill="#999999" font-size="11" font-weight="700" letter-spacing="0.1em">REPOSITORIES</text>
      <text x="636" y="106" class="sans" fill="#FFFFFF" font-size="32" font-weight="700">${repoCount}</text>
    </g>
  </g>

  <line x1="${padX}" y1="124" x2="${800 - padX}" y2="124" stroke="#222222" stroke-width="1" />

  <!-- Linear Stack Bar & Legend -->
  <g>
    <g class="bar-track">
      ${barSegments}
    </g>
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
