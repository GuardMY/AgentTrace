import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page, request }) => {
  const projects = await request.get('/api/projects')
  const projectId = (await projects.json()).items[0].id
  await page.goto(`/?project=${projectId}&view=workbench&session=agenttrace-demo-session&turn=all`)
  await expect(page.getByText('Expanded', { exact: true })).toBeVisible()
  await expect(page.locator('.tree-row')).not.toHaveCount(0)
})

test('renders nonblank stable workbench without panel overflow', async ({ page }, testInfo) => {
  await expect(page.locator('.graph-canvas canvas')).not.toHaveCount(0)
  const canvasPixels = await page.locator('.graph-canvas canvas').evaluateAll(canvases => canvases.map(canvas => {
    const element = canvas as HTMLCanvasElement
    const context = element.getContext('2d')
    if (!context || element.width === 0 || element.height === 0) return 0
    const data = context.getImageData(0, 0, element.width, element.height).data
    let colored = 0
    for (let index = 0; index < data.length; index += 64) {
      if (data[index + 3] > 0 && (data[index] < 245 || data[index + 1] < 245 || data[index + 2] < 245)) colored += 1
    }
    return colored
  }))
  expect(Math.max(...canvasPixels)).toBeGreaterThan(20)

  const bars = await page.locator('.waterfall .bar').evaluateAll(elements => elements.map(element => {
    const rect = element.getBoundingClientRect()
    const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)
    return { width: rect.width, height: rect.height, color: getComputedStyle(element).backgroundColor, visible: hit === element }
  }))
  expect(bars.length).toBeGreaterThan(5)
  expect(bars.every(bar => bar.width >= 2 && bar.height >= 10 && bar.color !== 'rgba(0, 0, 0, 0)' && bar.visible)).toBeTruthy()

  const overflow = await page.locator('.workbench').evaluate(root => {
    const selectors = ['.session-toolbar', '.turn-tabs', '.panels', '.node-navigator']
    return selectors.filter(selector => {
      const element = root.querySelector(selector) as HTMLElement | null
      return element ? element.scrollWidth > element.clientWidth + 2 : false
    })
  })
  expect(overflow).toEqual([])
  await page.screenshot({ path: `.tmp/${testInfo.project.name}-workbench.png`, fullPage: true })
})

test('keeps expanded details and instance navigator synchronized', async ({ page }) => {
  await page.locator('.tree-row').filter({ hasText: 'Planner' }).first().click()
  await expect(page.locator('.detail-title h2')).toHaveText('Planner')
  await expect(page.locator('.navigator-strip button')).toHaveCount(2)
  const firstId = new URL(page.url()).searchParams.get('selected_span')
  await page.locator('.navigator-strip button').nth(1).click()
  await expect(page.locator('.detail-title h2')).toHaveText('Planner')
  await expect.poll(() => new URL(page.url()).searchParams.get('selected_span')).not.toBe(firstId)
  await page.getByRole('button', { name: '输入', exact: true }).click()
  await expect(page.locator('.payload-view')).toBeVisible()
})
