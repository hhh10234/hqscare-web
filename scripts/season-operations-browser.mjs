// Invoked by the explicit SQL integration fixture. All requests travel on inherited pipes.
// Chrome receives no credentials. No network listener or compiled output on disk is needed.
import { createInterface } from 'node:readline';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { build } from 'esbuild';
import { chromium } from 'playwright';
import { createCompilerHost, createProgram, readConfiguration } from '@angular/compiler-cli';
import assert from 'node:assert/strict';

const [season, day, reviewer, orchard, lot, harvest, scenario] = process.argv.slice(2);
assert.match(season, /^[a-f0-9-]{36}$/);
assert.match(day, /^\d{4}-\d{2}-\d{2}$/);
const root = 'src/app/core/crop-seasons/operations/season-operations';
const { options } = readConfiguration('tsconfig.app.json');
const host = createCompilerHost({ options });
const files = new Map();
host.writeFile = (path, data, _bom, _error, sources) => {
  if (path.endsWith('.js') && sources?.length === 1)
    files.set(resolve(sources[0].fileName).toLowerCase(), data);
};
const angular = createProgram({ rootNames: [resolve(root + '.ts')], options, host });
angular.emit();
assert.ok(files.has(resolve(root + '.ts').toLowerCase()));
const bundle = await build({
  bundle: true,
  write: false,
  platform: 'browser',
  tsconfig: 'tsconfig.json',
  plugins: [
    {
      name: 'angular-compiled',
      setup(builder) {
        builder.onLoad({ filter: /\.ts$/ }, ({ path }) => {
          const contents = files.get(path.toLowerCase());
          if (contents) return { contents, loader: 'js' };
        });
      },
    },
  ],
  stdin: {
    resolveDir: process.cwd(),
    contents: `
      import '@angular/compiler';
      import { createApplication } from '@angular/platform-browser';
      import { provideHttpClient } from '@angular/common/http';
      import { signal, createComponent } from '@angular/core';
      import { provideTranslateService, TranslateService } from '@ngx-translate/core';
      import { AuthService } from '@core/auth/auth.service';
      import { Api } from '@api/api';
      import { cropSeasonsClose } from '@api/fn/crop-seasons/crop-seasons-close';
      import { cropSeasonsGetById } from '@api/fn/crop-seasons/crop-seasons-get-by-id';
      import { SeasonOperations } from './${root}';
      (async () => {
        const app = await createApplication({providers: [
          provideHttpClient(), provideTranslateService(),
          {provide: AuthService, useValue: {sessionEpoch: signal(1)}}
        ]});
        const i18n = app.injector.get(TranslateService);
        window.translateFixture = dict => {
          i18n.setTranslation('vi', dict);
          i18n.use('vi');
        };
        const ref = createComponent(SeasonOperations, {
          environmentInjector: app.injector, hostElement: document.querySelector('main')
        });
        ref.setInput('seasonId', '${season}');
        window.closeFixtureSeason = async () => {
          const api = app.injector.get(Api);
          const id = '${season}';
          const {rowVersion} = await api.invoke(cropSeasonsGetById, {id});
          await api.invoke(cropSeasonsClose, {id, body: {rowVersion, endDate: '${day}'}});
          return (await api.invoke(cropSeasonsGetById, {id})).status;
        };
        app.attachView(ref.hostView);
        ref.changeDetectorRef.detectChanges();
      })();
    `,
  },
});
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const lines = createInterface({ input: process.stdin });
const replies = lines[Symbol.asyncIterator]();
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(12000);
  page.on('pageerror', (error) => console.error(error.message.slice(0, 160)));
  let fixture = scenario === 'mixed' ? 'staff' : 'owner';
  const receipts = new Map();
  const url = 'https://fixture.invalid/';
  await page.route('**/*', async (route) => {
    const request = route.request();
    if (request.url() === url)
      return route.fulfill({
        contentType: 'text/html',
        body: '<!doctype html><html lang="en"><meta charset="utf-8"><main></main></html>',
      });
    const base = url + 'api/crop-seasons/' + season;
    const endpoint = new Map([
      [base, 'detail'],
      [base + '/operations', 'operations'],
      [base + '/close', 'close'],
    ]).get(request.url());
    if (!endpoint) return route.abort();
    console.log(
      JSON.stringify({ fixture, endpoint, method: request.method(), body: request.postData() }),
    );
    const reply = JSON.parse((await replies.next()).value);
    if (endpoint === 'operations' && request.method() === 'POST' && reply.status === 200) {
      const receipt = JSON.parse(reply.body);
      receipts.set(receipt.kind, receipt);
    }
    await route.fulfill({
      status: reply.status,
      contentType: 'application/json',
      body: reply.body,
    });
  });
  await page.goto(url);
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  await page.getByRole('button', { name: 'Load latest records' }).click();
  const switchTo = async (role) => {
    fixture = role;
    await page.goto(url);
    await page.addScriptTag({ content: bundle.outputFiles[0].text });
    await page.getByRole('button', { name: 'Load latest records' }).click();
    await page.locator('select').first().waitFor();
    if (role !== 'owner')
      assert.doesNotMatch(await page.locator('main').innerText(), /Browser sale fixture/);
  };
  const capture = async (name, key) => {
    if (!process.env.HQSCARE_TEST_CAPTURE) return;
    if (process.env.HQSCARE_TEST_STYLES) {
      await page.addStyleTag({ path: resolve(process.env.HQSCARE_TEST_STYLES) });
      const dictionary = JSON.parse(readFileSync('public/i18n/vi.json', 'utf8'));
      await page.evaluate((dict) => {
        globalThis.document.documentElement.lang = 'vi';
        globalThis.translateFixture(dict);
      }, dictionary);
      await page.getByText(dictionary[key], { exact: true }).first().waitFor();
      await page.getByRole('button', { name: dictionary['Load latest records'] }).waitFor();
      assert.equal(
        await page.evaluate(
          () => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth,
        ),
        true,
      );
      assert.ok(
        await page
          .getByRole('combobox')
          .first()
          .evaluate((el) => el.labels.length > 0),
      );
    }
    await page.screenshot({
      path: resolve(process.env.HQSCARE_TEST_CAPTURE, name + '.png'),
      fullPage: true,
    });
    if (process.env.HQSCARE_TEST_STYLES) await switchTo('staff');
  };
  const submit = async (action, fields = {}) => {
    await page.locator('select').first().selectOption(action);
    for (const [key, value] of Object.entries(fields)) {
      const control = page.locator('form [name=' + key + ']');
      if (value === true) await control.check();
      else if ((await control.evaluate((el) => el.tagName)) === 'SELECT')
        await control.selectOption(value ?? { index: 1 });
      else await control.fill(value);
    }
    if (action === 'propose') await page.locator('input[name^="due-"]').fill(day);
    const reference = 'Browser fixture ' + action;
    await page.locator('[name=reference]').fill(reference);
    await page.locator('button[type=submit]').click();
    await page.getByText('Record saved', { exact: true }).waitFor();
    await page.locator('article').filter({ hasText: reference }).first().waitFor();
  };
  if (scenario === 'mixed') {
    await page.locator('select').first().selectOption('move');
    await page.locator('[name=origin]').selectOption(lot);
    await page.locator('[name=weight]').fill('7');
    await page.locator('[name=reference]').fill('Stale movement');
    await page.locator('button[type=submit]').click();
    await page.getByText(/Movement refused/).waitFor();
    await page.getByText('PHI violation — movement blocked', { exact: true }).first().waitFor();
    await page.locator('select').first().selectOption('move');
    assert.equal(await page.locator('[name=origin] option[value="' + lot + '"]').count(), 0);
    assert.equal(await page.locator('[name=destination] option[value="' + lot + '"]').count(), 0);
    assert.equal(await page.locator('button[type=submit]').isDisabled(), true);
    assert.equal(await page.getByText('Record saved', { exact: true }).count(), 0);
    await page.setViewportSize({ width: 390, height: 844 });
    await switchTo('staff');
    await page.getByText('PHI violation — movement blocked', { exact: true }).first().waitFor();
    await page.getByRole('button', { name: 'Load latest records' }).waitFor();
    const levels = await page
      .getByText('PHI violation — movement blocked', { exact: true })
      .count();
    if (levels > 2) assert.ok(levels >= 5);
    await capture(levels > 2 ? 'multilevel' : 'mixed', 'PHI violation — movement blocked');
  } else if (scenario === 'transfer') {
    await submit('propose', { protocol: null });
    await switchTo('staff');
    await submit('approve', { parent: null });
    await switchTo('owner');
    await submit('execute', { parent: null });
    await page
      .locator('article')
      .filter({ hasText: 'Browser fixture execute' })
      .filter({ hasText: 'Garden protocol revision' })
      .waitFor();
  } else {
    await page.locator('select').first().selectOption('sale');
    await page.locator('[name=source]').selectOption('Retail');
    await page.locator('[name=date]').fill(day);
    await page.locator('[name=amount]').fill('72000');
    await page.locator('[name=reference]').fill('Browser sale fixture');
    await page.locator('button[type=submit]').click();
    await page.getByText('Record saved', { exact: true }).waitFor();
    await page.locator('article').filter({ hasText: 'Browser sale fixture' }).waitFor();
    assert.match(await page.locator('main').innerText(), /72000/);

    await switchTo('staff');
    await submit('audit');
    await submit('inspect', { parent: null, site: orchard });
    await submit('finding', {
      parent: null,
      site: orchard,
      code: 'F',
      severity: 'critical',
      detail: 'Fixture',
      blocking: true,
      reviewer,
    });
    await submit('correct', { parent: null, detail: 'Corrected' });
    const hold = page.getByText('Delivery blocked', { exact: true }).first();
    await hold.waitFor();
    await switchTo('reviewer');
    await submit('verify', { parent: null });
    await hold.waitFor({ state: 'hidden' });
    await switchTo('staff');
    await submit('alert', { scope: 'season', reviewer });
    await hold.waitFor();
    await submit('investigate', { parent: null, lot, detail: 'Checked delivery' });
    await switchTo('reviewer');
    await submit('release', { parent: null });
    await hold.waitFor({ state: 'hidden' });
    await switchTo('staff');
    const version = 'Browser-fixture';
    await submit('register', {
      version,
      applicability: 'variety',
      date: day,
      reviewer,
      clauses: 'C1 | 1 | Fixture text',
    });
    await switchTo('reviewer');
    await submit('authorize', { parent: null, version });
    await switchTo('staff');
    await submit('criterion', {
      version,
      code: 'C1',
      detail: 'Fixture text',
      date: day,
      mandatory: true,
    });
    await submit('evidence', { parent: null, version, method: 'internal', detail: 'Checked' });
    await submit('publish', { version });
    await submit('certificate', {
      code: 'Fixture',
      detail: 'Test issuer',
      date: harvest,
      end: day,
    });
    await submit('assess', { parent: null, lot });
    await page.locator('article').filter({ hasText: 'Claim permitted · Yes' }).waitFor();
    await submit('suspend', { parent: null, date: harvest, end: day });
    await page.getByText('Claim permitted · No', { exact: true }).waitFor();
    assert.equal(await page.getByText('Claim permitted · Yes', { exact: true }).count(), 0);
    await switchTo('staff');
    await page.getByText('Claim permitted · No', { exact: true }).waitFor();
    await page.locator('select').first().selectOption('certificate');
    for (const [field, value] of Object.entries({
      code: 'Fixture',
      detail: 'Test issuer',
      date: harvest,
      end: day,
      reference: 'Duplicate attempt',
    }))
      await page.locator('[name=' + field + ']').fill(value);
    await page.locator('button[type=submit]').click();
    await page.getByText(/Check for duplicate/).waitFor();
    assert.equal(await page.getByText('Claim permitted · Yes', { exact: true }).count(), 0);
    await page.getByText('Claim permitted · No', { exact: true }).waitFor();
    await capture('certificate', 'Suspended or restricted');
    const size = scenario === 'equal' ? 5 : 4;
    const other = 10 - size;
    await submit('move', { origin: lot, weight: String(size) });
    const node = receipts.get('move').requestId;
    assert.notEqual(node, lot);
    await submit('recall', { origin: lot, reviewer });
    const { requestId: parent, outcome } = receipts.get('recall');
    const { Parts } = JSON.parse(outcome);
    assert.equal(Parts.length, 2);
    const key = (id, expected) => {
      const part = Parts.find((p) => p.DeliveryId === lot && p.NodeId === id);
      assert.equal(part.Kilograms, expected);
      return part.DeliveryId + '/' + part.NodeId;
    };
    const first = key(node, size);
    const second = key(lot, other);
    await submit('contact', { parent, lot });
    await submit('receive', { parent, lot: first, weight: '1' });
    await switchTo('staff');
    const selectFirst = async () => {
      await page.locator('select').first().selectOption('receive');
      await page.locator('form [name=parent]').selectOption(parent);
      const choices = page.locator('form [name=lot]');
      assert.equal(await choices.locator('option[value="' + lot + '"]').count(), 0);
      await choices.selectOption(first);
      for (const [value, remaining] of [
        [first, size - 1],
        [second, other],
      ]) {
        const label = await choices.locator('option[value="' + value + '"]').textContent();
        assert.ok(label.endsWith(' · ' + remaining + ' kg'));
      }
    };
    await selectFirst();
    await page.locator('form [name=weight]').fill(String(size));
    await page.locator('[name=reference]').fill('Excess receipt');
    await page.locator('button[type=submit]').click();
    await page.getByText(/Check the selected record/).waitFor();
    await capture('conflict-' + size, 'Cannot close until all portions are returned');
    await switchTo('staff');
    await selectFirst();
    await submit('receive', { parent, lot: first, weight: String(size - 1) });
    await switchTo('reviewer');
    await page
      .getByText('Outstanding ' + other + ' kg', { exact: false })
      .first()
      .waitFor();
    await capture('pending-' + size, 'Cannot close until all portions are returned');
    await switchTo('staff');
    await submit('receive', { parent, lot: second, weight: String(other) });
    await switchTo('reviewer');
    await submit('close', { parent });
    await page
      .locator('article')
      .filter({ hasText: 'Browser fixture recall' })
      .getByText('Resolved')
      .waitFor();
    await switchTo('staff');
    assert.equal(await page.evaluate(() => globalThis.closeFixtureSeason()), 'Closed');
  }
} finally {
  lines.close();
  await browser.close();
}
