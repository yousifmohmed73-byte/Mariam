
export function mountCatalogUI({ api, container, onCatalogChange }) {
  if (!container || typeof api !== "function") {
    throw new Error("بيانات تشغيل لوحة الكتالوج غير مكتملة.");
  }

  let currentKind = "packages";
  let items = [];
  let editingIndex = -1;
  let busy = false;

  // تنسيق لوحة الإدارة دون تعديل تصميم الموقع الأساسي
  if (!document.getElementById("catalog-ui-styles")) {
    const style = document.createElement("style");
    style.id = "catalog-ui-styles";
    style.textContent = `
      .catalogHeader{margin-bottom:18px}
      .catalogHeader h2{margin-bottom:5px}
      .catalogTabs,.catalogToolbar,.catalogItemActions,
      .catalogEditorActions{display:flex;gap:10px;flex-wrap:wrap;align-items:center}
      .catalogTabs{margin:16px 0}
      .catalogToolbar{justify-content:space-between;background:#17140f;
        border:1px solid #57472b;border-radius:14px;padding:14px;margin-bottom:14px}
      .catalogCount{color:#e8d19b;font-weight:700}
      .catalogList{display:grid;gap:12px}
      .catalogItem{display:flex;justify-content:space-between;align-items:center;
        gap:12px;flex-wrap:wrap;background:linear-gradient(145deg,#1b1915,#111);
        border:1px solid #57472b;border-radius:14px;padding:16px}
      .catalogItem h3{margin:0 0 7px;color:#f2d99b;font-size:17px}
      .catalogItemMeta{color:#bbb;font-size:13px}
      .catalogItemActions{margin-right:auto}
      .catalogEmpty,.catalogLoading{padding:25px;text-align:center;
        color:#bbb;background:#17140f;border:1px dashed #57472b;border-radius:14px}
      .catalogEditor{position:relative;margin:18px 0;padding:14px;
        background:#211b11;border:1px solid #b58b43;border-radius:16px}
      .catalogEditorPanel h3{color:#f2d99b;margin:0 0 15px}
      .catalogField{display:block;flex:1;min-width:0;margin-bottom:10px}
      .catalogField span{display:block;color:#e8d19b;font-size:13px;margin-bottom:5px}
      .catalogField .field{margin:0}
      .catalogFormRow{display:flex;gap:12px;flex-wrap:wrap}
      .catalogFormRow .catalogField{min-width:130px}
      .catalogEditorActions{margin-top:12px}
      .catalogFormError{color:#ffbcbc;margin-top:10px;font-size:13px}
      .catalogNotice{padding:12px;border-radius:10px;margin:10px 0}
      .catalogNotice-success{background:#17301f;color:#b8f0c6}
      .catalogNotice-error{background:#351b1b;color:#ffc0c0}
      @media(max-width:600px){
        .catalogItem{align-items:flex-start}
        .catalogItemActions{width:100%;margin:0}
        .catalogItemActions button{flex:1}
        .catalogToolbar{align-items:stretch;flex-direction:column}
        .catalogToolbar button{width:100%}
        .catalogFormRow{display:block}
      }
    `;
    document.head.appendChild(style);
  }

  const el = (tag, className, value) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (value !== undefined) node.textContent = value;
    return node;
  };

  const button = (text, className, action) => {
    const node = el("button", className, text);
    node.type = "button";
    node.addEventListener("click", action);
    return node;
  };

  const field = (labelText, value, type = "text", placeholder = "") => {
    const wrap = el("label", "catalogField");
    const caption = el("span", "", labelText);
    const control = el("input", "field");
    control.type = type;
    control.value = value ?? "";
    control.placeholder = placeholder;

    if (type === "number") {
      control.min = "1";
      control.step = "1";
      control.inputMode = "numeric";
    }

    wrap.append(caption, control);
    return { wrap, control };
  };

  function notice(message, kind = "info") {
    const node = el("div", "catalogNotice catalogNotice-" + kind, message);
    container.prepend(node);
    window.setTimeout(() => node.remove(), 4500);
  }

  async function load(kind = currentKind) {
    if (busy) return;

    currentKind = kind;
    editingIndex = -1;
    container.innerHTML = "";
    container.append(el("div", "catalogLoading", "جاري تحميل البيانات..."));

    try {
      const data = await api(
        "/api/admin-catalog?kind=" + encodeURIComponent(kind)
      );

      items = Array.isArray(data.items) ? data.items : [];
      render();
    } catch (error) {
      container.innerHTML = "";
      container.append(
        el("div", "catalogNotice catalogNotice-error",
          error.message || "تعذر تحميل البيانات.")
      );
      container.append(
        button("إعادة المحاولة", "btn2", () => load(kind))
      );
    }
  }

  function render() {
    container.innerHTML = "";

    const header = el("div", "catalogHeader");
    const intro = el("div");

    intro.append(
      el("h2", "", "إدارة الباقات والأقسام"),
      el("p", "muted",
        "أضف العناصر وعدّلها واحذفها، وسيتم تحديثها في الموقع بعد الحفظ.")
    );

    header.append(intro);

    const tabs = el("div", "catalogTabs");

    tabs.append(
      button("الباقات",
        currentKind === "packages" ? "btn" : "btn2",
        () => load("packages")
      ),
      button("الأقسام",
        currentKind === "sections" ? "btn" : "btn2",
        () => load("sections")
      )
    );

    const toolbar = el("div", "catalogToolbar");

    toolbar.append(
      el("div", "catalogCount",
        (currentKind === "packages" ? "عدد الباقات: " : "عدد الأقسام: ") + items.length
      ),
      button(
        currentKind === "packages" ? "+ إضافة باقة جديدة" : "+ إضافة قسم جديد",
        "btn",
        () => showEditor()
      )
    );

    const list = el("div", "catalogList");

    if (!items.length) {
      list.append(
        el("div", "catalogEmpty",
          "لا توجد عناصر حتى الآن. اضغط على زر الإضافة للبدء.")
      );
    }

    items.forEach((item, index) => {
      const card = el("article", "catalogItem");
      const info = el("div", "catalogItemInfo");

      info.append(el("h3", "", item.name));

      info.append(
        el("div", "catalogItemMeta",
          currentKind === "packages"
            ? Number(item.credits) + " نقطة · " + Number(item.price) + " جنيه"
            : "قسم دراسي"
        )
      );

      const actions = el("div", "catalogItemActions");

      actions.append(
        button("تعديل", "btn2", () => showEditor(index)),
        button("حذف", "btnDanger", () => removeItem(index))
      );

      card.append(info, actions);
      list.append(card);
    });

    container.append(header, tabs, toolbar, list);
  }

  function showEditor(index = -1) {
    editingIndex = index;
    const item = index >= 0 ? items[index] : {};

    const overlay = el("div", "catalogEditor");
    const panel = el("div", "catalogEditorPanel");

    const title = index >= 0
      ? "تعديل العنصر"
      : currentKind === "packages"
        ? "إضافة باقة جديدة"
        : "إضافة قسم جديد";

    panel.append(el("h3", "", title));

    const name = field(
      "الاسم",
      item.name || "",
      "text",
      currentKind === "packages" ? "مثال: باقة 10 نقاط" : "اكتب اسم القسم"
    );

    const id = field(
      "المعرّف (بالإنجليزية دون مسافات)",
      item.id || "",
      "text",
      "مثال: package-10"
    );

    panel.append(name.wrap, id.wrap);

    let credits;
    let price;

    if (currentKind === "packages") {
      const row = el("div", "catalogFormRow");

      credits = field("عدد النقاط", item.credits ?? 1, "number", "مثال: 10");
      price = field("السعر بالجنيه", item.price ?? 30, "number", "مثال: 150");

      row.append(credits.wrap, price.wrap);
      panel.append(row);
    }

    const error = el("div", "catalogFormError");
    error.hidden = true;

    const actions = el("div", "catalogEditorActions");

    actions.append(
      button("حفظ التغييرات", "btn", async () => {
        const updated = {
          id: id.control.value.trim(),
          name: name.control.value.trim()
        };

        if (currentKind === "packages") {
          updated.credits = Number(credits.control.value);
          updated.price = Number(price.control.value);
        }

        if (!updated.name ||
            !/^[a-zA-Z0-9_-]{1,80}$/.test(updated.id)) {
          error.textContent =
            "اكتب الاسم ومعرّفًا صحيحًا بالإنجليزية والأرقام والشرطة فقط.";
          error.hidden = false;
          return;
        }

        if (currentKind === "packages" &&
            (!Number.isInteger(updated.credits) ||
             updated.credits < 1 ||
             !Number.isFinite(updated.price) ||
             updated.price < 1)) {
          error.textContent =
            "عدد النقاط والسعر يجب أن يكونا رقمين صحيحين أكبر من صفر.";
          error.hidden = false;
          return;
        }

        const duplicate = items.some(
          (entry, i) => i !== editingIndex && entry.id === updated.id
        );

        if (duplicate) {
          error.textContent = "هذا المعرّف مستخدم بالفعل. اختر معرّفًا آخر.";
          error.hidden = false;
          return;
        }

        const next = [...items];

        if (editingIndex >= 0) {
          next[editingIndex] = updated;
        } else {
          next.push(updated);
        }

        await save(next, overlay);
      }),

      button("إلغاء", "btn2", () => overlay.remove())
    );

    panel.append(error, actions);
    overlay.append(panel);
    container.append(overlay);
    name.control.focus();
  }

  async function removeItem(index) {
    const label = items[index]?.name || "هذا العنصر";

    if (!window.confirm("هل تريد حذف " + label + "؟")) return;

    const next = items.filter((_, i) => i !== index);
    await save(next);
  }

  async function save(next, editor) {
    if (busy) return;

    busy = true;

    container.querySelectorAll("button").forEach(button => {
      button.disabled = true;
    });

    try {
      const data = await api("/api/admin-catalog", {
        method: "POST",
        body: JSON.stringify({
          kind: currentKind,
          items: next
        })
      });

      items = Array.isArray(data.items) ? data.items : next;

      if (typeof onCatalogChange === "function") {
        await onCatalogChange(currentKind, items);
      }

      if (editor) editor.remove();

      render();
      notice("تم حفظ التغييرات بنجاح.", "success");

    } catch (error) {
      if (editor) {
        const errorBox = editor.querySelector(".catalogFormError");

        if (errorBox) {
          errorBox.textContent = error.message || "تعذر حفظ التغييرات.";
          errorBox.hidden = false;
        }
      } else {
        notice(error.message || "تعذر حفظ التغييرات.", "error");
      }

    } finally {
      busy = false;

      container.querySelectorAll("button").forEach(button => {
        button.disabled = false;
      });
    }
  }

  load("packages");
}
