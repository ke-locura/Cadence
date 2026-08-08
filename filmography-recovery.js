import { d as derived, m as head, p as ensure_array_like, x as escape_html, y as attr } from "../../../chunks/internal2.js";
import { t as Button } from "../../../chunks/Button.js";
import { n as AppShell, t as Sidebar } from "../../../chunks/Sidebar.js";
import { s as projectOpenRoute } from "../../../chunks/routes.js";
import { f as runtimeLabel } from "../../../chunks/types.js";
import { c as FILMOGRAPHY_KINDS, d as filmographyYear, f as manualFilmographyInputSchema, l as FILMOGRAPHY_KIND_LABELS, m as writingDurationLabel } from "../../../chunks/notes.js";
import { n as listFilmography, t as addManualEntry } from "../../../chunks/db.js";
import { n as storageFailureMessage, t as logInternalError } from "../../../chunks/logging2.js";
import { n as Card, t as Input } from "../../../chunks/Input.js";
import { t as Dialog } from "../../../chunks/Dialog.js";
import { t as StagePill } from "../../../chunks/StagePill.js";
import { t as Topbar } from "../../../chunks/Topbar.js";
//#region src/lib/components/journey/FilmographyCard.svelte
function FilmographyCard($$renderer, $$props) {
	$$renderer.component(($$renderer) => {
		/** Where the entry opens. Null for work written outside Cadence. */
		let { entry, href } = $$props;
		/**
		* Only facts that exist. A card printing an empty Runtime row for a manual
		* entry is advertising what the writer failed to supply.
		*/
		const facts = derived(() => [
			entry.runtime !== null ? {
				label: "Runtime",
				value: runtimeLabel(entry.runtime)
			} : null,
			entry.pages !== null ? {
				label: "Pages",
				value: `${entry.pages}`
			} : null,
			entry.revisionCount !== null ? {
				label: "Revisions",
				value: `${entry.revisionCount}`
			} : null,
			writingDurationLabel(entry.writingDuration) ? {
				label: "At the desk",
				value: writingDurationLabel(entry.writingDuration)
			} : null
		].filter((fact) => fact !== null));
		const year = derived(() => filmographyYear(entry));
		Card($$renderer, {
			children: ($$renderer) => {
				$$renderer.push(`<article class="film svelte-1m9xq4t" data-testid="filmography-card"><header class="film__head"><h3 class="film__title svelte-1m9xq4t">`);
				if (href) {
					$$renderer.push("<!--[0-->");
					$$renderer.push(`<a class="film__open svelte-1m9xq4t"${attr("href", href)}>${escape_html(entry.title)}</a>`);
				} else {
					$$renderer.push("<!--[-1-->");
					$$renderer.push(`${escape_html(entry.title)}`);
				}
				$$renderer.push(`<!--]--></h3> <p class="film__line svelte-1m9xq4t">${escape_html([
					FILMOGRAPHY_KIND_LABELS[entry.kind],
					entry.genre,
					year()
				].filter(Boolean).join(" · "))}</p></header> <div class="film__badges svelte-1m9xq4t">`);
				if (entry.stage) {
					$$renderer.push("<!--[0-->");
					StagePill($$renderer, { stage: entry.stage });
				} else $$renderer.push("<!--[-1-->");
				$$renderer.push(`<!--]--> `);
				if (entry.isManual) {
					$$renderer.push("<!--[0-->");
					$$renderer.push(`<span class="film__external svelte-1m9xq4t">Written elsewhere</span>`);
				} else $$renderer.push("<!--[-1-->");
				$$renderer.push(`<!--]--></div> `);
				if (facts().length > 0) {
					$$renderer.push("<!--[0-->");
					$$renderer.push(`<dl class="film__facts svelte-1m9xq4t"><!--[-->`);
					const each_array = ensure_array_like(facts());
					for (let $$index = 0, $$length = each_array.length; $$index < $$length; $$index++) {
						let fact = each_array[$$index];
						$$renderer.push(`<div class="film__fact svelte-1m9xq4t"><dt class="svelte-1m9xq4t">${escape_html(fact.label)}</dt> <dd class="svelte-1m9xq4t">${escape_html(fact.value)}</dd></div>`);
					}
					$$renderer.push(`<!--]--></dl>`);
				} else $$renderer.push("<!--[-1-->");
				$$renderer.push(`<!--]--></article>`);
			},
			$$slots: { default: true }
		});
	});
}
//#endregion
//#region src/routes/filmography/+page.svelte
function _page($$renderer, $$props) {
	$$renderer.component(($$renderer) => {
		let entries = [];
		let status = "loading";
		let errorMessage = "";
		let addOpen = false;
		let manualTitle = "";
		let manualYear = "";
		let manualKind = "screenplay";
		let formError = "";
		async function load() {
			status = "loading";
			try {
				entries = await listFilmography();
				status = "ready";
			} catch (error) {
				logInternalError("filmography", error);
				errorMessage = storageFailureMessage(error, "Your filmography could not be opened.");
				status = "error";
			}
		}
		function closeAdd() {
			addOpen = false;
			manualTitle = "";
			manualYear = "";
			manualKind = "screenplay";
			formError = "";
		}
		async function submitManual() {
			const trimmedYear = manualYear.trim();
			const parsed = manualFilmographyInputSchema.safeParse({
				title: manualTitle,
				year: trimmedYear.length === 0 ? null : Number(trimmedYear),
				kind: manualKind
			});
			if (!parsed.success) {
				formError = parsed.error.issues[0]?.message ?? "Check the details and try again.";
				return;
			}
			try {
				await addManualEntry(parsed.data);
				closeAdd();
				await load();
			} catch (error) {
				logInternalError("filmography", error);
				formError = storageFailureMessage(error, "That entry could not be saved.");
			}
		}
		let $$settled = true;
		let $$inner_renderer;
		function $$render_inner($$renderer) {
			head("1vwwp3n", $$renderer, ($$renderer) => {
				$$renderer.title(($$renderer) => {
					$$renderer.push(`<title>Filmography · Cadence</title>`);
				});
			});
			{
				function sidebar($$renderer, { close }) {
					Sidebar($$renderer, { onNavigate: close });
				}
				function children($$renderer, { openMenu }) {
					Topbar($$renderer, {
						title: "Filmography",
						onMenu: openMenu
					});
					$$renderer.push(`<!----> <div class="filmography svelte-1vwwp3n"><header class="filmography__head svelte-1vwwp3n"><div><h1 class="filmography__title svelte-1vwwp3n">Filmography</h1> <p class="filmography__lede svelte-1vwwp3n">Work you have finished, in Cadence and before it.</p></div> `);
					Button($$renderer, {
						variant: "secondary",
						onclick: () => addOpen = true,
						children: ($$renderer) => {
							$$renderer.push(`<!---->Add earlier work`);
						},
						$$slots: { default: true }
					});
					$$renderer.push(`<!----></header> `);
					if (status === "loading") {
						$$renderer.push("<!--[0-->");
						$$renderer.push(`<p class="filmography__note svelte-1vwwp3n">Opening your filmography.</p>`);
					} else if (status === "error") {
						$$renderer.push("<!--[1-->");
						$$renderer.push(`<p class="filmography__note filmography__note--error svelte-1vwwp3n">${escape_html(errorMessage)}</p>`);
					} else if (entries.length === 0) {
						$$renderer.push("<!--[2-->");
						$$renderer.push(`<p class="filmography__note svelte-1vwwp3n">Nothing here yet. A screenplay joins this shelf when you mark it complete, and work you
					wrote elsewhere can be added by hand.</p>`);
					} else {
						$$renderer.push("<!--[-1-->");
						$$renderer.push(`<ul class="filmography__grid svelte-1vwwp3n"><!--[-->`);
						const each_array = ensure_array_like(entries);
						for (let $$index = 0, $$length = each_array.length; $$index < $$length; $$index++) {
							let entry = each_array[$$index];
							$$renderer.push(`<li>`);
							FilmographyCard($$renderer, {
								entry,
								href: entry.projectId ? projectOpenRoute(entry.projectId) : null
							});
							$$renderer.push(`<!----></li>`);
						}
						$$renderer.push(`<!--]--></ul>`);
					}
					$$renderer.push(`<!--]--></div>`);
				}
				AppShell($$renderer, {
					sidebar,
					children,
					$$slots: {
						sidebar: true,
						default: true
					}
				});
			}
			$$renderer.push(`<!----> `);
			if (addOpen) {
				$$renderer.push("<!--[0-->");
				{
					function footer($$renderer) {
						Button($$renderer, {
							variant: "ghost",
							onclick: closeAdd,
							children: ($$renderer) => {
								$$renderer.push(`<!---->Cancel`);
							},
							$$slots: { default: true }
						});
						$$renderer.push(`<!----> `);
						Button($$renderer, {
							variant: "primary",
							onclick: submitManual,
							children: ($$renderer) => {
								$$renderer.push(`<!---->Add`);
							},
							$$slots: { default: true }
						});
						$$renderer.push(`<!---->`);
					}
					Dialog($$renderer, {
						title: "Add earlier work",
						description: "For screenplays written before Cadence, or elsewhere.",
						onclose: closeAdd,
						footer,
						children: ($$renderer) => {
							$$renderer.push(`<div class="manual svelte-1vwwp3n">`);
							Input($$renderer, {
								label: "Title",
								maxlength: 160,
								"data-dialog-initial-focus": true,
								get value() {
									return manualTitle;
								},
								set value($$value) {
									manualTitle = $$value;
									$$settled = false;
								}
							});
							$$renderer.push(`<!----> `);
							Input($$renderer, {
								label: "Year",
								inputmode: "numeric",
								placeholder: "2019",
								get value() {
									return manualYear;
								},
								set value($$value) {
									manualYear = $$value;
									$$settled = false;
								}
							});
							$$renderer.push(`<!----> <fieldset class="manual__kinds"><legend class="manual__legend svelte-1vwwp3n">Type</legend> <div class="manual__options svelte-1vwwp3n"><!--[-->`);
							const each_array_1 = ensure_array_like(FILMOGRAPHY_KINDS);
							for (let $$index_1 = 0, $$length = each_array_1.length; $$index_1 < $$length; $$index_1++) {
								let kind = each_array_1[$$index_1];
								$$renderer.push(`<label class="manual__option svelte-1vwwp3n"><input type="radio" name="filmography-kind"${attr("value", kind)}${attr("checked", manualKind === kind, true)}/> <span>${escape_html(FILMOGRAPHY_KIND_LABELS[kind])}</span></label>`);
							}
							$$renderer.push(`<!--]--></div></fieldset> `);
							if (formError) {
								$$renderer.push("<!--[0-->");
								$$renderer.push(`<p class="manual__error svelte-1vwwp3n" role="alert">${escape_html(formError)}</p>`);
							} else $$renderer.push("<!--[-1-->");
							$$renderer.push(`<!--]--></div>`);
						},
						$$slots: {
							footer: true,
							default: true
						}
					});
				}
			} else $$renderer.push("<!--[-1-->");
			$$renderer.push(`<!--]-->`);
		}
		do {
			$$settled = true;
			$$inner_renderer = $$renderer.copy();
			$$render_inner($$inner_renderer);
		} while (!$$settled);
		$$renderer.subsume($$inner_renderer);
	});
}
//#endregion
export { _page as default };
