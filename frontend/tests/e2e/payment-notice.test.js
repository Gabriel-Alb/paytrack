import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { createServer } from 'vite'
import '../../../backend/tests/setup-env.js'
import { env } from '../../../backend/src/config/env.js'
import { sessionServiceState } from '../../../backend/src/modules/auth/service-lock.js'

const require = createRequire(import.meta.url)
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright')
const url = 'http://127.0.0.1:5188'
const dueTitle = 'Aviso de vencimento'
const pendingTitle = 'Pagamento pendente'
const generalTitle = 'Aviso importante'
const repeatMs = 60_000

const messages = {
  [dueTitle]: [
    'Informamos que o pagamento da terceira e última parcela (3/3), referente ao desenvolvimento do sistema PayTrack, deverá ser efetuado até o dia 13/12/2026.',
    'Agradecemos pela atenção e colaboração.',
  ],
  [pendingTitle]: [
    'Identificamos que o pagamento da terceira e última parcela (3/3), com vencimento em 13/12/2026, ainda não foi regularizado.',
    'Solicitamos que o pagamento seja efetuado até o dia 16/12/2026. Caso contrário, o sistema poderá ficar temporariamente indisponível até a regularização da pendência.',
  ],
  [generalTitle]: [
    'Solicitamos que o administrador responsável pelo sistema entre em contato com a equipe de TI para verificar questões relacionadas à continuidade dos serviços da plataforma.',
    'A ausência de regularização dessas questões poderá ocasionar uma indisponibilidade temporária do sistema.',
  ],
}

async function login(page) {
  await page.getByLabel('E-mail', { exact: true }).fill('qa@example.test')
  await page.locator('#password').fill('QaSenha123')
  await page.locator('#password').press('Enter')
}

async function closeNotice(page, dialog) {
  await dialog.getByRole('button', { name: 'Fechar', exact: true }).press('Enter')
  await page.clock.runFor(50)
  await dialog.waitFor({ state: 'hidden' })
}

async function navigateToClients(page) {
  const navigation = page.viewportSize().width < 1024
    ? page.getByRole('navigation', { name: 'Navegação principal', exact: true })
    : page.locator('aside')
  await navigation.locator('a[href="/clients"]').press('Enter')
  await page.getByRole('heading', { name: 'Gestão de clientes', exact: true }).waitFor()
}

test('aviso de cobrança após login e durante a sessão', { timeout: 180_000 }, async t => {
  const vite = await createServer({ mode: 'test', root: fileURLToPath(new URL('../..', import.meta.url)),
    server: { host: '127.0.0.1', port: 5188, strictPort: true },
  })
  let browser
  t.after(async () => {
    await browser?.close()
    await vite.close()
  })
  await vite.listen()
  browser = await chromium.launch({ headless: true, executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE })
  const errors = []

  async function open(t, {
    role = 'admin', managedCompanyIds = [], authenticated = true,
    date = '2026-12-13T12:00:00-03:00', width = 1440, mustChangePassword = false,
    dueRepeatFromApi = false,
  } = {}) {
    const context = await browser.newContext({ viewport: { width, height: 900 },
      timezoneId: 'Asia/Tokyo', reducedMotion: 'reduce',
    })
    t.after(() => context.close())
    const page = await context.newPage()
    page.setDefaultTimeout(10_000)
    page.on('pageerror', error => errors.push(error.message))
    await page.clock.install({ time: new Date(Date.parse(date) - 60_000) })
    await page.clock.pauseAt(new Date(date))
    const session = { authenticated, paid: false, suspensionAuthorized: true, statusChecks: 0 }
    const user = { id: 1, name: 'Pessoa QA', email: 'qa@example.test', role, managedCompanyIds, companyIds: [1], mustChangePassword }
    await page.route('**/api/**', async route => {
      const path = new URL(route.request().url()).pathname
      if (path === '/api/auth/csrf') return route.fulfill({ json: { csrfToken: 'qa-csrf' } })
      if (path === '/api/auth/login') session.authenticated = true
      if (path === '/api/auth/logout') {
        session.authenticated = false
        return route.fulfill({ json: { ok: true } })
      }
      if (['/api/auth/status', '/api/auth/me', '/api/auth/login'].includes(path)) {
        if (!session.authenticated) return route.fulfill({ status: 401, json: { error: { code: 'UNAUTHENTICATED' } } })
        const now = await page.evaluate(() => Date.now())
        env.PAYMENT_CONFIRMED = session.paid
        env.SERVICE_LOCK_ENABLED = session.suspensionAuthorized
        const { serviceLock, ...state } = sessionServiceState(user, now)
        if (dueRepeatFromApi && state.paymentNotice?.title === dueTitle) {
          state.paymentNotice = { ...state.paymentNotice, repeatMs }
        }
        if (path === '/api/auth/status') {
          session.statusChecks++
          return route.fulfill({ json: { ...state, serviceLock } })
        }
        const profile = mustChangePassword ? { id: user.id, mustChangePassword } : user
        return route.fulfill({ json: {
          user: serviceLock ? { id: user.id, serviceLock } : profile,
          serviceStatus: serviceLock ? undefined : state,
          csrfToken: 'qa-csrf',
        } })
      }
      if (path === '/api/clients') return route.fulfill({ json: { items: [], total: 0 } })
      if (path === '/api/dashboard/summary') return route.fulfill({ json: {} })
      return route.fulfill({ json: [] })
    })
    await page.goto(url + '/account')
    await page.getByRole('heading', { name: !authenticated ? 'Entrar' : mustChangePassword ? 'Crie uma nova senha' : 'Dados pessoais', exact: true }).waitFor()
    return { page, session, dialog: page.getByRole('dialog') }
  }

  await t.test('aviso de vencimento aparece após login e a cada rota, sem repetição por tempo', async t => {
    for (const [width, dueRepeatFromApi] of [[1440, true], [390, false]]) {
      const { page, dialog } = await open(t, { authenticated: false, width, dueRepeatFromApi })
      assert.equal(await dialog.count(), 0)
      await login(page)
      await page.waitForURL(url + '/')
      await dialog.waitFor()
      assert.equal(await dialog.getAttribute('aria-label'), dueTitle)
      assert.deepEqual(await dialog.locator('p').allInnerTexts(), [...messages[dueTitle], 'Mensagem automática do sistema'])
      assert.equal(await dialog.getByRole('button').count(), 1)
      assert.equal(await dialog.locator('.touch-none').count(), 0)
      const bounds = await dialog.boundingBox()
      assert.ok(Math.abs(bounds.x + bounds.width / 2 - width / 2) < 2)
      assert.ok(Math.abs(bounds.y + bounds.height / 2 - 450) < 2)
      assert.ok(bounds.width <= 440 && bounds.x >= 16)
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
      if (process.env.E2E_ARTIFACT_DIR)
        await page.screenshot({ path: join(process.env.E2E_ARTIFACT_DIR, 'notice-' + width + '.png') })
      await closeNotice(page, dialog)
      await navigateToClients(page)
      await dialog.waitFor()
      assert.equal(await dialog.getAttribute('aria-label'), dueTitle)
      await closeNotice(page, dialog)
      await page.goBack()
      await dialog.waitFor()
      assert.equal(await dialog.count(), 1)
      await closeNotice(page, dialog)
      await page.clock.fastForward(3 * repeatMs)
      assert.equal(await dialog.count(), 0)
    }
  })

  await t.test('pagamento pendente repete para administradores a cada 60 segundos, sem reiniciar em rotas', async t => {
    const { page, dialog } = await open(t, { date: '2026-12-16T12:00:00-03:00' })
    assert.equal(await dialog.getAttribute('aria-label'), pendingTitle)
    assert.deepEqual(await dialog.locator('p').allInnerTexts(), [...messages[pendingTitle], 'Mensagem automática do sistema'])
    await closeNotice(page, dialog)
    await page.clock.runFor(19_950)
    await navigateToClients(page)
    await page.clock.runFor(repeatMs - 20_001)
    assert.equal(await dialog.count(), 0)
    await page.clock.runFor(1)
    await dialog.waitFor()
    await page.clock.fastForward(3 * repeatMs)
    assert.equal(await dialog.count(), 1)
    await closeNotice(page, dialog)
    await page.clock.runFor(repeatMs - 50)
    await dialog.waitFor()
  })

  await t.test('demais perfis recebem texto neutro apenas de 14 a 16 e a cada rota', async t => {
    const before = await open(t, { role: 'user', date: '2026-12-13T23:59:59-03:00' })
    assert.equal(await before.dialog.count(), 0)
    await before.page.clock.runFor(999)
    assert.equal(await before.dialog.count(), 0)
    await before.page.clock.runFor(1)
    await before.dialog.waitFor()
    for (const options of [{ role: 'user' }, { role: 'user', managedCompanyIds: [1] }, { role: 'manager' }]) {
      const { page, dialog } = await open(t, { ...options, authenticated: false, date: '2026-12-14T12:00:00-03:00' })
      assert.equal(await dialog.count(), 0)
      await login(page)
      await page.waitForURL(url + '/')
      await dialog.waitFor()
      assert.equal(await dialog.getAttribute('aria-label'), generalTitle)
      assert.deepEqual(await dialog.locator('p').allInnerTexts(), [...messages[generalTitle], 'Mensagem automática do sistema'])
      assert.doesNotMatch(await dialog.innerText(), /pagamento|cobrança|financeir/i)
      await closeNotice(page, dialog)
      await page.clock.fastForward(3 * repeatMs)
      assert.equal(await dialog.count(), 0)
      await navigateToClients(page)
      await dialog.waitFor()
      assert.equal(await dialog.count(), 1)
      await closeNotice(page, dialog)
      await page.goBack()
      await dialog.waitFor()
      assert.equal(page.url(), url + '/')
    }
  })

  await t.test('viradas de fase e suspensão na mesma página, com retorno após a confirmação', async t => {
    const due = await open(t, { date: '2026-12-13T23:59:59-03:00' })
    assert.equal(await due.dialog.getAttribute('aria-label'), dueTitle)
    await due.page.clock.runFor(999)
    assert.equal(await due.dialog.getAttribute('aria-label'), dueTitle)
    await due.page.clock.runFor(1)
    await due.page.getByRole('dialog', { name: pendingTitle }).waitFor()

    const { page, dialog, session } = await open(t, { date: '2026-12-16T23:59:59-03:00' })
    assert.equal(await dialog.getAttribute('aria-label'), pendingTitle)
    await page.clock.runFor(999)
    assert.equal(page.url(), url + '/account')
    await page.clock.runFor(1)
    const lock = page.getByRole('heading', { name: 'Sistema temporariamente bloqueado', exact: true })
    await lock.waitFor()
    await page.waitForURL(url + '/bloqueio')
    assert.equal(await dialog.count(), 0)
    session.paid = true
    await page.clock.fastForward(31_000)
    await page.waitForURL(url + '/')
    assert.equal(await lock.count(), 0)
    assert.equal(await dialog.count(), 0)
  })

  await t.test('confirmação remove aviso aberto, cancela repetição e impede reapresentação em rotas', async t => {
    const { page, dialog, session } = await open(t, { date: '2026-12-15T12:00:00-03:00' })
    await dialog.waitFor()
    session.paid = true
    await page.clock.fastForward(31_000)
    await dialog.waitFor({ state: 'hidden' })
    await page.clock.fastForward(3 * repeatMs)
    await navigateToClients(page)
    assert.equal(await dialog.count(), 0)
  })

  await t.test('logout cancela temporizadores e nova sessão recebe o aviso', async t => {
    const { page, dialog, session } = await open(t, { date: '2026-12-15T12:00:00-03:00' })
    await closeNotice(page, dialog)
    await page.getByRole('button', { name: /Pessoa QA/ }).press('Enter')
    await page.getByRole('button', { name: 'Sair', exact: true }).press('Enter')
    await page.getByRole('heading', { name: 'Entrar', exact: true }).waitFor()
    const checks = session.statusChecks
    await page.clock.fastForward(3 * repeatMs)
    assert.equal(session.statusChecks, checks)
    assert.equal(await dialog.count(), 0)
    await login(page)
    await dialog.waitFor()
    assert.equal(await dialog.count(), 1)
  })

  await t.test('o aviso aparece inclusive quando o login exige troca de senha', async t => {
    const { page, dialog } = await open(t, { authenticated: false, mustChangePassword: true })
    await login(page)
    await page.waitForURL(url + '/change-required-password')
    await dialog.waitFor()
    assert.equal(await dialog.getAttribute('aria-label'), dueTitle)
    await closeNotice(page, dialog)
  })
  assert.deepEqual(errors, [])
})
