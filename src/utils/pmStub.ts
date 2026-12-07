import type {
  PackageManagerClient,
  PackageOperationKind,
  PackagePrimaryAction,
  PmCancelResult,
  PmCapabilities,
  PmOperationLogs,
  PmOperationPlan,
  PmOperationStart,
  PmOperationState,
  PmOperationStatus,
  PmPackageList,
  PmPackageRecord,
  PmPackageState,
  PmStorageSummary,
  PmTumUpdateInfo,
  PmUpdateSummary,
} from '../types/pm';

interface StubOperation {
  id: string;
  operation: PackageOperationKind;
  packages: string[];
  state: PmOperationState;
  startedAt: string;
  finishedAt?: string;
  logs: string[];
}

const STUB_NOW = '2026-06-12T08:00:00.000Z';

const initialPackages: PmPackageRecord[] = [
  {
    name: 'sample-app',
    catalogName: 'sample-repository-app',
    displayName: '仓库软件示例',
    packageName: 'sample-app',
    installed: false,
    upgradable: false,
    openable: false,
    aoskaManageable: true,
    newVersion: '1.0',
  },
  {
    name: 'wechat',
    displayName: '微信',
    packageName: 'wechat',
    architecture: 'amd64',
    installed: true,
    upgradable: true,
    openable: true,
    aoskaManageable: true,
    currentVersion: '4.0.1.11',
    newVersion: '4.0.1.12',
    installedSize: 711_190_000,
    downloadSize: 126_500_000,
    source: '官方安装包',
    homepage: 'https://wx.qq.com',
    isSecurity: true,
    isSystem: false,
  },
  {
    name: 'firefox',
    displayName: 'Mozilla Firefox',
    packageName: 'firefox',
    architecture: 'amd64',
    installed: false,
    upgradable: false,
    openable: false,
    aoskaManageable: true,
    newVersion: '131.0.3',
    installedSize: 85_000_000,
    downloadSize: 88_000_000,
    source: '安同 OS 软件仓库',
    homepage: 'https://www.mozilla.org/firefox/',
    isSecurity: false,
    isSystem: false,
  },
  {
    name: 'steam',
    displayName: 'Steam',
    packageName: 'steam',
    architecture: 'amd64',
    installed: true,
    upgradable: false,
    openable: true,
    aoskaManageable: true,
    currentVersion: '1.0.0.78',
    installedSize: 120_000_000,
    source: '安同 OS 软件仓库',
    homepage: 'https://store.steampowered.com/',
    isSecurity: false,
    isSystem: false,
  },
  {
    name: 'aosc-os-base',
    displayName: 'AOSC OS Base',
    packageName: 'aosc-os-base',
    architecture: 'all',
    installed: true,
    upgradable: true,
    openable: false,
    aoskaManageable: false,
    currentVersion: '20260601',
    newVersion: '20260612',
    installedSize: 512_000_000,
    downloadSize: 64_000_000,
    source: '安同 OS 软件仓库',
    isSecurity: false,
    isSystem: true,
  },
];

const stubCapabilities = [
  'stub.backend.v1',
  'query.installed.v1',
  'query.catalog-installed.v1',
  'desktop.launch.v1',
  'query.upgradable.v1',
  'query.package-detail.v1',
  'storage.summary.v1',
  'plan.upgrade.v1',
  'plan.upgrade.selected.v1',
  'plan.install.v1',
  'plan.remove.v1',
  'run.upgrade.v1',
  'run.upgrade.selected.v1',
  'run.install.v1',
  'run.remove.v1',
  'run.refresh.v1',
  'operation.status.v1',
  'operation.result.v1',
  'operation.logs.v1',
  'operation.cancel.v1',
];

function clone<T>(value: T): T {
  return structuredClone(value);
}

function sortedPackages(packages: PmPackageRecord[]): PmPackageRecord[] {
  return [...packages].sort((a, b) => a.displayName.localeCompare(b.displayName));
}

function packageAction(pkg: PmPackageRecord): PackagePrimaryAction {
  if (!pkg.aoskaManageable || pkg.isSystem) return 'none';
  if (pkg.requiresManualAction) return 'manual';
  if (!pkg.installed) return 'install';
  if (pkg.upgradable) return 'update';
  if (pkg.openable) return 'open';
  return 'remove';
}

function packageSecondaryActions(pkg: PmPackageRecord): PackagePrimaryAction[] {
  if (!pkg.aoskaManageable || pkg.isSystem) return [];
  const actions: PackagePrimaryAction[] = [];
  if (pkg.homepage) actions.push('download');
  if (pkg.installed && pkg.openable) actions.push('open');
  if (pkg.installed) actions.push('remove');
  return actions.filter((action, index, all) => all.indexOf(action) === index && action !== packageAction(pkg));
}

function requirePackages(packages: string[], operation: PackageOperationKind): string[] {
  const filtered = packages.map((item) => item.trim()).filter(Boolean);
  if (operation !== 'refresh' && filtered.length === 0) {
    throw new Error(`${operation} requires at least one package`);
  }
  return filtered;
}

export function createStubPackageManager({
  now = Date.now,
  durationMs = 1200,
}: { now?: () => number; durationMs?: number } = {}): PackageManagerClient {
  const stubPackages = clone(initialPackages);
  let lastCheckedAt = STUB_NOW;
  const operations = new Map<string, StubOperation>();
  let operationId = 1;

  function applicationTargets(requested: string[], operation: PackageOperationKind): string[] {
    const packages = requirePackages(requested, operation);
    for (const name of packages) {
      const pkg = stubPackages.find(item => item.name === name || item.packageName === name);
      if (!pkg?.aoskaManageable || pkg.isSystem) throw new Error('System packages are read-only');
    }
    return packages;
  }

  function updateTargets(requested: string[], fullUpgrade: boolean): string[] {
    if (fullUpgrade) {
      if (requested.length) throw new Error('A full system upgrade cannot select individual packages');
      return stubPackages.filter(pkg => pkg.upgradable).map(pkg => pkg.name);
    }
    return applicationTargets(requested, 'update');
  }

  function makeOperation(operation: PackageOperationKind, requested: string[]): PmOperationStart {
    const packages = requirePackages(requested, operation);
    const unknown = packages.find(name => !stubPackages.some(pkg => pkg.name === name));
    if (unknown) throw new Error(`Unknown mock package: ${unknown}`);
    const id = `aoska-stub-${operation}-${operationId++}`;
    const startedAt = new Date(now()).toISOString();
    const logs = [
      `[stub] scheduled ${operation}`,
      packages.length > 0 ? `[stub] packages: ${packages.join(', ')}` : '[stub] refresh package metadata',
      '[stub] operation is safe; no real package manager was touched',
    ];
    operations.set(id, {
      id,
      operation,
      packages,
      state: 'running',
      startedAt,
      logs,
    });
    return { id, operation, packages: clone(packages), startedAt };
  }

  function plan(kind: PmOperationPlan['operation'], requested: string[], fullUpgrade = false): PmOperationPlan {
    const packages = kind === 'update' ? updateTargets(requested, fullUpgrade) : applicationTargets(requested, kind);
    const entries = packages.map(name => {
      const pkg = stubPackages.find(item => item.name === name);
      return { name, currentVersion: pkg?.currentVersion, newVersion: pkg?.newVersion, downloadSize: pkg?.downloadSize };
    });
    return { operation: kind, packages: requested, fullUpgrade, install: kind === 'remove' ? [] : entries,
      remove: kind === 'remove' ? entries : [], totalDownloadSize: kind === 'remove' ? 0 : entries.reduce((sum, pkg) => sum + (pkg.downloadSize ?? 0), 0), diskSizeDelta: 0 };
  }

  function complete(operation: StubOperation) {
    if (operation.state !== 'running' || now() - Date.parse(operation.startedAt) < durationMs) return;

    if (operation.operation === 'refresh') {
      lastCheckedAt = new Date(now()).toISOString();
    } else {
      for (const packageName of operation.packages) {
        const pkg = stubPackages.find(item => item.name === packageName || item.packageName === packageName);
        if (!pkg) continue;
        if (operation.operation === 'remove') {
          pkg.newVersion ??= pkg.currentVersion;
          pkg.installed = false;
          pkg.openable = false;
          pkg.currentVersion = undefined;
        } else {
          pkg.installed = true;
          pkg.openable = initialPackages.some(initial => initial.name === pkg.name && initial.openable);
          pkg.currentVersion = pkg.newVersion ?? pkg.currentVersion;
        }
        pkg.upgradable = false;
      }
    }
    operation.state = 'succeeded';
    operation.finishedAt = new Date(now()).toISOString();
    operation.logs.push('[stub] operation completed');
  }

  function operation(id: string): StubOperation {
    const found = operations.get(id);
    if (!found) throw new Error(`unknown stub operation: ${id}`);
    complete(found);
    return found;
  }

  return {
    async capabilities(): Promise<PmCapabilities> {
      return { kind: 'stub', capabilities: clone(stubCapabilities) };
    },

    async updateSummary(): Promise<PmUpdateSummary> {
      const updates = stubPackages.filter((pkg) => pkg.upgradable);
      const security = updates.filter((pkg) => pkg.isSecurity).length;
      const system = updates.filter((pkg) => pkg.isSystem).length;
      return {
        total: updates.length,
        important: updates.filter(pkg => pkg.isImportant || pkg.isSecurity).length,
        importantClassificationAvailable: true,
        security,
        securityClassificationAvailable: true,
        system,
        software: updates.length - system,
        lastCheckedAt,
        stale: false,
      };
    },

    async listUpdates(): Promise<PmPackageList> {
      return {
        packages: clone(sortedPackages(stubPackages.filter((pkg) => pkg.upgradable))),
        tum: await this.tumUpdates() ?? [],
        tumClassificationAvailable: true,
      };
    },

    async listCatalogInstalled(): Promise<PmPackageList> {
      return { packages: clone(sortedPackages(stubPackages.filter(pkg => pkg.installed && pkg.aoskaManageable))).map(pkg => ({...pkg, catalogName: pkg.catalogName ?? pkg.name})) };
    },

    async listInstalled(): Promise<PmPackageList> {
      return { packages: clone(sortedPackages(stubPackages.filter((pkg) => pkg.installed))) };
    },

    async packageState(name: string): Promise<PmPackageState> {
      const pkg = stubPackages.find((item) => item.name === name || item.packageName === name);
      if (!pkg) {
        return {
          name,
          displayName: name,
          packageName: name,
          installed: false,
          upgradable: false,
          openable: false,
          aoskaManageable: false,
          action: {
            primary: 'manual',
            secondary: [],
            disabledReason: 'Package is not present in the stub package-manager dataset.',
          },
        };
      }
      return {
        ...clone(pkg),
        action: {
          primary: packageAction(pkg),
          secondary: packageSecondaryActions(pkg),
        },
      };
    },

    async tumUpdates(): Promise<PmTumUpdateInfo[]> {
      if (!stubPackages.some(pkg => pkg.name === 'wechat' && pkg.upgradable)) return [];
      return [
        {
          manifest_name: 'security',
          name: {
            default: '安全更新',
            zh_CN: '安全更新',
            en: 'Security updates',
          },
          is_security: true,
          package_count: 1,
          package_names: ['wechat'],
          caution: {
            default: '建议及时保存工作并更新。',
            zh_CN: '建议及时保存工作并更新。',
            en: 'Save your work and update soon.',
          },
        },
      ];
    },

    async storageSummary(): Promise<PmStorageSummary> {
      const totalBytes = 32 * 1024 ** 3;
      const aoskaBytes = 6.16 * 1024 ** 3;
      const omaBytes = 4.4 * 1024 ** 3;
      const unmanagedBytes = 2.2 * 1024 ** 3;
      return {
        totalUsedBytes: Math.round(aoskaBytes + omaBytes + unmanagedBytes),
        totalBytes,
        estimated: true,
        segments: [
          { id: 'aoska', label: 'Aoska 可管理的软件', bytes: Math.round(aoskaBytes), color: '#009688' },
          { id: 'oma', label: '其他 oma 软件', bytes: Math.round(omaBytes), color: '#1e88e5' },
          { id: 'unmanaged', label: '不由 oma 管理的空间', bytes: Math.round(unmanagedBytes), color: '#fb8c00' },
          { id: 'free', label: '可用空间', bytes: Math.round(totalBytes - aoskaBytes - omaBytes - unmanagedBytes), color: '#5f6368' },
        ],
      };
    },

    async planUpdate(packages, fullUpgrade = false) { return plan('update', packages, fullUpgrade); },
    async planInstall(packages) { return plan('install', packages); },
    async planRemove(packages) { return plan('remove', packages); },

    async startUpdate(packages: string[], fullUpgrade = false): Promise<PmOperationStart> {
      return makeOperation('update', updateTargets(packages, fullUpgrade));
    },

    async startInstall(packages: string[]): Promise<PmOperationStart> {
      return makeOperation('install', applicationTargets(packages, 'install'));
    },

    async startRemove(packages: string[]): Promise<PmOperationStart> {
      return makeOperation('remove', applicationTargets(packages, 'remove'));
    },

    async startRefresh(): Promise<PmOperationStart> {
      return makeOperation('refresh', []);
    },

    async operationStatus(id: string): Promise<PmOperationStatus> {
      const current = operation(id);
      return {
        id,
        operation: current.operation,
        state: current.state,
        startedAt: current.startedAt,
        finishedAt: current.finishedAt,
        message: current.state === 'running' ? 'Stub operation is running.' : 'Stub operation is terminal.',
      };
    },

    async operationLogs(id: string): Promise<PmOperationLogs> {
      const current = operation(id);
      return { id, lines: clone(current.logs) };
    },

    async cancelOperation(id: string): Promise<PmCancelResult> {
      const current = operation(id);
      if (['succeeded', 'failed', 'cancelled'].includes(current.state)) {
        return { id, state: 'already_terminal' };
      }
      current.state = 'cancelled';
      current.finishedAt = new Date(now()).toISOString();
      current.logs.push('[stub] operation cancelled');
      return { id, state: 'cancelled' };
    },
  };
}

export const stubPackageManager = createStubPackageManager();
