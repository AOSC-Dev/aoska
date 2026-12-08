const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { createHash } = require('node:crypto');
const demo = require('../src/fixtures/demo.json');

const mediaRoot = path.resolve(__dirname, '../src-tauri/mock_data');
const sha256 = data => createHash('sha256').update(data).digest('hex');
const localized = value => ({ 'zh-CN': value });

function buildDemo(output = path.join(os.tmpdir(), 'aoska-demo', 'v1')) {
  const files = new Map();
  function write(name, data) {
    fs.mkdirSync(path.dirname(path.join(output, name)), { recursive: true });
    fs.writeFileSync(path.join(output, name), data);
    files.set(name, { path: name, sha256: sha256(data), bytes: Buffer.byteLength(data) });
  }
  function json(name, value) {
    write(name, JSON.stringify({ schema_version: 1, ...value }, null, 2) + '\n');
  }
  function asset(app, source) {
    const destination = `apps/${app.id}/assets/${path.basename(source)}`;
    write(destination, fs.readFileSync(path.join(mediaRoot, source)));
    return destination;
  }

  const apps = demo.applications.map(app => {
    const icon = asset(app, app.icon);
    const hero = `apps/${app.id}/assets/hero.svg`;
    const iconData = fs.readFileSync(path.join(mediaRoot, app.icon)).toString('base64');
    write(hero, `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="440" viewBox="0 0 1200 440"><rect width="1200" height="440" fill="#232927"/><image href="data:image/png;base64,${iconData}" x="820" y="40" width="360" height="360" preserveAspectRatio="xMidYMid meet"/></svg>\n`);
    const common = {
      id: app.id, entry_type: 'application', default_locale: 'zh-CN',
      external: false, visibility: 'listed', lifecycle: 'active', categories: app.categories,
    };
    const card = {
      ...common, icon, hero, package_refs: app.package_names, installer_kinds: ['aosc-repository'],
      locales: localized({ name: app.name, summary: app.summary }),
    };
    json(`apps/${app.id}.json`, {
      ...common,
      locales: localized({ name: app.name, summary: app.summary, description_markdown: app.description }),
      publisher: { name: app.publisher }, links: { homepage: app.homepage },
      disclosures: { runtime: 'native', availability: 'unverified' },
      media: { icon, hero, screenshots: app.screenshots.map(source => ({ path: asset(app, source), alt: localized(app.name) })) },
      installers: [{ id: 'aosc-repository', kind: 'aosc-repository', update_policy: 'managed', package: { backend: 'amo', names: app.package_names } }],
    });
    return card;
  });
  const system = demo.packages.filter(pkg => !demo.applications.some(app => app.package_names.includes(pkg.name)))
    .map(pkg => ({ id: pkg.name, entry_type: 'system-package', external: false, visibility: 'listed', installer_kinds: ['aosc-repository'], default_locale: 'zh-CN', categories: [], package_refs: [pkg.name], locales: localized({ name: pkg.name }) }));
  json('index.json', { default_locale: 'zh-CN', homepage: 'homepage.json', apps: [...apps, ...system] });
  json('collections.json', { collections: [{ id: 'essentials', locales: localized({ title: '装机必备' }), apps: demo.homepage.essentials }] });
  json('homepage.json', {
    banners: demo.homepage.banners.map(id => {
      const app = demo.applications.find(app => app.id === id);
      if (!app) throw new Error(`Unknown homepage application: ${id}`);
      return { target: { app: id }, image: `apps/${id}/assets/hero.svg`, locales: localized({ title: app.name, subtitle: app.summary }) };
    }),
    essentials: 'essentials',
    guides: demo.homepage.guides,
  });
  const entries = [...files.values()].sort((a, b) => a.path.localeCompare(b.path));
  json('manifest.json', {
    catalog_id: 'aoska-demo', catalog_revision: 'sha256:' + sha256(JSON.stringify(entries)),
    minimum_client_version: '0.1.0', generated_at: '2026-12-08T00:00:00Z', source_commit: null, files: entries,
  });
  return output;
}

module.exports = { buildDemo };
if (require.main === module) console.log(buildDemo(process.argv[2]));
