// Revisión de seguridad que .husky/pre-push corre antes de cada `git push`.
// (Generado por la skill deploy-parity-hooks; es el mismo archivo en todos los repos.)
//
// Solo lee el repo y avisa: no edita código ni envía tu código a ningún lado.
// Si encuentra un problema, lo explica y detiene el push.
//
//   1. Siempre: el repo usa solo pnpm y tiene activas sus protecciones.
//   2. Si cambian dependencias: pnpm install --frozen-lockfile + pnpm audit.
//   3. Si cambia un composer.lock: composer audit (solo high/critical).
//   4. Siempre: lo que vas a subir no trae contraseñas, llaves ni .env privados.
//
// Uso: node security-check.mjs --dirs=frontend,landing <rango de commits>...
//   --dirs  carpetas con su propio proyecto pnpm ("." = la raíz del repo)
//
// Excepciones:
//   pnpm      pnpm-workspace.yaml: audit.ignore / trustPolicyExclude
//   composer  composer.json: config.audit.ignore
//   secretos  escribe parity-allow-secret en un comentario de esa línea

import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

const ALLOW_MARK = 'parity-allow-secret'

// Formatos de credenciales reales. Son patrones para reconocerlas, no llaves.
const SECRET_PATTERNS = [
  ['Llave privada', /-----BEGIN ([A-Z]+ )?PRIVATE KEY-----/],
  ['Llave de AWS', /AKIA[0-9A-Z]{16}/],
  ['Llave de producción de Stripe', /[sr]k_live_[0-9A-Za-z]{10,}/],
  ['Token de GitHub', /gh[pousr]_[0-9A-Za-z]{30,}|github_pat_[0-9A-Za-z_]{30,}/],
  ['Token de Slack', /xox[abprs]-[0-9A-Za-z-]{10,}/],
  [
    'Llave de servidor con su valor',
    /(LOVABLE_API_KEY|SERVICE_ROLE_KEY|STRIPE_SECRET_KEY|OPENAI_API_KEY|ANTHROPIC_API_KEY)\s*[:=]\s*["']?[A-Za-z0-9_-]{12,}/,
  ],
]

// Llaves que el navegador nunca debe usar, ni siquiera por nombre.
const SERVER_ONLY_KEYS = /LOVABLE_API_KEY|SERVICE_ROLE|STRIPE_SECRET|OPENAI_API_KEY|ANTHROPIC_API_KEY/

// Código que llega al navegador: frontend/src en un monorepo, src en un repo de frontend.
const BROWSER_CODE = /^(frontend\/)?src\//

// Variables que terminan en el bundle público: no son secretas.
const PUBLIC_ENV = /^(VITE_|NEXT_PUBLIC_|PUBLIC_|EXPO_PUBLIC_|NUXT_PUBLIC_)/

const OTHER_LOCKFILES = /(^|\/)(package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|bun\.lockb?)$/

// ---- Utilidades -----------------------------------------------------------

function fail(title, ...details) {
  console.error(`\n✖ Seguridad: ${title}`)
  for (const detail of details) console.error(`  ${detail}`)
  console.error('  (Emergencia: git push --no-verify, que se salta esta revisión)')
  process.exit(1)
}

function git(...args) {
  const result = spawnSync('git', args, { encoding: 'utf8', maxBuffer: 1024 ** 3 })
  if (result.status !== 0) {
    fail(`no se pudo correr git ${args[0]}.`, (result.stderr || result.error?.message || '').trim())
  }
  return result.stdout
}

const lines = (text) => text.split(/\r?\n/).filter(Boolean)

// Con shell porque en Windows pnpm y composer son archivos .cmd/.bat.
// Los comandos son siempre textos fijos de este archivo.
function run(command, cwd) {
  console.log(`▶ ${command}${cwd === '.' ? '' : `  (${cwd})`}`)
  const { status } = spawnSync(command, { cwd, shell: true, stdio: 'inherit' })
  if (status !== 0) fail(`falló: ${command}`, `Carpeta: ${cwd}`, 'Corrígelo antes de hacer push.')
}

function isInstalled(command) {
  return spawnSync(`${command} --version`, { shell: true, stdio: 'ignore' }).status === 0
}

// ---- Qué se va a subir ----------------------------------------------------

const args = process.argv.slice(2)
const dirs = (args.find((arg) => arg.startsWith('--dirs=')) ?? '--dirs=.').slice('--dirs='.length).split(',')
const ranges = args.filter((arg) => !arg.startsWith('--'))

process.chdir(git('rev-parse', '--show-toplevel').trim())

// `<commit>^!` = pre-push no encontró con qué comparar: se revisa todo.
const checkAll = ranges.some((range) => range.endsWith('^!'))
const tracked = lines(git('-c', 'core.quotePath=false', 'ls-files'))
const changed = checkAll
  ? tracked
  : [...new Set(ranges.flatMap((range) => lines(git('-c', 'core.quotePath=false', 'diff', '--name-only', range))))]

// ---- 1. pnpm y sus protecciones -------------------------------------------

const otherLockfiles = tracked.filter((file) => OTHER_LOCKFILES.test(file))
if (otherLockfiles.length > 0) {
  fail(
    'hay lockfiles de otro gestor en el repo; el proyecto usa pnpm.',
    otherLockfiles.join(' '),
    'Bórralos (git rm <archivo>) e instala con: pnpm install',
  )
}

for (const dir of dirs) {
  const packageFile = join(dir, 'package.json')
  const { packageManager = '' } = JSON.parse(readFileSync(packageFile, 'utf8'))
  if (!packageManager.startsWith('pnpm@')) {
    fail(
      `${packageFile} no fija pnpm en "packageManager" (encontrado: '${packageManager || 'nada'}').`,
      'Agrega por ejemplo: "packageManager": "pnpm@12.2.1"',
    )
  }

  const workspaceFile = join(dir, 'pnpm-workspace.yaml')
  const workspace = existsSync(workspaceFile) ? readFileSync(workspaceFile, 'utf8') : ''
  const missing = []
  if (!/^trustPolicy:\s*no-downgrade/m.test(workspace)) missing.push('trustPolicy: no-downgrade')
  if (!/^minimumReleaseAge:/m.test(workspace)) missing.push('minimumReleaseAge: 1440')
  // Desde pnpm 11 ya viene activado.
  const pnpmMajor = Number.parseInt(packageManager.slice('pnpm@'.length), 10)
  if (pnpmMajor < 11 && !/^blockExoticSubdeps:\s*true/m.test(workspace)) missing.push('blockExoticSubdeps: true')
  if (missing.length > 0) fail(`faltan protecciones de dependencias en ${workspaceFile}:`, ...missing)
}

// ---- 2. Dependencias de JavaScript ----------------------------------------

for (const dir of dirs) {
  const prefix = dir === '.' ? '' : `${dir}/`
  const dependenciesChanged = changed.some(
    (file) =>
      ['package.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml'].some((name) => file === prefix + name) ||
      (dir === '.' && file.endsWith('/package.json')),
  )
  if (!dependenciesChanged) continue

  run('pnpm install --frozen-lockfile --prefer-offline', dir) // el mismo install del deploy
  const hasAuditConfig = /^audit:/m.test(readFileSync(join(dir, 'pnpm-workspace.yaml'), 'utf8'))
  run(hasAuditConfig ? 'pnpm audit' : 'pnpm audit --audit-level=high', dir)
}

// ---- 3. Dependencias de PHP -----------------------------------------------

for (const lockfile of changed.filter((file) => /(^|\/)composer\.lock$/.test(file) && existsSync(file))) {
  if (!isInstalled('composer')) {
    fail(`cambiaste ${lockfile} pero no tienes composer para auditarlo.`, 'Instálalo y vuelve a hacer push.')
  }
  run(
    'composer audit --locked --no-interaction --ignore-severity=low --ignore-severity=medium --abandoned=report',
    dirname(lockfile),
  )
}

// ---- 4. Secretos ----------------------------------------------------------

for (const file of changed) {
  const isEnv = /(^|\/)\.env($|\.)/.test(file) && !/\.(example|sample|template|dist)$/.test(file)
  if (!isEnv || !existsSync(file)) continue
  const privateNames = [...readFileSync(file, 'utf8').matchAll(/^[ \t]*([A-Za-z_]\w*)[ \t]*=/gm)]
    .map((match) => match[1])
    .filter((name) => !PUBLIC_ENV.test(name))
  if (privateNames.length > 0) {
    fail(
      `${file} tiene variables privadas y no debe subirse:`,
      privateNames.join(' '),
      `Sácalo de git (git rm --cached ${file}), agrégalo a .gitignore y deja un ${file}.example sin valores.`,
    )
  }
}

// Líneas que agrega el push. Solo se muestran el archivo y el tipo de secreto,
// nunca su valor, para no dejarlo en la terminal.
const leaked = new Set()
const serverKeysInBrowser = new Set()
for (const range of ranges) {
  const diff = git(
    '-c', 'core.quotePath=false',
    'diff', range, '--unified=0', '--no-color', '--no-ext-diff', '--src-prefix=a/', '--dst-prefix=b/',
    '--', '.', ':(exclude)*lock.yaml', ':(exclude)*.lock',
  )
  let file = ''
  for (const line of diff.split('\n')) {
    if (line.startsWith('+++ ')) {
      file = line.slice('+++ b/'.length).trim()
      continue
    }
    if (!line.startsWith('+') || line.includes(ALLOW_MARK)) continue
    for (const [name, pattern] of SECRET_PATTERNS) {
      if (pattern.test(line)) leaked.add(`${file}: ${name}`)
    }
    if (BROWSER_CODE.test(file) && SERVER_ONLY_KEYS.test(line)) serverKeysInBrowser.add(file)
  }
}

if (leaked.size > 0) {
  fail(
    'el push incluye algo que parece un secreto:',
    ...leaked,
    'Quítalo, y cambia esa credencial si ya salió de tu máquina.',
    `Si es un falso positivo, escribe ${ALLOW_MARK} en un comentario de esa línea.`,
  )
}
if (serverKeysInBrowser.size > 0) {
  fail(
    'código del navegador usa una llave que solo debe vivir en el servidor:',
    ...serverKeysInBrowser,
    'Todo lo que está en src es público. Mueve esa llamada al backend.',
  )
}

// Opcional: solo si ya tienes gitleaks instalado.
if (ranges.length > 0 && isInstalled('gitleaks')) {
  for (const range of ranges) {
    console.log('▶ gitleaks')
    const { status } = spawnSync('gitleaks', ['git', '--no-banner', '--redact', `--log-opts=${range}`], { stdio: 'inherit' })
    if (status !== 0) fail('gitleaks encontró un posible secreto (ver arriba).')
  }
}
