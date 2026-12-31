# Learner Companion

Study in T3. A saved exchange updates one local Markdown note per concept. The tutor records each takeaway, open issue and related concept explicitly. Open **Discussion history** to see the exchanges and write personal annotations under **My notes**. No general chat collection or automatic grading occurs.

## Desktop access

Use Obsidian's **Open folder as vault** with the Learner directory printed by the installer. In the macOS folder picker, press ⌘⇧G to paste the full path. The vault works in restricted mode with native Graph view, search, links and math. The installed plugin is optional. To opt in, review and enable **Learner Companion** under Community plugins in this vault. Open **Learner Companion → Open study map** from the command palette or use the network ribbon icon. **Open recommended note** follows the current T3 suggestion.

Drag the graph background to pan, drag nodes to arrange them, scroll to zoom, and use Home to fit. Arrows explore, Shift with arrows pans and Enter opens the selected note. The companion map shows study concepts and their links. The native graph also includes personal notes. Revisit denotes an open observation, Due denotes discussion recall and Open denotes a pending prompt. Unit checks, levels and repair are broader course evidence. A discussion alone earns no level.

## Installation and privacy

After the [project setup](ARCHITECTURE.md), run from the root with the study server stopped for an upgrade.

```sh
npm --prefix plugins/research-learning run build
npm --prefix plugins/research-learning run -s obsidian -- --upgrade
```

This installs files only and opts this dedicated profile into local sync. It never starts a desktop process, enables a community plugin or modifies another vault. The study client works offline. The optional app launcher watches for changes and obtains a public snapshot over its local connection. The vault is inside the ignored private profile. Avoid publishing it, moving it to a cloud folder or committing it. Store the entire stopped profile together with its ownership ledger for backups.

- Notes contain local discussion including submitted code, questions, hints and answers. Imported turns, raw editor drafts, exam questions, grades on individual attempts and credentials are excluded. Never put secrets in answers.
- Write outside the generated region. A changed region or deleted or moved file yields a conflict. Restore the original generated block from backup after copying your edits to My notes. A normal study read retries sync. Erasing a subject or profile while sync is enabled clears unchanged generated blocks on the next successful sync. Personal annotations, edited copies, note titles, history caches, editor files and backups remain. Manage these separately.
- During an independent check the map hides. Previously exported files remain readable. Close study materials for closed-book work. The plugin cannot enforce closed-book conditions across apps.
- Pause with `npm --prefix plugins/research-learning run -s study -- --no-vault </dev/null`. Existing Markdown remains. Enable with `--vault`. Only after intentionally restoring an older journal, use `--restore-vault` on a read to acknowledge the lower revision. Check for sync errors before resuming.
- Desktop testing encountered runaway memory in a separate Obsidian graphics process on macOS. The cause within the desktop stack is unresolved. Do not repeat the automated desktop launch, rendering overrides or screenshot retries. Use `npm --prefix plugins/research-learning run test:obsidian` after building. The contract test uses synthetic data with no desktop application.

## Updates and conflicts

The map refreshes when opened and checks the current index again before opening a note. Changes that leave visible study data unchanged keep the same graph and controls. The same concept title can appear under different subjects. The map labels both when they overlap.

If an existing file has the same name as a new note, Learner preserves that file and omits it from links and recommendations. Ask T3 to check sync conflicts. For a new name collision, move your unrelated file to another name before the next sync. For a previously synced note that you moved, restore it to its original path. Never overwrite a changed personal file to resolve a conflict.

For maintainers, `npm --prefix plugins/research-learning run package` on a clean checkout builds separate LearnHarness and Learner Companion ZIPs with hashes in the local release manifest. The Obsidian archive contains the plugin files and license only. No vault, profile, editor or account configuration is included. The linked vault still needs a study client to publish updates.

## Reading a concept

Start at the top of the note for the concept, intuition and worked example. Try the recall prompts with the example covered. Follow Related concepts to review a prerequisite. The personal takeaway, open issues, resolved issues and current question come after the reference when available. Expand Discussion history for your exact reasoning and the tutor's comments. Keep annotations below **My notes**. T3 can revise the reading if a step is missing or incorrect.

The first nine numbered ML topics use a shared teaching example with two observations and then a third. The numbers can differ from the original exercise in the history. For other material the tutor saves a complete reading after covering the idea. A discussion without one retains its summary. The notebook does not grade recall or independently observe anyone reading a file. Imported readings are labeled in Learner and stay out of vault sync.

A skipped prompt that was alone on its page gets a closed notice. Older numbered pages that have merged point to the current reading. These updates apply only to unmodified generated regions, preserving paths, bookmarks and personal annotations. They can still appear in the native file list. Learner's map lists active concepts only. When downgrading, restore the matching pre-upgrade profile backup. Older builds cannot validate new reference fields.
