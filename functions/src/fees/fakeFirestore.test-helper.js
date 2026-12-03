// A minimal in-memory stand-in for the Admin SDK calls the fee triggers make:
// doc/collection refs, get(), orderBy().get(), where().get(), batch() and runTransaction().
// Records every write so tests can pin exactly what would be stored.
function fakeFirestore(docs = {}) {
  const store = new Map(Object.entries(docs));
  const writes = [];
  const snap = (path) => ({exists: store.has(path), id: path.split("/").pop(), data: () => store.get(path), ref: docRef(path)});
  const query = (path, filters = []) => ({
    where: (field, op, value) => query(path, [...filters, [field, value]]),
    orderBy: () => query(path, filters),
    get: async () => {
      const prefix = `${path}/`;
      const found = [...store.keys()]
          .filter((k) => k.startsWith(prefix) && !k.slice(prefix.length).includes("/"))
          .filter((k) => filters.every(([f, v]) => store.get(k)[f] === v))
          .map(snap);
      return {docs: found, size: found.length, empty: found.length === 0};
    },
  });
  function docRef(path) {
    return {path, id: path.split("/").pop(), collection: (c) => collRef(`${path}/${c}`), get: async () => snap(path)};
  }
  function collRef(path) {
    return {...query(path), doc: (id) => docRef(`${path}/${id}`)};
  }
  const apply = (kind, ref, data) => {
    writes.push({kind, path: ref.path, data});
    if (kind === "update") store.set(ref.path, {...store.get(ref.path), ...data});
  };
  return {
    store,
    writes,
    collection: collRef,
    batch: () => {
      const ops = [];
      return {update: (ref, data) => ops.push(["update", ref, data]), commit: async () => ops.forEach((o) => apply(...o))};
    },
    runTransaction: async (fn) => fn({get: (r) => r.get(), update: (ref, data) => apply("update", ref, data)}),
  };
}

module.exports = {fakeFirestore};
