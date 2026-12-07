use super::amo_types::PmPackage;
use serde::{Deserialize, Serialize};
use std::collections::{BTreeSet, HashMap};

#[derive(Deserialize)]
pub struct CatalogIndex {
    pub schema_version: u32,
    apps: Vec<CatalogEntry>,
}

#[derive(Deserialize)]
pub struct CatalogEntry {
    pub id: String,
    entry_type: Option<String>,
    pub package_refs: Vec<String>,
    pub desktop_id: Option<String>,
    icon: Option<String>,
    external: bool,
    installer_kinds: Vec<String>,
}

impl CatalogIndex {
    // For mixed installers the index includes expected names of external artifacts too.
    pub fn mixed_ids(&self) -> Vec<String> {
        self.apps
            .iter()
            .filter(|app| app.is_application() && !app.external && app.mixed_installers())
            .map(|app| app.id.clone())
            .collect()
    }

    pub fn set_repository_refs(&mut self, id: &str, names: Vec<String>) {
        if let Some(app) = self.apps.iter_mut().find(|app| app.id == id) {
            app.package_refs = names;
            app.installer_kinds.retain(|kind| kind == "aosc-repository");
        }
    }
}

impl CatalogEntry {
    fn is_application(&self) -> bool {
        self.entry_type.as_deref() == Some("application")
    }

    fn mixed_installers(&self) -> bool {
        self.installer_kinds
            .iter()
            .any(|kind| kind == "aosc-repository")
            && self
                .installer_kinds
                .iter()
                .any(|kind| kind != "aosc-repository")
    }

    pub fn launch_candidates(&self, selected: Option<&str>) -> anyhow::Result<Vec<String>> {
        match selected {
            Some(name) if self.package_refs.iter().any(|package| package == name) => {
                Ok(vec![name.to_owned()])
            }
            Some(_) => anyhow::bail!("Package does not belong to this catalog application"),
            None => Ok(self.package_refs.clone()),
        }
    }
}

pub fn repository_entries(index: CatalogIndex) -> Vec<CatalogEntry> {
    index
        .apps
        .into_iter()
        .filter(|app| {
            app.is_application()
                && !app.external
                && !app.package_refs.is_empty()
                && !app.installer_kinds.is_empty()
                && app
                    .installer_kinds
                    .iter()
                    .all(|kind| kind == "aosc-repository")
        })
        .collect()
}

pub fn package_names(entries: &[CatalogEntry]) -> Vec<String> {
    entries
        .iter()
        .flat_map(|app| app.package_refs.iter().cloned())
        .collect::<BTreeSet<_>>()
        .into_iter()
        .collect()
}

fn package_matches(reference: &str, name: &str) -> bool {
    reference == name || (!reference.contains(':') && name.split(':').next() == Some(reference))
}

pub fn classify_packages(entries: &[CatalogEntry], packages: &mut [PmPackage]) {
    for package in packages {
        let entry = entries.iter().find(|entry| {
            entry
                .package_refs
                .iter()
                .any(|name| package_matches(name, &package.name))
        });
        package.is_system = entry.is_none();
        package.aoska_manageable = entry.is_some() && !package.requires_manual_action;
        package.catalog_name = entry.map(|entry| entry.id.clone());
    }
}

pub fn validate_targets(
    entries: &[CatalogEntry],
    operation: &str,
    packages: &[String],
    full_upgrade: bool,
) -> anyhow::Result<()> {
    if full_upgrade {
        if operation != "update" || !packages.is_empty() {
            anyhow::bail!("A full system upgrade cannot select individual packages");
        }
        return Ok(());
    }
    if packages.is_empty() {
        anyhow::bail!("Application operations require at least one package");
    }
    for name in packages {
        if !entries.iter().any(|entry| {
            entry
                .package_refs
                .iter()
                .any(|reference| package_matches(reference, name))
        }) {
            anyhow::bail!("System packages are read-only: {name}");
        }
    }
    Ok(())
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CatalogApplication {
    #[serde(flatten)]
    pub package: PmPackage,
    pub catalog_name: String,
    pub icon: String,
    pub desktop_id: Option<String>,
}

pub fn installed_entries(
    entries: Vec<CatalogEntry>,
    states: Vec<PmPackage>,
    base_url: &str,
) -> anyhow::Result<Vec<CatalogApplication>> {
    let mut installed: HashMap<_, _> = states
        .into_iter()
        .filter(|state| state.installed && state.aoska_manageable)
        .map(|state| (state.name.clone(), state))
        .collect();
    let base = reqwest::Url::parse(&format!("{}/", base_url.trim_end_matches('/')))?;
    let mut applications = Vec::new();
    for app in entries {
        for name in &app.package_refs {
            if let Some(package) = installed.remove(name) {
                let icon = app.icon.as_ref().map(|path| base.join(path)).transpose()?;
                applications.push(CatalogApplication {
                    package,
                    catalog_name: app.id.clone(),
                    icon: icon.map(String::from).unwrap_or_default(),
                    desktop_id: app.desktop_id.clone(),
                });
            }
        }
    }
    Ok(applications)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn index() -> CatalogIndex {
        serde_json::from_value(json!({
            "schema_version": 1,
            "apps": [
                {"id":"sample-repository-app","entry_type":"application","package_refs":["sample-app","sample-extra"],"icon":"apps/sample-repository-app/assets/icon.svg","desktop_id":"org.example.Sample.desktop","external":false,"installer_kinds":["aosc-repository"]},
                {"id":"external-app","entry_type":"application","package_refs":["external-deb"],"external":true,"installer_kinds":["browser-assisted-deb"]},
                {"id":"mixed","entry_type":"application","package_refs":["upstream-deb","repo-pkg"],"external":false,"installer_kinds":["direct-deb","aosc-repository"]}
            ]
        })).unwrap()
    }

    #[test]
    fn repository_refs_exclude_external_artifacts_and_respect_package_selection() {
        let mut index = index();
        assert_eq!(index.mixed_ids(), ["mixed"]);
        index.set_repository_refs("mixed", vec!["repo-pkg".into()]);
        let entries = repository_entries(index);
        assert_eq!(
            package_names(&entries),
            ["repo-pkg", "sample-app", "sample-extra"]
        );
        let app = &entries[0];
        assert_eq!(
            app.launch_candidates(Some("sample-extra")).unwrap(),
            ["sample-extra"]
        );
        assert!(app.launch_candidates(Some("upstream-deb")).is_err());
        assert_eq!(app.launch_candidates(None).unwrap(), app.package_refs);
    }

    #[test]
    fn generated_missing_and_unknown_classifications_are_not_applications() {
        for entry_type in [None, Some("system-package"), Some("future-entry")] {
            let mut value = json!({"schema_version":1,"apps":[{
                "id":"system","package_refs":["system-lib"],"external":false,
                "installer_kinds":["aosc-repository","direct-deb"]
            }]});
            if let Some(kind) = entry_type {
                value["apps"][0]["entry_type"] = json!(kind);
            }
            let index: CatalogIndex = serde_json::from_value(value).unwrap();
            assert!(index.mixed_ids().is_empty());
            assert!(repository_entries(index).is_empty());
        }
    }

    #[test]
    fn selected_targets_are_validated_without_filtering_into_a_full_upgrade() {
        let entries = repository_entries(index());
        for operation in ["install", "remove", "update"] {
            assert!(validate_targets(&entries, operation, &[], false).is_err());
            for targets in [
                vec!["system-lib".into()],
                vec!["sample-app".into(), "system-lib".into()],
                vec!["external-deb".into()],
            ] {
                assert!(validate_targets(&entries, operation, &targets, false).is_err());
            }
            assert!(validate_targets(
                &entries,
                operation,
                &["sample-app:amd64".into(), "sample-extra".into()],
                false
            )
            .is_ok());
        }
        assert!(validate_targets(&[], "update", &[], true).is_ok());
        assert!(validate_targets(&entries, "update", &["sample-app".into()], true).is_err());
        assert!(validate_targets(&entries, "install", &[], true).is_err());
        assert!(validate_targets(&entries, "remove", &[], true).is_err());
    }

    #[test]
    fn architecture_specific_bindings_do_not_authorize_other_architectures() {
        let mut index = index();
        index.set_repository_refs("sample-repository-app", vec!["sample-app:amd64".into()]);
        let entries = repository_entries(index);
        assert!(validate_targets(&entries, "update", &["sample-app:amd64".into()], false).is_ok());
        assert!(validate_targets(&entries, "update", &["sample-app:arm64".into()], false).is_err());
    }

    #[test]
    fn installed_rows_preserve_amo_package_keys_and_link_to_the_catalog_app() {
        let state = PmPackage {
            name: "sample-app".into(),
            display_name: "Sample".into(),
            package_name: "sample-app:amd64".into(),
            installed: true,
            upgradable: false,
            openable: false,
            aoska_manageable: true,
            is_system: false,
            catalog_name: Some("sample-repository-app".into()),
            requires_manual_action: false,
            current_version: Some("1".into()),
            new_version: Some("1".into()),
            installed_size: None,
            download_size: None,
            architecture: Some("amd64".into()),
            is_security: false,
            is_important: false,
        };
        let rows = installed_entries(
            repository_entries(index()),
            vec![state],
            "http://127.0.0.1:8765/dist/v1",
        )
        .unwrap();
        assert_eq!(rows.len(), 1);
        assert_eq!(rows[0].package.package_name, "sample-app:amd64");
        assert_eq!(rows[0].catalog_name, "sample-repository-app");
        assert_eq!(
            rows[0].desktop_id.as_deref(),
            Some("org.example.Sample.desktop")
        );
        assert_eq!(
            rows[0].icon,
            "http://127.0.0.1:8765/dist/v1/apps/sample-repository-app/assets/icon.svg"
        );
    }

    #[test]
    fn package_classification_preserves_keys_and_requires_an_application_binding() {
        let state = PmPackage {
            name: "sample-app:amd64".into(),
            display_name: "Sample".into(),
            package_name: "sample-app:amd64".into(),
            installed: true,
            upgradable: true,
            openable: false,
            aoska_manageable: true,
            is_system: false,
            catalog_name: None,
            requires_manual_action: false,
            current_version: Some("1".into()),
            new_version: Some("2".into()),
            installed_size: None,
            download_size: None,
            architecture: Some("amd64".into()),
            is_security: true,
            is_important: true,
        };
        let mut system = state.clone();
        system.name = "system-lib".into();
        let mut packages = vec![state, system];
        classify_packages(&repository_entries(index()), &mut packages);
        assert!(packages[0].aoska_manageable);
        assert!(!packages[0].is_system);
        assert_eq!(
            packages[0].catalog_name.as_deref(),
            Some("sample-repository-app")
        );
        assert_eq!(packages[0].name, "sample-app:amd64");
        assert!(packages[0].is_security && packages[0].is_important);
        assert!(!packages[1].aoska_manageable);
        assert!(packages[1].is_system);
        assert!(packages[1].catalog_name.is_none());
        classify_packages(&[], &mut packages);
        assert!(packages
            .iter()
            .all(|pkg| pkg.is_system && !pkg.aoska_manageable));
    }
}
