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

  const sansFont = `"Segoe UI", Arial, Helvetica, sans-serif`;
  const monoFont = `Consolas, "Liberation Mono", Menlo, Courier, monospace`;

  const barSegments = langs
    .map((l, i) => {
      const w = Math.max(6, Math.round(l.ratio * barWidth) - (i < langs.length - 1 ? gap : 0));
      const rect = `<rect x="${currentX}" y="140" width="${w}" height="6" fill="${l.color}" />`;
      currentX += w + gap;
      return rect;
    })
    .join('\n    ');

  const legendItems = langs
    .map((l, i) => {
      const x = padX + i * 148;
      return `
    <g transform="translate(${x}, 168)">
      <rect x="0" y="-9" width="8" height="8" fill="${l.color}" />
      <text x="14" y="0" font-family='${sansFont}' fill="#F5F5F5" font-size="12" font-weight="700" letter-spacing="0.03em">${l.name.toUpperCase()}</text>
      <text x="14" y="16" font-family='${monoFont}' fill="#999999" font-size="11.5" font-weight="600">${l.pct}%</text>
    </g>`;
    })
    .join('');

  return `<svg width="800" height="202" viewBox="0 0 800 202" fill="none" text-rendering="geometricPrecision" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <!-- Dải sáng quét ngang kiểu Telemetry -->
    <linearGradient id="scanGrad" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0" />
      <stop offset="50%" stop-color="#FFFFFF" stop-opacity="0.07" />
      <stop offset="100%" stop-color="#FFFFFF" stop-opacity="0" />
    </linearGradient>
    <clipPath id="cardClip">
      <rect x="1" y="1" width="798" height="200" />
    </clipPath>
  </defs>

  <!-- Pure Black Aerospace Surface -->
  <rect x="0.5" y="0.5" width="799" height="201" fill="#000000" stroke="#2E2E2E" />

  <!-- Tia quét Telemetry chạy ngang liên tục -->
  <g clip-path="url(#cardClip)">
    <rect x="-220" y="1" width="220" height="200" fill="url(#scanGrad)">
      <animate attributeName="x" from="-220" to="800" dur="4.5s" repeatCount="indefinite" />
    </rect>
  </g>

  <!-- Corner Precision Brackets -->
  <path d="M 1 14 V 1 H 14" stroke="#FFFFFF" stroke-width="2" />
  <path d="M 786 1 H 799 V 14" stroke="#FFFFFF" stroke-width="2" />
  <path d="M 1 188 V 201 H 14" stroke="#FFFFFF" stroke-width="2" />
  <path d="M 786 201 H 799 V 188" stroke="#FFFFFF" stroke-width="2" />

  <!-- Telemetry Header + Live Pulse Beacon -->
  <g>
    <!-- Vòng sóng tỏa ra liên tục -->
    <circle cx="${padX + 4}" cy="28" r="4" stroke="#FFFFFF" stroke-width="1.5" fill="none">
      <animate attributeName="r" values="4;11;11" dur="2.2s" repeatCount="indefinite" />
      <animate attributeName="opacity" values="0.9;0;0" dur="2.2s" repeatCount="indefinite" />
    </circle>
    <!-- Tâm đèn tín hiệu -->
    <circle cx="${padX + 4}" cy="28" r="3.5" fill="#FFFFFF">
      <animate attributeName="opacity" values="1;0.4;1" dur="2.2s" repeatCount="indefinite" />
    </circle>

    <text x="${padX + 18}" y="32" font-family='${monoFont}' fill="#FFFFFF" font-size="12.5" font-weight="700" letter-spacing="0.1em">SYS // ${USERNAME.toUpperCase()}</text>
    <text x="${800 - padX}" y="32" text-anchor="end" font-family='${monoFont}' fill="#8C8C8C" font-size="11.5" font-weight="600" letter-spacing="0.06em">NOMINAL · ${updatedAt}</text>
  </g>

  <line x1="${padX}" y1="46" x2="${800 - padX}" y2="46" stroke="#222222" stroke-width="1" />

  <!-- 4 Bold KPI Blocks -->
  <g>
    <!-- Contributions -->
    <text x="${padX}" y="70" font-family='${monoFont}' fill="#999999" font-size="11" font-weight="700" letter-spacing="0.1em">CONTRIBUTIONS</text>
    <text x="${padX}" y="106" font-family='${sansFont}' fill="#FFFFFF" font-size="32" font-weight="700">${totalContribs.toLocaleString('en-US')}</text>

    <!-- Streak -->
    <text x="228" y="70" font-family='${monoFont}' fill="#999999" font-size="11" font-weight="700" letter-spacing="0.1em">ACTIVE STREAK</text>
    <text x="228" y="106" font-family='${sansFont}' fill="#FFFFFF" font-size="32" font-weight="700">${currentStreak}D<tspan font-family='${monoFont}' font-size="12.5" font-weight="600" fill="#737373"> / MAX ${longestStreak}D</tspan></text>

    <!-- Pull Requests -->
    <text x="456" y="70" font-family='${monoFont}' fill="#999999" font-size="11" font-weight="700" letter-spacing="0.1em">PULL REQUESTS</text>
    <text x="456" y="106" font-family='${sansFont}' fill="#FFFFFF" font-size="32" font-weight="700">${totalPRs}</text>

    <!-- Repositories -->
    <text x="636" y="70" font-family='${monoFont}' fill="#999999" font-size="11" font-weight="700" letter-spacing="0.1em">REPOSITORIES</text>
    <text x="636" y="106" font-family='${sansFont}' fill="#FFFFFF" font-size="32" font-weight="700">${repoCount}</text>
  </g>

  <!-- Đường kẻ ngang có điểm sáng chạy qua định kỳ -->
  <line x1="${padX}" y1="124" x2="${800 - padX}" y2="124" stroke="#222222" stroke-width="1" />
  <rect x="${padX}" y="123.5" width="60" height="1.5" fill="#FFFFFF" opacity="0.7">
    <animate attributeName="x" from="${padX}" to="${800 - padX - 60}" dur="4.5s" repeatCount="indefinite" />
    <animate attributeName="opacity" values="0;0.8;0.8;0" dur="4.5s" repeatCount="indefinite" />
  </rect>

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
