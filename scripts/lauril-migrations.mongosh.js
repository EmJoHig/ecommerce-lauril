/* global Mongo, print, quit, EJSON */
const original = { name: "cart_items_cart_id_variant_id_key", key: { cart_id: 1, variant_id: 1 } };
const composed = { name: "cart_items_cart_id_variant_id_combo_key_key", key: { cart_id: 1, variant_id: 1, combo_key: 1 } };
const promotions = { name: "promotions_is_active_starts_at_ends_at_idx", key: { is_active: 1, starts_at: 1, ends_at: 1 } };
const databaseName = "lauril_ecommerce";
const concern = { w: "majority" };
const version = ["base", "promotions", "combos"];

function requireCondition(condition, message) {
  if (!condition) {
    print("LAURIL " + message);
    quit(1);
  }
}

const sameKey = (left, right) => JSON.stringify(Object.entries(left)) === JSON.stringify(Object.entries(right));
const indexOptions = ["v", "name", "key", "ns", "unique"];

function findIndex(rows, definition, unique) {
  const candidates = rows.filter(i => i.name === definition.name || sameKey(i.key, definition.key));
  requireCondition(candidates.length <= 1 &&
    candidates.every(i => i.name === definition.name && sameKey(i.key, definition.key) &&
      (i.unique === true) === unique && Object.keys(i).every(k => indexOptions.includes(k))),
  "Índice inesperado: " + definition.name + ".");
  return candidates.length === 1;
}

async function listIndexes(database, collection, optional = false) {
  try {
    const result = await database.runCommand({ listIndexes: collection, cursor: {} });
    const rows = result.cursor.firstBatch;
    requireCondition(Array.isArray(rows) && String(result.cursor.id) === "0", "Lista de índices incompleta.");
    return rows;
  } catch (error) {
    if (optional && error.code === 26) return [];
    throw error;
  }
}

function unaffected(rows, excluded) {
  return EJSON.stringify(rows.filter(i => !excluded.includes(i.name))
    .sort((a, b) => a.name.localeCompare(b.name)));
}

async function checkPrivileges(database, createPromotion, replaceCart) {
  const result = await database.runCommand({ connectionStatus: 1, showPrivileges: true });
  const privileges = result.authInfo?.authenticatedUserPrivileges ?? [];
  const allowed = {
    "": ["listCollections", "listIndexes"],
    cart_items: ["find", "listIndexes", "createIndex", "dropIndex"],
    promotions: ["listIndexes", "createIndex", "createCollection"],
    products: ["find"],
  };
  requireCondition(result.authInfo?.authenticatedUsers?.length === 1 && privileges.length > 0 &&
    privileges.every(p => p.resource?.db === databaseName &&
      Array.isArray(allowed[p.resource.collection]) &&
      p.actions.every(a => allowed[p.resource.collection].includes(a))),
  "La identidad de migración tiene privilegios fuera de la base o las colecciones autorizadas.");
  const permits = (collection, action) => privileges.some(p =>
    (p.resource.collection === collection || p.resource.collection === "") && p.actions.includes(action));
  requireCondition(!createPromotion || permits("promotions", "createIndex"),
    "Falta permiso createIndex para promotions.");
  requireCondition(!replaceCart || ["createIndex", "dropIndex"].every(a => permits("cart_items", a)),
    "Faltan permisos de índice para cart_items.");
}

async function createIndex(database, collection, definition, unique) {
  const result = await database.runCommand({
    createIndexes: collection,
    indexes: [{ ...definition, ...(unique ? { unique: true } : {}) }],
    writeConcern: concern,
  });
  requireCondition(result.ok === 1 && !result.writeConcernError, "No se acreditó la creación de " + definition.name + ".");
}

function diagnostic(error) {
  // El mensaje original puede contener datos de la conexión. Solo se usan patrones conocidos.
  const message = String(error?.message ?? "").replace(/mongodb(?:\+srv)?:\/\/\S+/gi, "");
  if (error?.code === 18 || /authentication failed|bad auth|auth failed/i.test(message))
    return "Atlas rechazó la autenticación. Revisá usuario, contraseña y authSource de esta identidad.";
  if (error?.code === 13 || /not authorized|unauthorized|not permitted/i.test(message))
    return "Atlas rechazó la operación por permisos. Revisá el rol de esta identidad en la base indicada.";
  if (/IP access list|IP allowlist|not whitelisted/i.test(message))
    return "Atlas indica un bloqueo por lista de acceso IP.";
  if (/ENOTFOUND|querySrv|EAI_AGAIN/i.test(message)) return "Falló la resolución DNS del destino Atlas.";
  if (/TLS handshake|SSL handshake|certificate verify|certificate has expired/i.test(message)) return "Falló la negociación TLS con Atlas.";
  if (/timed out|timeout|ECONNREFUSED/i.test(message)) return "La conexión con Atlas no respondió a tiempo o fue rechazada.";
  if (error?.code === 8000) return "Atlas no distinguió la causa (8000). Revisá el evento de Atlas de este intento para esta identidad.";
  return "";
}

async function migrate() {
  const operation = process.env.LAURIL_MIGRATION;
  const from = version.indexOf(process.env.LAURIL_SCHEMA_FROM);
  const to = version.indexOf(process.env.LAURIL_SCHEMA_TO);
  requireCondition(from >= 0 && to >= 0 && ["plan", "recover", "authorize", "apply", "verify"].includes(operation),
    "Modo o versión de migración inválidos.");

  const desired = to === 2 ? composed : original;
  const retired = to === 2 ? original : composed;
  const identity = ["authorize", "apply"].includes(operation) ? "DDL" : "runtime";
  let step = "conectar con Atlas";
  try {
    const database = new Mongo(process.env.MONGODB_URI).getDB(databaseName);
    step = "leer índices de cart_items";
    const before = await listIndexes(database, "cart_items");
    const keep = findIndex(before, desired, true);
    const remove = findIndex(before, retired, true);
    requireCondition(keep || remove, "CartItem no tiene ninguno de los dos índices reconocidos.");
    if (operation === "plan") {
      const sourceIsDesired = (from === 2) === (to === 2);
      requireCondition(sourceIsDesired ? keep && !remove : remove && !keep,
        "El índice activo no coincide con el esquema de origen.");
    }
    step = "leer índices de promotions";
    const priorPromotions = await listIndexes(database, "promotions", true);
    const createPromotion = to >= 1 && !findIndex(priorPromotions, promotions, false);
    const replaceCart = !keep || remove;

    requireCondition(operation !== "apply" || from !== to || (!createPromotion && !replaceCart),
      "Hay diferencias de índices con el mismo esquema operativo. No se aplicará DDL.");

    if (operation === "verify") {
      requireCondition(!createPromotion && !replaceCart, "El esquema activo no coincide con el release.");
      print("LAURIL Esquema compatible.");
      return;
    }

    if (to !== 2 && (from === 2 || remove)) {
      step = "comprobar que el código anterior puede leer el catálogo";
      const combo = await database.products.findOne({ is_perfumina_diffuser_combo: true }, { _id: 1 });
      requireCondition(!combo, "Ya existe un combo en catálogo. Recuperar con una versión compatible sin borrar productos ni pedidos.");
    }
    if (replaceCart) {
      step = "comprobar carritos compatibles";
      const comboLine = await database.cart_items.findOne({ combo_key: { $ne: null } }, { _id: 1 });
      requireCondition(!comboLine, "Hay líneas con combo_key. Mantener los carritos y resolver la compatibilidad antes de cambiar el índice.");
      if (to === 2 && from !== 2) {
        const active = await database.products.findOne({ is_perfumina_diffuser_combo: true, status: "ACTIVE" }, { _id: 1 });
        requireCondition(!active, "Hay un combo publicado antes de la migración.");
      }
    }
    if (operation === "authorize" || operation === "apply") {
      step = "verificar los permisos de la identidad de migración";
      await checkPrivileges(database, createPromotion, replaceCart);
    }
    if (operation !== "apply") {
      print("LAURIL " + (replaceCart ? "DDL pendiente." : createPromotion ? "DDL aditivo pendiente." : "Sin DDL pendiente."));
      return;
    }

    if (createPromotion) {
      step = "crear y verificar el índice de promociones";
      await createIndex(database, "promotions", promotions, false);
      const after = await listIndexes(database, "promotions");
      requireCondition(findIndex(after, promotions, false) &&
        unaffected(after.filter(i => i.name !== "_id_"), [promotions.name]) ===
        unaffected(priorPromotions.filter(i => i.name !== "_id_"), [promotions.name]),
      "No se confirmó el índice de promociones o cambió otro índice.");
    }
    if (replaceCart) {
      const excluded = [original.name, composed.name];
      if (!keep) {
        step = "crear el índice único de reemplazo";
        await createIndex(database, "cart_items", desired, true);
      }
      step = "verificar el reemplazo antes de retirar el índice anterior";
      const intermediate = await listIndexes(database, "cart_items");
      requireCondition(findIndex(intermediate, desired, true) &&
        unaffected(intermediate, excluded) === unaffected(before, excluded),
      "No se acreditó el reemplazo o cambió otro índice de cart_items.");
      if (findIndex(intermediate, retired, true)) {
        step = "retirar únicamente el índice anterior";
        const result = await database.runCommand({ dropIndexes: "cart_items", index: retired.name, writeConcern: concern });
        requireCondition(result.ok === 1 && !result.writeConcernError, "No se acreditó el retiro del índice.");
      }
      step = "verificar el estado final de cart_items";
      const after = await listIndexes(database, "cart_items");
      requireCondition(findIndex(after, desired, true) && !findIndex(after, retired, true) &&
        unaffected(after, excluded) === unaffected(before, excluded), "Estado final del índice inesperado.");
    }
    print("LAURIL Migraciones verificadas.");
  } catch (error) {
    const code = Number.isInteger(error.code) ? " Código MongoDB: " + error.code + "." : "";
    const detail = diagnostic(error);
    print("LAURIL No se pudo " + step + " con la identidad " + identity + " (" + operation + ")." + code + (detail ? " " + detail : ""));
    quit(1);
  }
}

migrate();
