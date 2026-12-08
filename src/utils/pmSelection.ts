import type { PackageOperationKind, PmPackageRecord } from '../types/pm';

export interface BatchActionState {
  enabled: boolean;
  count: number;
}

export function selectedPackageNames(
  packages: PmPackageRecord[],
  selected: ReadonlySet<string>,
): string[] {
  return packages
    .filter((pkg) => pkg.aoskaManageable && !pkg.isSystem && selected.has(pkg.name))
    .map((pkg) => pkg.name);
}

export function batchActionState(
  operation: Extract<PackageOperationKind, 'update' | 'remove'>,
  packages: PmPackageRecord[],
  selected: ReadonlySet<string>,
): BatchActionState {
  const selectedCount = selectedPackageNames(packages, selected).length;
  const count = operation === 'update' && selectedCount === 0
    ? packages.filter(pkg => pkg.aoskaManageable && !pkg.isSystem).length : selectedCount;
  return { enabled: count > 0, count };
}
