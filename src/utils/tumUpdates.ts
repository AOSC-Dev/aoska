import type { PmPackageRecord, PmTumUpdateInfo } from '../types/pm';

export function groupUpdates(packages: PmPackageRecord[], topics: PmTumUpdateInfo[]) {
  const byName = new Map(packages.map(pkg => [pkg.name, pkg]));
  const importantNames = new Set(packages.filter(pkg => pkg.isImportant || pkg.isSecurity).map(pkg => pkg.name));
  const covered = new Set<string>();
  const groups = topics.map(topic => {
    const members = [...new Set(topic.package_names)].flatMap(name => {
      const pkg = byName.get(name);
      if (!pkg) return [];
      importantNames.add(name);
      covered.add(name);
      return [pkg];
    });
    return { topic, packages: members };
  }).filter(group => group.packages.length > 0 || group.topic.unresolved);
  return {
    groups,
    unresolved: groups.some(group => group.topic.unresolved),
    important: packages.filter(pkg => importantNames.has(pkg.name)),
    ungrouped: packages.filter(pkg => importantNames.has(pkg.name) && !covered.has(pkg.name)),
    ordinary: packages.filter(pkg => !importantNames.has(pkg.name)),
  };
}

export function localizedTumText(text: Record<string, string> | undefined, locale: string): string {
  if (!text) return '';
  const normalized = locale.replace('-', '_');
  const language = normalized.split('_')[0];
  return text[locale] || text[normalized] || text[language] ||
    text[language === 'zh' ? 'zh_CN' : 'en'] || text.default || Object.values(text)[0] || '';
}
