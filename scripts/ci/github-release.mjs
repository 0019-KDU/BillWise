// Prepares the GitHub release for a version tag before electron-builder uploads to it.
//
//   node scripts/ci/github-release.mjs check    tag matches package.json, tag is on main
//   node scripts/ci/github-release.mjs draft    create the draft release with release notes
//                                              (or reuse an existing one for this tag)
//
// Creating the release first matters: electron-builder uploads the installer, blockmap
// and latest.yml in parallel, and with no release yet each upload can create its own draft.
// Needs: CIRCLE_TAG (or TAG), GH_TOKEN for "draft". Node 22 (global fetch).
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const OWNER = '0019-KDU'
const REPO = 'BillWise'
const API = `https://api.github.com/repos/${OWNER}/${REPO}`

const tag = process.env.CIRCLE_TAG || process.env.TAG || ''
const version = JSON.parse(readFileSync('package.json', 'utf8')).version
const git = (...args) =>
  execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()

function fail(message) {
  console.error(`ERROR: ${message}`)
  process.exit(1)
}

function check() {
  if (!tag) fail('No tag. Releases are only built from a version tag such as v1.0.1.')
  if (tag !== `v${version}`) fail(`Tag ${tag} does not match package.json version ${version}.`)
  git('fetch', '--quiet', 'origin', 'main')
  try {
    execFileSync('git', ['merge-base', '--is-ancestor', 'HEAD', 'FETCH_HEAD'], { stdio: 'ignore' })
  } catch {
    fail(`Tag ${tag} is not on main. Merge into main first, then tag main.`)
  }
  console.log(`OK: ${tag} matches package.json and is on main.`)
}

// Release notes from commit subjects since the previous tag, grouped by type.
// ci/chore/docs/test/style/build commits are left out: they do not change the app.
function releaseNotes() {
  let previous = ''
  try {
    previous = git('describe', '--tags', '--abbrev=0', '--match', 'v*', 'HEAD^')
  } catch {
    // first release
  }
  const range = previous ? `${previous}..HEAD` : 'HEAD'
  const subjects = git('log', range, '--no-merges', '--format=%s').split('\n').filter(Boolean)
  const groups = { feat: [], fix: [], perf: [], other: [] }
  const hidden = /^(ci|chore|docs|test|style|build|refactor)(\(.+\))?!?:/
  for (const s of subjects) {
    if (hidden.test(s)) continue
    const m = s.match(/^(feat|fix|perf)(\(.+\))?!?:\s*(.+)$/)
    const text = (m ? m[3] : s).replace(/^./, (c) => c.toUpperCase())
    groups[m ? m[1] : 'other'].push(`- ${text}`)
  }
  const section = (title, items) => (items.length ? `### ${title}\n${items.join('\n')}\n\n` : '')
  let notes =
    section('New', groups.feat) +
    section('Fixes', groups.fix) +
    section('Faster', groups.perf) +
    section('Other changes', groups.other)
  if (!notes) notes = 'Maintenance release.\n\n'
  return (
    `## BillWise ${version}\n\n${notes}` +
    `### Install\n` +
    `- **New computer:** download \`BillWise-Setup-${version}.exe\` below and run it.\n` +
    `- **Already installed:** BillWise updates itself. When it says *Update ready*, click **Restart now**, or it installs when BillWise is closed.\n\n` +
    `Your data is kept when installing or updating. Windows 10 or 11 (64-bit).\n\n` +
    (previous
      ? `**Changes since ${previous}:** https://github.com/${OWNER}/${REPO}/compare/${previous}...${tag}\n`
      : '')
  )
}

async function github(path, init = {}) {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${process.env.GH_TOKEN}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(init.body ? { 'Content-Type': 'application/json' } : {})
    }
  })
  if (!res.ok) fail(`GitHub ${init.method ?? 'GET'} ${path}: ${res.status} ${await res.text()}`)
  return res.json()
}

async function draft() {
  if (!process.env.GH_TOKEN)
    fail('GH_TOKEN is not set (CircleCI > Project Settings > Environment Variables).')
  const releases = await github('/releases?per_page=100')
  const existing = releases.filter((r) => r.tag_name === tag)
  if (existing.length > 1)
    fail(
      `${existing.length} releases already use ${tag}. Delete the extra drafts on GitHub, then rerun.`
    )
  if (existing.length === 1) {
    const r = existing[0]
    if (!r.draft) fail(`Release ${tag} is already published. Release a higher version instead.`)
    console.log(`Draft for ${tag} already exists (id ${r.id}); files will be uploaded into it.`)
    return
  }
  const body = releaseNotes()
  const r = await github('/releases', {
    method: 'POST',
    body: JSON.stringify({ tag_name: tag, name: `BillWise ${version}`, body, draft: true })
  })
  console.log(`Created draft release "${r.name}" (id ${r.id}).\n\n${body}`)
}

const command = process.argv[2]
if (command === 'check') check()
else if (command === 'draft') await draft()
else if (command === 'notes') console.log(releaseNotes())
else fail('Usage: node scripts/ci/github-release.mjs check|draft|notes')
