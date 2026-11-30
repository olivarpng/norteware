import { h } from "../../js/shared/dom.js";
import { createProduct, normalizeCatalog, validateCatalog } from "../../js/shared/schema.js";
import { api } from "./api.js";
import { resizeImage } from "./image.js";
import { createStore } from "./store.js";
import { renderEditor } from "./ui/editor.js";

if (window.top !== window.self) {
  document.body.textContent = "Abra o painel diretamente no navegador, não dentro de outra página.";
  throw new Error("Painel bloqueado dentro de moldura");
}

const root = document.querySelector("#app");
const store = createStore({ view: "loading", user: "", catalog: null, sha: null, dirty: false, busy: false, message: "", previews: {} });

const actions = {
  edit: (mutator, options) => update(mutator, options),
  add: () => update((catalog) => catalog.products.push(createProduct(catalog.products)), { render: true }),
  move: (index, step) => update((catalog) => swap(catalog.products, index, index + step), { render: true }),
  remove(index) {
    const { name } = store.get().catalog.products[index];
    if (confirm(`Excluir "${name || "peça sem nome"}"?`)) update((catalog) => catalog.products.splice(index, 1), { render: true });
  },
  async upload(index, file) {
    if (!file) return;
    const { catalog } = store.get();
    const product = catalog.products[index];

    await run("Enviando foto…", async () => {
      const { base64, previewUrl } = await resizeImage(file);
      const { path } = await api.uploadImage(product.name || product.id, base64);
      update((c) => { c.products[index].image = path; });
      store.set({ previews: { ...store.get().previews, [path]: previewUrl } });
      return "Foto enviada. Clique em Salvar para publicar.";
    });
  },
  async save() {
    const { catalog, sha } = store.get();
    const errors = validateCatalog(catalog);
    if (errors.length) return store.set({ message: errors.join(" ") });

    await run("Salvando…", async () => {
      const { sha: newSha } = await api.saveCatalog(catalog, sha);
      store.set({ sha: newSha, dirty: false });
      return "Salvo! O site atualiza em cerca de 1 minuto.";
    });
  },
  logout() {
    window.location.assign("/cdn-cgi/access/logout");
  },
};

function swap(list, from, to) {
  if (to < 0 || to >= list.length) return;
  [list[from], list[to]] = [list[to], list[from]];
}

function update(mutator, { render = false } = {}) {
  const catalog = structuredClone(store.get().catalog);
  mutator(catalog);
  store.set({ catalog, dirty: true, message: "" }, { silent: !render });
  if (!render) syncSaveButton();
}

function syncSaveButton() {
  const { dirty, busy } = store.get();
  root.querySelector("[data-save]")?.toggleAttribute("disabled", !dirty || busy);
}

async function run(busyMessage, task) {
  store.set({ busy: true, message: busyMessage });
  try {
    store.set({ message: await task(), busy: false });
  } catch (error) {
    store.set({ message: error.message, busy: false });
  }
}

async function load() {
  store.set({ view: "loading", message: "" });
  try {
    const { catalog, sha, user } = await api.loadCatalog();
    store.set({ view: "editor", catalog: normalizeCatalog(catalog), sha, user, dirty: false, busy: false, message: "" });
  } catch (error) {
    store.set({ view: "error", message: error.message });
  }
}

function renderStatus({ view, message }) {
  return h("main", { class: "login" },
    h("h1", { class: "topbar__title" }, "Painel Norte"),
    h("p", { class: "status", role: "status" }, view === "loading" ? "Carregando…" : message),
    view === "error" && h("button", { class: "btn btn--primary", type: "button", onClick: load }, "Tentar de novo"));
}

store.subscribe((state) => root.replaceChildren(state.view === "editor" ? renderEditor(state, actions) : renderStatus(state)));

window.addEventListener("beforeunload", (event) => {
  if (store.get().dirty) event.preventDefault();
});

load();
