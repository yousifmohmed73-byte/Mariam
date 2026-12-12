
export function mountCatalogUI({ api, container, onCatalogChange }) {
  if (!container || typeof api !== "function") {
    throw new Error("بيانات تشغيل لوحة الكتالوج غير مكتملة.");
  }

  let currentKind = "packages";
  let items = [];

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

  const input = (labelText, value, type = "text") => {
    const wrap = el("div");
    const label = el("label", "", labelText);
    const field = el("input", "field");
    field.type = type;
    field.value = value ?? "";
    wrap.append(label, field);
    return { wrap, field };
  };

  async function load(kind) {
    currentKind = kind;
    container.textContent = "جاري تحميل البيانات...";

    try {
      const data = await api(
        "/api/admin-catalog?kind=" + encodeURIComponent(kind)
      );

      items = Array.isArray(data.items) ? data.items : [];
      render();
    } catch (error) {
      container.textContent = error.message;
    }
  }

  function render() {
    container.innerHTML = "";

    const heading = el("h2", "", "إدارة الباقات والأقسام");

    const tabs = el("div", "actions");
    tabs.append(
      button("إدارة الباقات", "btn2", () => load("packages")),
      button("إدارة الأقسام", "btn2", () => load("sections"))
    );

    const addButton = button(
      currentKind === "packages" ? "إضافة باقة جديدة" : "إضافة قسم جديد",
      "btn",
      addItem
    );

    const list = el("div");

    if (!items.length) {
      list.append(el("p", "muted", "لا توجد عناصر حاليًا."));
    }

    items.forEach((item, index) => {
      const card = el("div", "adminOrder");
      const name = input("الاسم", item.name);
      const id = input("المعرّف", item.id);

      card.append(name.wrap, id.wrap);

      let credits;
      let price;

      if (currentKind === "packages") {
        credits = input("عدد النقاط", item.credits, "number");
        price = input("السعر بالجنيه", item.price, "number");
        card.append(credits.wrap, price.wrap);
      }

      const actions = el("div", "actions");

      actions.append(
        button("حفظ التعديل", "btn2", async () => {
          const updated = {
            id: id.field.value.trim(),
            name: name.field.value.trim()
          };

          if (currentKind === "packages") {
            updated.credits = Number(credits.field.value);
            updated.price = Number(price.field.value);
          }

          if (!updated.id || !updated.name) {
            alert("اكتب المعرّف والاسم.");
            return;
          }

          if (
            currentKind === "packages" &&
            (!Number.isInteger(updated.credits) ||
             updated.credits < 1 ||
             !Number.isFinite(updated.price) ||
             updated.price < 1)
          ) {
            alert("راجع عدد النقاط والسعر.");
            return;
          }

          const next = [...items];
          next[index] = updated;
          await save(next);
        }),

        button("حذف", "btnDanger", async () => {
          if (!confirm("هل تريد حذف هذا العنصر؟")) return;

          const next = items.filter((_, i) => i !== index);
          await save(next);
        })
      );

      card.append(actions);
      list.append(card);
    });

    container.append(heading, tabs, addButton, list);
  }

  async function addItem() {
    const name = prompt(
      currentKind === "packages" ? "اسم الباقة الجديدة" : "اسم القسم الجديد"
    );

    if (!name || !name.trim()) return;

    const id = "item-" + Date.now();

    const item = {
      id,
      name: name.trim()
    };

    if (currentKind === "packages") {
      const credits = Number(prompt("عدد النقاط في الباقة", "1"));
      const price = Number(prompt("سعر الباقة بالجنيه", "30"));

      if (
        !Number.isInteger(credits) ||
        credits < 1 ||
        !Number.isFinite(price) ||
        price < 1
      ) {
        alert("عدد النقاط أو السعر غير صحيح.");
        return;
      }

      item.credits = credits;
      item.price = price;
    }

    await save([...items, item]);
  }

  async function save(next) {
    container.textContent = "جاري حفظ التغييرات...";

    try {
      const data = await api("/api/admin-catalog", {
        method: "POST",
        body: JSON.stringify({
          kind: currentKind,
          items: next
        })
      });

      items = data.items || next;

      if (typeof onCatalogChange === "function") {
        await onCatalogChange(currentKind, items);
      }

      render();
      alert("تم حفظ التغييرات بنجاح.");
    } catch (error) {
      container.textContent = error.message;
    }
  }

  load("packages");
}
