type Locales<T> = Record<string, T>;
export class CatalogReadOnlyError extends Error {}
type Caption = { title: string; subtitle?: string };
type AppText = { name: string; summary?: string; description_markdown?: string };
type Target = { app?: string; collection?: string; url?: string };
type App = {
  id: string;
  entry_type?: string;
  visibility?: string;
  default_locale: string;
  locales: Locales<AppText>;
  icon?: string | null;
  categories: string[];
  aliases?: string[];
  keywords?: string[];
};
type Collection = { id: string; apps: string[]; locales: Locales<Caption> };
type Index = { default_locale: string; homepage: string; apps: App[] };
type Banner = { target: Target; locales: Locales<Caption>; image: string };
export type CatalogBanner = Caption & { target: Target; image: string };
type Homepage = {
  hero?: Banner | null;
  banners?: Banner[];
  essentials: string | null;
  guides: {
    more_url?: string;
    items: { id: string; date: string; url: string; locales: Locales<Caption> }[];
  };
};
type Installer = { kind: string; package?: { names: string[] }; acquisition?: { landing_url?: string } };
type Disclosures = {
  availability?: string;
  runtime?: string;
  service?: string;
  support?: string;
  telemetry?: string;
  notes?: string[];
  reviewed_at?: string;
};
type Detail = App & {
  external?: boolean;
  disclosures: Disclosures;
  installers: Installer[];
  publisher?: { name: string; relationship?: string };
  links?: { homepage?: string };
  media: { icon?: string; hero?: string; screenshots?: { path: string; alt: Locales<string> }[] };
};

function localized<T>(values: Locales<T>, locale: string, fallback: string): T {
  const language = locale.split('-')[0];
  const key = [
    locale,
    language,
    ...Object.keys(values).filter((k) => k.startsWith(language + '-')),
    fallback,
  ].find((k) => Object.prototype.hasOwnProperty.call(values, k));
  const value = key ? values[key] : Object.values(values)[0];
  if (value === undefined) throw new Error('ASMR record has no translations');
  return value;
}

function appPath(id: string): string {
  if (!/^[a-z0-9][a-z0-9+._-]*$/.test(id)) throw new Error('Invalid ASMR app ID');
  return 'apps/' + id + '.json';
}

export function catalogRoot(address: string): URL {
  const root = new URL(address);
  if (!['http:', 'https:'].includes(root.protocol) || root.username || root.password || /[?#]/.test(root.href)) {
    throw new Error('ASMR requires an HTTP(S) directory URL');
  }
  if (!root.pathname.endsWith('/')) root.pathname += '/';
  return root;
}

function catalogUrl(root: URL, path: string): string {
  const url = new URL(path, root);
  if (!url.href.startsWith(root.href) || !path || /^[/:\\]/.test(path)) {
    throw new Error('Invalid ASMR catalog path: ' + path);
  }
  return url.href;
}

async function httpJson(url: string): Promise<unknown> {
  const response = await fetch(url);
  if (!response.ok) throw new Error('ASMR ' + response.status + ': ' + url);
  return response.json();
}

export function createAsmrCatalog(address: string, loadJson = httpJson) {
  const root = catalogRoot(address);
  async function read<T>(path: string): Promise<T> {
    const value = await loadJson(catalogUrl(root, path));
    if (!value || typeof value !== 'object' || !('schema_version' in value) || value.schema_version !== 1) {
      throw new Error('Unsupported ASMR schema in ' + path);
    }
    return value as T;
  }

  function card(app: App, locale: string) {
    const text = localized(app.locales, locale, app.default_locale);
    return {
      id: app.id,
      entryType: app.entry_type === 'application' ? 'application' as const : 'system-package' as const,
      name: text.name,
      summary: text.summary,
      icon: app.icon ? catalogUrl(root, app.icon) : undefined,
    };
  }

  async function detail(id: string, locale: string) {
    const path = appPath(id);
    const index = await read<Index>('index.json');
    const entry = index.apps.find(app => app.id === id);
    if (entry && entry.entry_type !== 'application') {
      throw new CatalogReadOnlyError('Application details are unavailable for system packages');
    }
    const app = await read<Detail>(path);
    if (app.entry_type !== 'application') {
      throw new CatalogReadOnlyError('Application details require a maintained ASMR application');
    }
    if (app.id !== id) throw new Error('Unexpected ASMR app ID: ' + app.id);
    const text = localized(app.locales, locale, app.default_locale);
    const packageNames = app.external
      ? []
      : app.installers
        .filter((installer) => installer.kind === 'aosc-repository')
        .flatMap((installer) => installer.package?.names ?? []);
    const external = app.installers.find((i) => ['browser-assisted-deb', 'external-link'].includes(i.kind));
    return {
      ...card({ ...app, icon: app.media.icon }, locale),
      description: text.description_markdown,
      hero: app.media.hero ? catalogUrl(root, app.media.hero) : undefined,
      screenshots: (app.media.screenshots || []).map((s) => ({
        url: catalogUrl(root, s.path),
        alt: localized(s.alt, locale, app.default_locale),
      })),
      disclosures: app.disclosures,
      publisher: app.publisher?.name,
      publisherRelationship: app.publisher?.relationship,
      sourceKinds: [...new Set(app.installers.map(installer => installer.kind))],
      homepage: app.links?.homepage,
      packageNames: [...new Set(packageNames)],
      downloadUrl: external?.acquisition?.landing_url,
    };
  }

  async function homepage(locale: string) {
    const index = await read<Index>('index.json');
    const apps = new Map(index.apps.map(app => [app.id, app]));
    const home = await read<Homepage>(index.homepage);
    const banners: CatalogBanner[] = [];
    for (const banner of home.banners ?? (home.hero ? [home.hero] : [])) {
      if (banner.target.app) {
        const app = apps.get(banner.target.app);
        if (app && app.entry_type !== 'application') continue;
        if (!app) await detail(banner.target.app, locale);
      }
      banners.push({
        ...localized(banner.locales, locale, index.default_locale),
        target: banner.target,
        image: catalogUrl(root, banner.image),
      });
    }
    const featuredIds = [...new Set(banners.flatMap(({ target }) =>
      target.collection && target.collection !== home.essentials ? [target.collection] : [],
    ))];
    const collections =
      home.essentials || featuredIds.length
        ? (await read<{ collections: Collection[] }>('collections.json')).collections
        : [];
    async function collection(id: string) {
      const entry = collections.find((c) => c.id === id);
      if (!entry) throw new Error('Unknown ASMR collection: ' + id);
      return {
        id,
        title: localized(entry.locales, locale, index.default_locale).title,
        apps: await Promise.all(
          entry.apps.map((appId) => {
            const app = apps.get(appId);
            if (app && app.entry_type !== 'application') {
              throw new Error('ASMR collections require maintained applications');
            }
            return app ? card(app, locale) : detail(appId, locale);
          }),
        ),
      };
    }
    return {
      banners,
      essentials: home.essentials ? await collection(home.essentials) : null,
      featuredCollections: await Promise.all(featuredIds.map(collection)),
      guides: {
        more_url: home.guides.more_url,
        items: home.guides.items.map(({ locales, ...item }) => ({
          ...item,
          ...localized(locales, locale, index.default_locale),
        })),
      },
    };
  }

  async function cards(locale: string) {
    const index = await read<Index>('index.json');
    return index.apps.filter(app => app.visibility === undefined || app.visibility === 'listed').map((app) => ({
      ...card(app, locale), categories: app.categories,
      searchTerms: [...(app.aliases ?? []), ...(app.keywords ?? []), ...Object.values(app.locales)
        .flatMap(text => [text.name, text.summary ?? ''])],
    }));
  }
  return { detail, homepage, cards };
}

export type CatalogDetail = Awaited<ReturnType<ReturnType<typeof createAsmrCatalog>['detail']>>;
