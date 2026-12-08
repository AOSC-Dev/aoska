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
import demo from '../fixtures/demo.json';

interface StubOperation {
  id: string;
  operation: PackageOperationKind;
  packages: string[];
  state: PmOperationState;
  startedAt: string;
  finishedAt?: string;
  logs: string[];
}

// The demo holds glibc's old size equal to its candidate size; the old size was not measured.
const initialPackages: PmPackageRecord[] = demo.packages.map(pkg => {
  const app = demo.applications.find(app => app.package_names.includes(pkg.name));
  return {
    name: pkg.name,
    installed: pkg.installed,
    upgradable: pkg.upgradable,
    currentVersion: pkg.currentVersion,
    newVersion: pkg.newVersion,
    installedSize: pkg.installedSize,
    downloadSize: pkg.downloadSize,
    packageName: pkg.name,
    displayName: app?.name ?? pkg.name,
    catalogName: app?.id,
    homepage: app?.homepage,
    openable: false,
    aoskaManageable: Boolean(app),
    isSystem: !app,
    isImportant: demo.topics.some(topic => topic.package_names.includes(pkg.name)),
    isSecurity: demo.topics.some(topic => topic.is_security && topic.package_names.includes(pkg.name)),
  };
});

const stubCapabilities = [
  'stub.backend.v1',
  'query.catalog-installed.v1',
  'query.upgradable.v1',
  'query.package-detail.v1',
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
  let lastCheckedAt: string | undefined;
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
    return affectedPackages(applicationTargets(requested, 'update'));
  }

  function affectedPackages(targets: string[]): string[] {
    const dependencies: Record<string, string[]> = demo.dependencies;
    return [...new Set([...targets, ...targets.flatMap(name => dependencies[name] ?? [])
      .filter(name => stubPackages.some(pkg => pkg.name === name && (!pkg.installed || pkg.upgradable)))])];
  }

  function makeOperation(operation: PackageOperationKind, requested: string[]): PmOperationStart {
    const packages = requirePackages(requested, operation);
    const unknown = packages.find(name => !stubPackages.some(pkg => pkg.name === name));
    if (unknown) throw new Error(`Unknown mock package: ${unknown}`);
    const id = `aoska-stub-${operation}-${operationId++}`;
    const startedAt = new Date(now()).toISOString();
    const logs = [
      `${operation}: ${packages.join(', ') || 'package metadata'}`,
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
    const targets = kind === 'update' ? updateTargets(requested, fullUpgrade) : applicationTargets(requested, kind);
    const packages = kind === 'install' ? affectedPackages(targets) : targets;
    const entries = packages.map(name => {
      const pkg = stubPackages.find(item => item.name === name);
      const candidate = demo.packages.find(item => item.name === name);
      return { name, currentVersion: pkg?.currentVersion, newVersion: pkg?.newVersion,
        downloadSize: pkg?.downloadSize,
        installedSize: kind === 'remove' ? pkg?.installedSize : candidate?.candidateInstalledSize };
    });
    const diskSizeDelta = entries.reduce((sum, entry) => {
      const current = stubPackages.find(pkg => pkg.name === entry.name);
      const currentSize = current?.installed ? current.installedSize ?? 0 : 0;
      return sum + (kind === 'remove' ? -currentSize : (entry.installedSize ?? 0) - currentSize);
    }, 0);
    return { operation: kind, packages: requested, fullUpgrade, install: kind === 'remove' ? [] : entries,
      remove: kind === 'remove' ? entries : [], totalDownloadSize: kind === 'remove' ? 0 : entries.reduce((sum, pkg) => sum + (pkg.downloadSize ?? 0), 0), diskSizeDelta };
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
          pkg.installedSize = undefined;
        } else {
          pkg.installed = true;
          pkg.openable = false;
          pkg.currentVersion = pkg.newVersion ?? pkg.currentVersion;
          pkg.installedSize = demo.packages.find(item => item.name === pkg.name)?.candidateInstalledSize;
        }
        pkg.upgradable = false;
      }
    }
    operation.state = 'succeeded';
    operation.finishedAt = new Date(now()).toISOString();
    operation.logs.push('completed');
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
      return { packages: clone(sortedPackages(stubPackages.filter(pkg => pkg.installed && pkg.aoskaManageable))) };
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
            primary: 'none',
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
      return demo.topics.flatMap(topic => {
        const package_names = topic.package_names.filter(name => stubPackages.some(pkg => pkg.name === name && pkg.upgradable));
        return package_names.length ? [{ ...clone(topic), package_names, package_count: package_names.length }] : [];
      });
    },

    async storageSummary(): Promise<PmStorageSummary | null> {
      return null;
    },

    async planUpdate(packages, fullUpgrade = false) { return plan('update', packages, fullUpgrade); },
    async planInstall(packages) { return plan('install', packages); },
    async planRemove(packages) { return plan('remove', packages); },

    async startUpdate(packages: string[], fullUpgrade = false): Promise<PmOperationStart> {
      return makeOperation('update', updateTargets(packages, fullUpgrade));
    },

    async startInstall(packages: string[]): Promise<PmOperationStart> {
      return makeOperation('install', affectedPackages(applicationTargets(packages, 'install')));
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
      current.logs.push('cancelled');
      return { id, state: 'cancelled' };
    },
  };
}

export const stubPackageManager = createStubPackageManager();
