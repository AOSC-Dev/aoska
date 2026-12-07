# Design

## Source of truth

- Status: Draft
- Last refreshed: 2026-12-08 (maintained applications and read-only system software)
- Primary product surfaces:
  - Home / recommendations.
  - Category, view-all, and search-result browsing.
  - App detail page.
  - Updates and uninstall page.
  - Package operation status, progress, logs, and recovery states.
- Evidence reviewed:
  - User-reported small-window homepage screenshot and a 766px browser reproduction: a 200px banner beside a 248px update card.
  - GitHub issue [#33: 设计稿 202601 添加暗色模式](https://github.com/AOSC-Dev/aoska/issues/33), including PNG, SVG, and Penpot attachments.
  - Current routes in `src/router/index.ts`.
  - Current shared/page components under `src/components/`.
  - Current theme tokens in `src/assets/styles/variables.css`.
  - The amo D-Bus integration behind `src-tauri/src/command.rs` and the frontend `PackageManagerClient`.
  - Catalog repository `https://github.com/AOSC-Dev/aosc-os-asmr` (`aosc-os-asmr`), which combines ABBS defaults with handwritten application overlays.
  - Current integration contract: `docs/rfc/RFC-0002.md` and `gov/adr/ADR-0002-*`; these supersede the omactl drafts.
  - [amo 0.6.1 D-Bus interface](https://github.com/AOSC-Dev/amo/tree/v0.6.1), checked against the installed test-machine service.

## Brand

- Personality:
  - KDE/Plasma-adjacent, system-integrated, utility-first, with light and dark appearances that follow the desktop preference.
  - Calm and trustworthy for normal package-management operations.
  - Friendly, lightly playful Chinese microcopy is acceptable, especially in update status cards, but must not hide the actual system state.
- Trust signals:
  - Explicit compatibility, origin, support, telemetry, and availability flags.
  - Clear install/update/remove confirmation for operations that can modify the system.
  - Stable operation progress and diagnostics instead of raw terminal text.
- Avoid:
  - Purely decorative text that makes the state unclear.
  - Relying on clean marketing screenshots only; real app screenshots may be noisy.
  - Parsing or presenting human-oriented `oma`, `systemctl`, or `journalctl` output as UI state.

## Product goals

- Goals:
  - Present aoska as an AOSC OS software store, not a full package-manager GUI.
  - Let users discover apps through ASMR-backed curated catalog metadata, categories, recommendations, and search.
  - Let users install, remove, open, and update apps with clear safety boundaries.
  - Make system/package update status understandable: no updates, software updates, system updates, security updates, stale update state, failure, completion, and manual-action-required.
  - Support dark mode as a first-class visual target.
- Current core delivery:
  - The installed tab contains repository-managed applications present in the ASMR catalog, with an explicit catalog scope and independent loading errors.
  - Installed state comes from amo; desktop launchability comes from registered Desktop Entries. Optional `desktop_id` metadata selects nonstandard entry IDs. Launch runs with user privileges through GIO.
  - Updates show TUM important topics first, with their notices and package groups, followed by ordinary packages. Security updates are a subset of TUM important updates.
  - ASMR derives `entry_type` from handwritten application overlays. Only `application` entries have application details and direct management controls; generated `system-package` entries remain searchable summaries. Missing or unknown classification is read-only.
  - Counts use unique upgradable package keys. Maintained applications can request selected updates. System software appears in a read-only virtual group with pending updates and TUM notices; it has no per-package selection, detail page, install, remove, or update action.
  - A full system upgrade is an explicit request, separate from a selected application update. Empty application selections are rejected. Topics containing system or unclassified packages direct users to a full upgrade.
  - Target restrictions apply to the user's requested packages. The complete dependency transaction from amo, including system package changes, remains visible for confirmation and is submitted without removing dependencies.
  - An empty or unusable TUM response leaves unmatched packages unclassified. The interface states this and continues to allow updates.
  - Save only successful refresh/update times observed by aoska. Labels refer to checks or updates made through aoska, including a 14-day reminder; they do not claim a system-wide history.
  - Running, completed, failed, and unknown observation states stay distinct. Retry actions preserve their meaning: checking again never silently starts a full upgrade.
- Non-goals:
  - Expose every `oma` subcommand.
  - Replace terminal workflows for advanced package-manager tasks.
  - Make aoska responsible for dependency resolution, TUM/security matching, or APT package-management semantics.
- Success signals:
  - Users can tell what is installed, what is updatable, what is safe/official/supported, and what operation is currently running.
  - Package-management UI can be driven by structured data from amo.
  - Screens remain readable with imperfect app screenshots and banners.

## Personas and jobs

- Primary personas:
  - AOSC OS desktop users who want a graphical software discovery and update experience.
  - AOSC maintainers who need catalog metadata to communicate availability/support caveats.
  - Users installing apps from mixed sources, including AOSC repositories, official installers/download pages, and compatibility layers.
- User jobs:
  - Discover recommended or category-specific software.
  - Search for an app from the ASMR catalog, including manually maintained entries that may not exist in the AOSC package repository.
  - Inspect app screenshots, description, metadata, support/compatibility flags, and source.
  - Install, open, update, or remove an app.
  - Review installed apps within the ASMR catalog, all upgradable packages, and confirmed batch actions.
  - Understand when updates require security attention or manual terminal action.
- Key contexts of use:
  - Desktop GUI under Tauri.
  - System package state may change outside aoska through `oma` or other package tools.
  - Network, mirror, permission, and package-manager lock failures are expected operational states.

## Information architecture

- Primary navigation:
  - `主页`
  - `办公`
  - `游戏`
  - `影音`
  - `创作`
  - `搜索结果`
  - `更新与卸载`
- Core routes/screens:
  - Home: banner, recommended apps, tips/guides, update status card.
  - Category/view-all/search results: app cards/lists filtered by catalog metadata and search.
  - App detail: hero, screenshots, metadata, flags, actions.
  - Updates and uninstall: update health card, installed/updatable list, selected batch actions, and storage summary when package-manager storage capabilities are available.
  - Operation status: checking, downloading, running, completed, failed, cancelled, manual action required.
- Content hierarchy:
  1. System/app state and primary action.
  2. App identity: icon, name, short description.
  3. Safety/support flags.
  4. Details: source, publisher, version, update date, install size, screenshots.
  5. Secondary links and diagnostics.

## Design principles

- Principle 1: Separate catalog metadata from package-manager state.
  - Catalog metadata owns app descriptions, screenshots, banners, categories, source labels, flags, and links.
  - amo-derived state owns per-package installation state, updates, transaction plans, progress, results, and TUM metadata. Full installed inventory and storage totals require future daemon capabilities.
- Principle 2: Prefer structured state over text parsing.
  - UI states should be derived from typed backend data, not terminal output.
- Principle 3: Make risk visible before action.
  - Non-official, non-native, telemetry, service-limited, unsupported, and manual-operation-required states must be visible near install/update actions.
- Principle 4: Both appearances must remain readable with arbitrary media.
  - Use overlays, gradients, shadows, and fallback layouts for banners/screenshots.
- Tradeoffs:
  - Playful copy can improve warmth, but every card still needs a clear machine state and actionable button.
  - App-store simplicity takes priority over exposing all `oma` power-user features.

## Visual language

- Color:
  - Follow the system appearance at startup and while running through `prefers-color-scheme`; declare `color-scheme: light dark` for native controls. Use light surfaces when the system has no dark preference.
  - Light appearance uses pale gray/green backgrounds, white cards and dark text. Dark appearance keeps charcoal backgrounds, dark gray cards and light text.
  - Keep the green navigation bar, white navigation text and yellow active marker in both appearances. Media overlays retain their own contrasting foreground/background pairs.
  - Positive/success uses muted green.
  - Informational/update states use blue or teal.
  - Security/danger states use red, and warning/manual states use amber/brown, with pale variants in light appearance.
  - Theme page backgrounds, detail-header overlays, status colors, action links, form controls and operation logs together. Body and muted text must retain at least 4.5:1 contrast on their surfaces.
  - The update checking progress bar may use AOSC logo-inspired colors; avoid noisy multi-color motion if it hurts readability.
- Typography:
  - Large Chinese display headings for hero/status cards.
  - Smaller explanatory copy under each status.
  - App cards should prioritize name and one-line summary.
- Spacing/layout rhythm:
  - Desktop-first layout.
  - Main content often uses approximately 2fr/1fr columns: wide primary content left, status/actions right.
  - Buttons should use consistent sizing; design note recommends `min-width: 128px` for general buttons and at least `96px` for compact status-card buttons.
- Shape/radius/elevation:
  - Low-radius rectangular cards.
  - Add visible button borders so selected/unselected rows do not feel misaligned.
  - Use subtle elevation/contrast instead of bright surfaces.
- Motion:
  - Optional hover animation for guide/tip cards where date background expands across the item.
  - Loading/progress animation should be restrained and respect reduced motion.
- Imagery/iconography:
  - Use named SVG component imports from `@lucide/vue` for common controls and generic placeholders: search, close, carousel arrows, information and package icons. Do not substitute Unicode glyphs or depend on an icon font/CDN.
  - Control icons inherit `currentColor`, use explicit sizes (18px for search/close, 20px for carousel arrows), and are centered in their buttons. Keep the accessible name on the button and hide decorative SVGs from assistive technology.
  - Preserve catalog app icons, application-name initials and the existing metadata disclosure SVG artwork. Version-change arrows remain readable text. Keep the full Lucide license at `public/third-party-notices/lucide.txt` so it is copied into the application bundle.
  - App banners and screenshots need dark overlays/gradients for text contrast.
  - Screenshots may be messy; layouts must tolerate non-ideal app media.
  - Flag icons are tracked separately in GitHub issue #32; dark-mode icon color may need explicit assets because Penpot cannot auto-swap colors.

## Components

- Existing components to reuse:
  - `NavBar`
  - `AppBanner`
  - `AppCard`
  - `UpdateCard`
  - `TipCard`
  - `SoftwareFlags`
  - `ImageCarousel`
  - `CustomButton`
- New/changed components:
  - Dark-mode token set.
  - Update-status card variants.
  - Capability-conditional storage usage summary with segmented bar and tooltip.
  - Batch operation toolbar for update/remove selected.
  - Operation confirmation modal.
  - Operation progress/log dialog.
  - App action button group with states: install, open, remove, update, official website, download page.
- Variants and states:
  - App cards: normal, hover, installed, upgradable, selected, disabled.
  - Update cards:
    - Checking updates.
    - No updates.
    - Software updates available.
    - System updates available.
    - Security updates available.
    - Stale update state.
    - Update failed.
    - Update complete.
    - Manual action required.
  - Software flags:
    - 非官方软件包
    - 可用性未验证
    - 已验证可用性
    - 非原生应用程序 / 非原生软件
    - Windows® 应用程序
    - 遥测与跟踪功能
    - 服务可能受限
    - 官方提供支持
- Token/component ownership:
  - Color, spacing, radius, typography, and button sizes should move into shared tokens before broad visual implementation.
  - Do not create a second parallel component system; extend current Vue components first.

## Accessibility

- Target standard:
  - Aim for WCAG AA contrast for primary text and interactive controls.
- Keyboard/focus behavior:
  - Navigation, search, app cards, checkboxes, and action buttons must be keyboard reachable.
  - Focus states must be visible in both appearances, including the green navigation bar.
- Contrast/readability:
  - Text over images requires an overlay or shadow.
  - Do not rely on source images being readable or clean.
  - Links should underline or otherwise become clearly identifiable on hover.
- Screen-reader semantics:
  - Status cards should expose state, counts, and primary action.
  - Flags should be text-backed; icons are not sufficient.
  - Progress bars need accessible labels and values when known.
- Reduced motion and sensory considerations:
  - Hover animations and loading bars should respect reduced-motion preferences.
  - Avoid flashing or rapid color cycling.

## Responsive behavior

- Supported breakpoints/devices:
  - Primary target is desktop Tauri.
  - Support windows down to 360 CSS pixels, including the reduced viewport caused by desktop scaling or browser zoom. Verify 1150px, 1000px, 960px, 760px, 640px, 480px, and 360px widths.
- Layout adaptations:
  - Above 60rem, the homepage banner and update card share a grid row and stretch to the same content-driven height, with a 200px minimum. Banner slides accommodate wrapped titles and subtitles; carousel controls must not cover the text.
  - At 60rem and below, stack the banner, update card, app collections, and guides in that order. App tiles use as many columns as fit with a 16rem minimum, falling back to one column at narrow widths.
  - At the same breakpoint, navigation uses two 42px rows: horizontally scrollable routes, then search and settings. All page and anchor offsets follow the shared navigation-height token. Avoid document-wide horizontal scrolling.
  - Use fluid headings and spacing while keeping body copy legible. Long localized text, errors, and unbroken identifiers wrap without hiding the update action.
  - Prefer proportional grid columns over fixed right rail where possible.
  - App detail should collapse hero/actions and screenshots/metadata predictably if the window narrows.
  - Update list should keep per-row actions reachable at smaller widths.
- Touch/hover differences:
  - Hover-only affordances must have click/tap equivalents.
  - Guide-card hover animation must not hide essential content.

## Interaction states

- Loading:
  - Checking updates: elapsed time and progress indicator if available; show cancellation only when the backend supports it.
  - Running operation: amo request progress and the matching final result.
  - Catalog/network fetch: skeletons or placeholders.
- Empty:
  - No updates: show last check time and `查找更新`.
  - Empty search/category: explain no matching app and offer clear navigation back.
- Error:
  - Update failed: show a concise reason when known.
  - Network, permission, package-manager-busy, unsupported capability, D-Bus connection failure, and package execution failure should map to distinct UI states.
  - Manual terminal action should be explicit when GUI cannot safely continue.
- Success:
  - Update complete: show completion time and acknowledgement.
  - Install/remove/update completion should refresh package state.
- Disabled:
  - Disable actions while another package-changing operation is active.
  - Disable `更新选中` / `卸载选中` until at least one eligible package is selected.
- Offline/slow network:
  - ASMR catalog fetch/search and update checks should distinguish network failure from no updates.
  - Service-limited flags may explain regional/network availability constraints for specific apps.

## Content voice

- Tone:
  - Friendly Chinese copy is encouraged, but should not obscure operational meaning.
  - Example status headings from issue #33: `一切如常！`, `醒醒，有软件更新！`, `有可用的安全补丁！`, `好耶，有系统更新！`, `更新失败了...`, `需要手动操作`.
- Terminology:
  - Use `软件更新` for app/package updates surfaced as software updates.
  - Use `系统更新` when the update is system-level.
  - Use `安全更新` only when TUM/security data confirms security classification.
  - Use `可用性`/`支持`/`来源` consistently in flags and metadata.
- Microcopy rules:
  - Always pair playful headings with concrete counts or reasons.
  - On the homepage, ordinary updates cycle through `醒醒，有软件更新！`, `看看我呗！`, and `瞅瞅我呗！` every 8 seconds. Keep counts and classification visible throughout; confirmed security updates pin `有可用的安全补丁！`. Loading, checking, errors, and operation results retain their status headings. Restart the cycle when ordinary-update reminders resume.
  - Do not say there are zero security updates when security classification is unavailable.
  - Fuzzy dates:
    - Less than 10 days: show day count, e.g. `3 天前`.
    - 10 days or more: show date.
    - If the year is the current year, omit the year.

## Implementation constraints

- Framework/styling system:
  - Frontend: Vue 3, Vite, TypeScript, vue-router, vue-i18n.
  - App shell: Tauri 2.
  - Styling is currently plain Vue/CSS; token work should extend `src/assets/styles/variables.css`.
  - Frontend development should run against a deterministic stub package-manager backend outside Tauri, while real package operations remain behind the Tauri `pm_*` command surface.
- Design-token constraints:
  - Keep light and dark values in the shared theme tokens for surfaces, text, borders, focus, warning, danger, success, info, and accent. Do not persist an application theme override for the system-following mode.
  - On Linux, WebKitGTK observes GTK theme/prefer-dark settings, which KDE's GTK integration publishes. See [WebKit's appearance implementation](https://github.com/WebKit/WebKit/blob/5220e80b97a253c60ed899361654142ab5021998/Source/WebKit/UIProcess/gtk/SystemSettingsManagerProxyGtk.cpp#L49) and [KDE's GTK preference integration](https://github.com/KDE/kde-gtk-config/blob/16f4a6603db9775ee16aacbcfab49a7dafe6e281/kded/gtkconfig.cpp#L234).
- Performance constraints:
  - Avoid loading all heavy screenshots/media before the detail page needs them.
  - Search and update checks should provide responsive loading states.
- Compatibility constraints:
  - Package management uses the system D-Bus service `io.aosc.Amo`, object `/io/aosc/Amo`, interface `io.aosc.Amo1` through the Tauri `pm_*` surface.
  - ASMR owns discovery, categories, recommendations, media, and external/manual entries. Its availability must not depend on amo queries succeeding.
  - Keep package-manager internals outside the GUI: no direct `oma-pm`/`oma-tum` dependencies or CLI fallback.
- Package-management behavior:
  - Use `Search(name)` to obtain an exact catalog package's `Avail`, `Installed`, or `Upgrade` state. Candidate versions do not prove installation; `GetDescription` is plain text.
  - Use `UpdatesList` for the update plan and TUM data. Deduplicate security package matches, including cumulative topics. Empty or unusable TUM data means classification is unknown.
  - Use `GetTransaction` to show all affected installations, upgrades, removals, download size, and disk delta before confirmation.
  - Submit the confirmed selection to `ApplyChanges`. Its boolean argument means full upgrade; selected updates use the install list with that flag false.
  - Subscribe to progress and results before starting a request. Keep the returned u64 ID as a decimal string across the frontend boundary.
  - Treat only a matching `ResultReport` as terminal success/failure. Method returns and progress completion markers do not establish success.
  - Keep mutation controls busy while an operation is running; refresh package state after the terminal result. Surface daemon, authorization, and observation failures.
  - The operation dialog reads status and logs retained by the Rust adapter. These records belong to the current aoska process; amo 0.6.1 has no historical operation query.
- Current amo 0.6.1 limits:
  - No full installed-package inventory, storage summary, cancellation, or historical operation API. Full inventory remains disabled; aoska provides a separate catalog-bound installed list. Desktop launching is a user-session integration independent of amo.
  - Installed catalog apps can be updated or removed from details or the catalog-installed list. Show an open action only when a registered visible Desktop Entry exists; unknown sizes are not zero.
  - `Search("")` is not an inventory API. Do not replace the missing installed list with an incomplete search result or CLI query.
  - Most progress events have no request ID; the matching result signal determines completion.
  - User-visible package configuration prompts use amo's debconf path and require a desktop helper.
- Test/screenshot expectations:
  - Theme changes should include light/dark screenshots and a running-window light → dark → light check without reloading. Check home, app detail, update/uninstall and operation states.
  - Verify text readability over non-ideal screenshots.
  - Verify keyboard navigation for update selection and action buttons.

## Open questions

- [ ] What is the canonical ASMR catalog schema for app source labels such as `官方安装包`, `官方下载页面`, `Flathub`, `安同 OS 软件仓库`, and `Snapcraft`?
- [ ] Which source types are installable directly by aoska, and which require a `下载页面` or manual operation?
- [x] Maintained ASMR applications are manageable; generated package entries belong to the read-only system software group. TUM and security classification remain independent of this boundary.
- [ ] When will amo expose complete installed-package inventory and storage statistics, and how will estimated values be identified?
- [ ] What are the final icon assets for dark mode flags and toolbar controls?
- [x] Repository applications with maintained metadata can be removed regardless of which client installed them. System package entries remain read-only.
- [ ] What is the minimum supported window size?
- [ ] Should `搜索结果` be a real route distinct from category/view-all, or a state of the current listing page?
