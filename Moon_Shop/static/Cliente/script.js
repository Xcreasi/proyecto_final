tailwind.config = { darkMode: "class", theme: { extend: { colors: { "on-primary-fixed": "#211a1a", "on-tertiary-fixed-variant": "#454747", "on-primary": "#ffffff", "tertiary-container": "#ededed", "surface-container-high": "#e9e8e7", "on-error": "#ffffff", "on-secondary-fixed-variant": "#474747", "on-secondary-fixed": "#1b1c1c", "on-secondary-container": "#656464", "on-surface-variant": "#4e4545", "surface-bright": "#fbf9f8", "surface-container-lowest": "#ffffff", "tertiary-fixed-dim": "#c6c6c7", "on-surface": "#1b1c1c", "secondary-container": "#e4e2e1", "inverse-surface": "#303031", "surface-variant": "#e4e2e2", "error-container": "#ffdad6", "on-primary-fixed-variant": "#4e4445", "secondary-fixed-dim": "#c8c6c6", "on-error-container": "#93000a", "primary": "#665c5c", "outline": "#7f7575", "on-background": "#1b1c1c", "outline-variant": "#d1c3c3", "secondary-fixed": "#e4e2e1", "surface-dim": "#dbdad9", "on-tertiary-fixed": "#1a1c1c", "on-tertiary-container": "#6a6b6b", "primary-fixed-dim": "#d1c3c3", "primary-container": "#f2e1e1", "background": "#fbf9f8", "surface-container-low": "#f5f3f3", "tertiary": "#5d5f5f", "surface-container": "#efeded", "surface": "#fbf9f8", "inverse-on-surface": "#f2f0f0", "inverse-primary": "#d1c3c3", "surface-container-highest": "#e4e2e2", "error": "#ba1a1a", "on-primary-container": "#736969", "on-tertiary": "#ffffff", "surface-tint": "#665c5c", "on-secondary": "#ffffff", "tertiary-fixed": "#e2e2e2", "secondary": "#5f5e5e", "primary-fixed": "#eedfdf" }, borderRadius: { DEFAULT: "0.25rem", lg: "0.5rem", xl: "0.75rem", full: "9999px" }, spacing: { gutter: "24px", xl: "80px", sm: "12px", base: "8px", md: "24px", xs: "4px", lg: "48px", margin: "32px", "container-max": "1280px", "margin-mobile": "16px", "margin-desktop": "40px", unit: "8px" }, fontFamily: { "display-lg": ["Manrope"], "headline-lg-mobile": ["Manrope"], "label-caps": ["Inter"], "body-md": ["Inter"], "headline-lg": ["Manrope"], "body-sm": ["Inter"], "label-md": ["Inter"], "label-sm": ["Inter"], "body-lg": ["Inter"], "headline-md": ["Manrope"], "headline-xl": ["Manrope"] }, fontSize: { "display-lg": ["48px", { lineHeight: "56px", letterSpacing: "-0.02em", fontWeight: "700" }], "headline-lg-mobile": ["24px", { lineHeight: "32px", fontWeight: "600" }], "label-caps": ["12px", { lineHeight: "16px", letterSpacing: "0.05em", fontWeight: "600" }], "body-md": ["16px", { lineHeight: "24px", fontWeight: "400" }], "headline-lg": ["32px", { lineHeight: "40px", letterSpacing: "-0.01em", fontWeight: "600" }], "body-sm": ["14px", { lineHeight: "20px", fontWeight: "400" }], "label-md": ["14px", { lineHeight: "1.2", letterSpacing: "0.05em", fontWeight: "600" }], "label-sm": ["12px", { lineHeight: "1.2", fontWeight: "500" }], "body-lg": ["18px", { lineHeight: "1.6", fontWeight: "400" }], "headline-md": ["24px", { lineHeight: "1.3", fontWeight: "500" }], "headline-xl": ["48px", { lineHeight: "1.1", letterSpacing: "-0.02em", fontWeight: "600" }] } } } };

document.addEventListener("DOMContentLoaded", function () {
  /* PÁGINAS */
  const pages = {
    principal: document.getElementById("principal"),
    tienda: document.getElementById("tienda"),
    nosotros: document.getElementById("nosotros"),
    admin: document.getElementById("admin")
  };

  /* CARRITO */
  const cartPanel = document.getElementById("moon-global-cart");
  const overlay = document.getElementById("moon-cart-overlay");
  const list = document.getElementById("mgc-items");
  const subtotalEl = document.getElementById("mgc-subtotal");
  const CART_STORAGE_KEY = "moon-shop-cart";
  const CART_SESSION_KEY = "moon-shop-cart-session";
  const isAuthenticated =
    document.body.dataset.authenticated === "true";

  function restoreCart() {
    let serialized;

    try {
      serialized = window.localStorage.getItem(CART_STORAGE_KEY);
      if (serialized === null) {
        serialized = window.sessionStorage.getItem(CART_SESSION_KEY);
      }
    } catch (error) {
      console.error("No se pudo leer el carrito guardado.", error);
      try {
        serialized = window.sessionStorage.getItem(CART_SESSION_KEY);
      } catch (sessionError) {
        console.error("No se pudo leer el carrito de respaldo.", sessionError);
        return [];
      }
    }

    if (serialized === null) return [];

    try {
      const savedItems = JSON.parse(serialized);

      if (
        !Array.isArray(savedItems) ||
        savedItems.some(item =>
          !item ||
          typeof item.name !== "string" ||
          typeof item.price !== "string" ||
          typeof item.image !== "string" ||
          !Number.isInteger(item.qty) ||
          item.qty < 1
        )
      ) {
        throw new Error("El formato guardado del carrito no es válido.");
      }

      return savedItems;
    } catch (error) {
      console.error("No se pudo restaurar el carrito guardado.", error);

      try {
        window.localStorage.removeItem(CART_STORAGE_KEY);
        window.sessionStorage.removeItem(CART_SESSION_KEY);
      } catch (storageError) {
        console.error("No se pudo limpiar el carrito guardado.", storageError);
      }

      return [];
    }
  }

  let items = isAuthenticated ? [] : restoreCart();

  window.addEventListener("pageshow", () => {
    if (isAuthenticated) {
      loadServerCart();
      return;
    }
    const restored = restoreCart();
    if (JSON.stringify(restored) !== JSON.stringify(items)) {
      items = restored;
      sync();
    } else {
      updateBadges();
      render();
    }
  });

  window.addEventListener("storage", event => {
    if (isAuthenticated) return;
    if (event.key !== CART_STORAGE_KEY) return;
    items = restoreCart();
    sync();
  });

  function product(btn) {
    const container = btn.closest("article,.group,.card,.offer-card") || btn.parentElement;
    const title = container && container.querySelector("h3,h4");
    const price = (container && container.querySelector(".price strong")) || (container && container.querySelector(".price,p"));
    const image = container && container.querySelector("img");

    return {
      name: title ? title.textContent.trim() : "Producto",
      price: price ? price.textContent.trim() : "",
      image: image ? image.src : "",
      variant_id: Number(container?.dataset.variantId) || null,
      size: container?.dataset.sizeLabel || ""
    };
  }

  function total() {
    return items.reduce((sum, item) => sum + item.qty, 0);
  }

  function updateBadges() {
    const count = total();

    document.querySelectorAll("[data-global-cart-count]").forEach(badge => {
      badge.textContent = count;
      badge.classList.toggle("has-items", count > 0);
      badge.style.display = count ? "flex" : "none";
    });
  }

  function show(id) {
    Object.entries(pages).forEach(([key, page]) => {
      if (page) {
        page.classList.toggle("active", key === id);
      }
    });
  }

  function openCart() {
    if (!cartPanel || !overlay) return;

    cartPanel.classList.add("open");
    overlay.classList.add("open");
    document.body.style.overflow = "hidden";
  }

  function closeCart() {
    if (!cartPanel || !overlay) return;

    cartPanel.classList.remove("open");
    overlay.classList.remove("open");
    document.body.style.overflow = "";
  }

  /* AVISOS: reemplazan a los alert() del navegador */
  let toastRegion = null;

  function toast(message, type = "info") {
    if (!message) return;

    if (!toastRegion) {
      toastRegion = document.createElement("div");
      toastRegion.className = "moon-toast-region";
      document.body.appendChild(toastRegion);
    }

    const item = document.createElement("div");
    item.className = "moon-toast moon-toast-" + type;
    item.setAttribute("role", type === "error" ? "alert" : "status");

    const icon = document.createElement("span");
    icon.className = "material-symbols-outlined";
    icon.textContent =
      type === "error" ? "error" : type === "success" ? "check_circle" : "info";

    const text = document.createElement("span");
    text.className = "moon-toast-text";
    text.textContent = message;

    const close = document.createElement("button");
    close.type = "button";
    close.className = "moon-toast-close";
    close.setAttribute("aria-label", "Cerrar aviso");
    close.textContent = "✕";

    function dismiss() {
      if (!item.isConnected) return;
      item.classList.add("is-leaving");
      window.setTimeout(() => item.remove(), 250);
    }

    close.addEventListener("click", dismiss);
    window.setTimeout(dismiss, type === "error" ? 6000 : 3500);

    item.append(icon, text, close);
    toastRegion.appendChild(item);
  }

  /* Aviso que se muestra después de recargar la página */
  function flashToast(message, type) {
    try {
      window.sessionStorage.setItem(
        "moon-flash-toast",
        JSON.stringify({ message, type })
      );
    } catch (error) {
      console.error("No se pudo guardar el aviso.", error);
    }
  }

  function esc(value) {
    return String(value || "").replace(/[&<>"']/g, char => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    }[char]));
  }

  function render() {
    if (!list || !subtotalEl) return;

    if (!items.length) {
      list.innerHTML = '<div class="mgc-empty">Tu carrito está vacío.</div>';
      subtotalEl.textContent = "$0";
      return;
    }

    let subtotal = 0;
    list.innerHTML = "";

    items.forEach((item, index) => {
      const numericPrice = parseFloat(
        String(item.price).replace(/[^\d.-]/g, "")
      ) || 0;

      subtotal += numericPrice * item.qty;

      const row = document.createElement("div");
      row.className = "mgc-item";

      row.innerHTML = `
        <div class="mgc-thumb">
          ${item.image ? `<img src="${esc(item.image)}" alt="">` : ""}
        </div>

        <div class="mgc-info">
          <div class="mgc-row">
            <span class="mgc-name">${esc(item.name)}</span>
            <button class="mgc-remove" data-i="${index}">✕</button>
          </div>
          ${item.size ? `<span class="mgc-variant">${esc(item.size)}</span>` : ""}

          <div class="mgc-row">
            <div class="mgc-qty">
              <button data-a="-" data-i="${index}">−</button>
              <span>${item.qty}</span>
              <button data-a="+" data-i="${index}">+</button>
            </div>

            <span class="mgc-price">${esc(item.price)}</span>
          </div>
        </div>
      `;

      list.appendChild(row);
    });

    subtotalEl.textContent =
      "$" + subtotal.toLocaleString("es-AR");

    list.querySelectorAll(".mgc-remove").forEach(button => {
      button.onclick = () => {
        if (isAuthenticated) {
          updateServerCart("remove", {
            item_id: items[+button.dataset.i].item_id
          }).catch(error => toast(error.message, "error"));
          return;
        }
        items.splice(+button.dataset.i, 1);
        sync();
      };
    });

    list.querySelectorAll('[data-a="-"]').forEach(button => {
      button.onclick = () => {
        const index = +button.dataset.i;

        if (isAuthenticated) {
          updateServerCart("set", {
            item_id: items[index].item_id,
            quantity: items[index].qty - 1
          }).catch(error => toast(error.message, "error"));
          return;
        }
        if (--items[index].qty < 1) {
          items.splice(index, 1);
        }

        sync();
      };
    });

    list.querySelectorAll('[data-a="+"]').forEach(button => {
      button.onclick = () => {
        const index = +button.dataset.i;
        if (isAuthenticated) {
          updateServerCart("set", {
            item_id: items[index].item_id,
            quantity: items[index].qty + 1
          }).catch(error => toast(error.message, "error"));
          return;
        }
        items[index].qty++;
        sync();
      };
    });
  }

  function sync() {
    if (isAuthenticated) {
      updateBadges();
      render();
      return;
    }
    try {
      window.localStorage.setItem(
        CART_STORAGE_KEY,
        JSON.stringify(items)
      );
    } catch (error) {
      console.error("No se pudo guardar el carrito.", error);
    }

    try {
      window.sessionStorage.setItem(
        CART_SESSION_KEY,
        JSON.stringify(items)
      );
    } catch (error) {
      console.error("No se pudo guardar el carrito de respaldo.", error);
    }

    updateBadges();
    render();
  }

  async function updateServerCart(action, payload = {}) {
    const response = await fetch("/cliente/carrito/", {
      method: action === "load" ? "GET" : "POST",
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json",
        "X-CSRFToken": getCookie("csrftoken")
      },
      ...(action === "load" ? {} : {
        body: JSON.stringify({ action, ...payload })
      })
    });
    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.error || "No se pudo actualizar el carrito.");
    }
    items = data.items || [];
    updateBadges();
    render();
  }

  async function loadServerCart() {
    try {
      const guestItems = restoreCart().filter(item => item.variant_id);
      await updateServerCart("load");
      for (const guestItem of guestItems) {
        for (let count = 0; count < guestItem.qty; count++) {
          try {
            await updateServerCart("add", { variant_id: guestItem.variant_id });
          } catch (error) {
            console.error("No se pudo transferir un artículo al carrito de la cuenta.", error);
            break;
          }
        }
      }
      window.localStorage.removeItem(CART_STORAGE_KEY);
      window.sessionStorage.removeItem(CART_SESSION_KEY);
    } catch (error) {
      console.error("No se pudo cargar el carrito de la cuenta.", error);
    }
  }

  async function add(item) {
    if (isAuthenticated) {
      if (!item.variant_id) {
        toast("No se encontró una variante disponible para ese producto.", "error");
        return;
      }
      try {
        await updateServerCart("add", { variant_id: item.variant_id });
        toast("Producto agregado al carrito.", "success");
      } catch (error) {
        toast(error.message, "error");
      }
      return;
    }
    const existing = items.find(
      productItem => item.variant_id
        ? productItem.variant_id === item.variant_id
        : productItem.name === item.name
    );

    if (existing) {
      existing.qty++;
    } else {
      items.push({
        ...item,
        name: item.name || "Producto",
        qty: 1
      });
    }

    sync();
    toast("Producto agregado al carrito.", "success");
  }

  /* Si la tarjeta tiene selector de talle, hay que elegir uno antes de agregar */
  function requireSize(button) {
    const card = button.closest(".moon-product-card");
    const picker = card?.querySelector(".moon-size-picker");

    if (!picker || card.dataset.variantId) return true;

    toast("Elegí un talle para agregar este producto.", "error");
    picker.classList.add("is-missing");
    window.setTimeout(() => picker.classList.remove("is-missing"), 500);
    return false;
  }

  function wire(container) {
    if (!container) return;

    container
      .querySelectorAll("a,button")
      .forEach(element => {
        const text =
          (element.textContent || "")
            .replace(/\s+/g, " ")
            .trim()
            .toLowerCase();

        if (
          element.classList.contains("moon-add-button") ||
          text.includes("agregar al carrito") ||
          text.includes("añadir")
        ) {
          element.onclick = event => {
            event.preventDefault();
            if (!requireSize(element)) return;
            add(product(element));
          };
        }

        if (
          element.matches(
            '.moon-cart,#cart-toggle,.cart,button[aria-label="Carrito"],button[aria-label="Shopping Cart"]'
          )
        ) {
          element.onclick = event => {
            event.preventDefault();
            openCart();
          };
        }
      });

    container
      .querySelectorAll("h3")
      .forEach(heading => {
        const text =
          heading.textContent.trim().toLowerCase();

        if (
          text === "horarios" ||
          text === "hablemos"
        ) {
          const card =
            heading.closest("div");

          if (card) {
            card.classList.add("moon-info-card");
          }
        }
      });
  }

  /* El encabezado está fuera de .page,
     por eso se conectan todos los controles desde document. */
  wire(document);

  document
    .getElementById("mgc-close")
    ?.addEventListener("click", closeCart);

  overlay?.addEventListener("click", closeCart);

  document
    .getElementById("mgc-clear")
    ?.addEventListener("click", () => {
      if (isAuthenticated) {
        updateServerCart("clear").catch(error => toast(error.message, "error"));
        return;
      }
      items = [];
      sync();
    });

  sync();
  if (isAuthenticated) loadServerCart();

  /* AUTENTICACIÓN */
  const authOverlay =
    document.getElementById("moon-auth-overlay");

  const authModal =
    document.getElementById("moon-auth-modal");

  const authChoice =
    document.getElementById("moon-auth-choice");

  const authFormView =
    document.getElementById("moon-auth-form-view");

  const registerView =
    document.getElementById("moon-register-view");

  const authClose =
    document.getElementById("moon-auth-close");

  const logoutConfirmOverlay =
    document.getElementById("logout-confirm-modal");

  const logoutConfirmMessage =
    document.getElementById("logout-confirm-message");

  const logoutConfirmButton =
    document.getElementById("logout-confirm-btn");

  const authBack =
    document.getElementById("moon-auth-back");

  const registerBack =
    document.getElementById("moon-register-back");

  const registerOpen =
    document.getElementById("moon-register-open");

  const loginForm =
    document.getElementById("moon-login-form");

  const registerForm =
    document.getElementById("moon-register-form");

  const loginMessage =
    document.getElementById("moon-login-message");

  const registerMessage =
    document.getElementById("moon-register-message");

  const formTitle =
    document.getElementById("moon-auth-form-title");

  const formKicker =
    document.getElementById("moon-auth-form-kicker");

  const formDescription =
    document.getElementById("moon-auth-form-description");

  let authRole = "cliente";

  function authOpen() {
    if (!authOverlay) return;

    authOverlay.classList.add("open");
    authOverlay.setAttribute(
      "aria-hidden",
      "false"
    );

    document.body.classList.add("moon-auth-lock");

    authShowChoice();
  }

  function authCloseModal() {
    if (!authOverlay) return;

    authOverlay.classList.remove("open");
    authOverlay.setAttribute(
      "aria-hidden",
      "true"
    );

    document.body.classList.remove("moon-auth-lock");

    authShowChoice();

    loginForm?.reset();
    registerForm?.reset();

    if (loginMessage) {
      loginMessage.textContent = "";
    }

    if (registerMessage) {
      registerMessage.textContent = "";
    }
  }

  function authShowChoice() {
    if (!authChoice || !authFormView || !registerView) {
      return;
    }

    authChoice.classList.remove("moon-auth-hide");
    authFormView.classList.remove("moon-auth-show");
    registerView.classList.remove("moon-auth-show");

    authFormView.setAttribute(
      "aria-hidden",
      "true"
    );

    registerView.setAttribute(
      "aria-hidden",
      "true"
    );
  }

  function authShowLogin(role) {
    authRole = role;

    if (!authChoice || !registerView || !authFormView) {
      return;
    }

    authChoice.classList.add("moon-auth-hide");
    registerView.classList.remove("moon-auth-show");
    authFormView.classList.remove("moon-auth-show");

    void authModal?.offsetWidth;

    authFormView.classList.add("moon-auth-show");

    authFormView.setAttribute(
      "aria-hidden",
      "false"
    );

    if (formKicker) {
      formKicker.textContent =
        role === "admin"
          ? "Administrador"
          : "Cliente";
    }

    if (formTitle) {
      formTitle.textContent =
        "Iniciar sesión";
    }

    if (formDescription) {
      formDescription.textContent =
        role === "admin"
          ? "Ingresá con la cuenta de administrador autorizada."
          : "Ingresá con los datos de tu cuenta.";
    }

    if (registerOpen) {
      registerOpen.style.display =
        role === "cliente"
          ? "block"
          : "none";
    }

    if (loginMessage) {
      loginMessage.textContent = "";
    }
  }

  function authShowRegister() {
    if (!authFormView || !registerView) {
      return;
    }

    authFormView.classList.remove(
      "moon-auth-show"
    );

    void authModal?.offsetWidth;

    registerView.classList.add(
      "moon-auth-show"
    );

    registerView.setAttribute(
      "aria-hidden",
      "false"
    );

    if (registerMessage) {
      registerMessage.textContent = "";
    }
  }

  function authError(message) {
    return (
      message ||
      "No se pudo completar la operación. Revisá los datos e intentá nuevamente."
    );
  }

  async function authFetch(url, payload) {
    let response;

    try {
      response = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-CSRFToken": getCookie("csrftoken")
        },
        credentials: "same-origin",
        body: JSON.stringify(payload)
      });
    } catch (networkError) {
      const error = new Error("No pudimos conectarnos con el servidor.");
      error.network = true;
      throw error;
    }

    let data = {};

    try {
      data = await response.json();
    } catch (error) {
      data = {};
    }

    if (!response.ok) {
      const error = new Error(
        data.error ||
        data.detail ||
        "Solicitud rechazada."
      );
      error.status = response.status;
      throw error;
    }

    return data;
  }

  function getCookie(name) {
    const value =
      document.cookie
        .split("; ")
        .find(
          row => row.startsWith(name + "=")
        );

    return value
      ? decodeURIComponent(
          value.split("=")[1]
        )
      : "";
  }

  document
    .querySelectorAll(".moon-login")
    .forEach(element => {
      element.addEventListener(
        "click",
        event => {
          event.preventDefault();
          authOpen();
        }
      );
    });

  document
    .querySelectorAll(".moon-logout")
    .forEach(element => {
      element.addEventListener("click", async event => {
        event.preventDefault();
        if (logoutConfirmOverlay) {
          checkoutOpen(logoutConfirmOverlay);
          return;
        }
        try {
          await authFetch("/cliente/logout/", {});
          window.location.href = "/cliente/";
        } catch (error) {
          toast(authError(error.message), "error");
        }
      });
    });

  document
    .querySelectorAll("[data-auth-role]")
    .forEach(button => {
      button.addEventListener(
        "click",
        () => {
          authShowLogin(
            button.dataset.authRole
          );
        }
      );
    });

  authClose?.addEventListener(
    "click",
    authCloseModal
  );

  authOverlay?.addEventListener(
    "click",
    event => {
      if (event.target === authOverlay) {
        authCloseModal();
      }
    }
  );

  authBack?.addEventListener(
    "click",
    authShowChoice
  );

  registerBack?.addEventListener(
    "click",
    () => authShowLogin("cliente")
  );

  registerOpen?.addEventListener(
    "click",
    authShowRegister
  );

  document.addEventListener(
    "keydown",
    event => {
      if (
        event.key === "Escape" &&
        authOverlay?.classList.contains("open")
      ) {
        authCloseModal();
      }
    }
  );

  loginForm?.addEventListener(
    "submit",
    async event => {
      event.preventDefault();

      if (loginMessage) {
        loginMessage.textContent = "";
      }

      if (!loginForm.checkValidity()) {
        loginForm.reportValidity();
        return;
      }

      const submit =
        document.getElementById(
          "moon-login-submit"
        );

      if (submit) {
        submit.disabled = true;
        submit.classList.add("loading");
      }

      try {
        const data = await authFetch(
          authRole === "admin"
            ? "/administrador/login/"
            : "/cliente/login/",
          {
            username:
              loginForm.elements.namedItem("username").value.trim(),
            email:
              loginForm.elements.namedItem("email").value.trim(),
            password:
              loginForm.password.value
          }
        );

        if (loginMessage) {
          loginMessage.textContent =
            data.message ||
            "Inicio de sesión correcto.";

          loginMessage.classList.add(
            "success"
          );
        }

        setTimeout(() => {
          if (data.redirect_url) {
            window.location.href =
              data.redirect_url;
          } else {
            authCloseModal();
          }
        }, 500);

      } catch (error) {
        if (loginMessage) {
          loginMessage.classList.remove(
            "success"
          );

          loginMessage.textContent =
            authError(error.message);
        }

      } finally {
        if (submit) {
          submit.disabled = false;
          submit.classList.remove("loading");
        }
      }
    }
  );

  registerForm?.addEventListener(
    "submit",
    async event => {
      event.preventDefault();

      if (registerMessage) {
        registerMessage.textContent = "";
      }

      if (!registerForm.checkValidity()) {
        registerForm.reportValidity();
        return;
      }

      if (
        registerForm.password.value !==
        registerForm.password2.value
      ) {
        if (registerMessage) {
          registerMessage.textContent =
            "Las contraseñas no coinciden.";
        }

        return;
      }

      const submit =
        registerForm.querySelector(
          ".moon-auth-submit"
        );

      if (submit) {
        submit.disabled = true;
        submit.classList.add("loading");
      }

      try {
        const data = await authFetch(
          "/cliente/registro/",
          {
            username:
              registerForm.elements.namedItem("username").value.trim(),
            email:
              registerForm.email.value.trim(),
            password:
              registerForm.password.value,
            password2:
              registerForm.password2.value
          }
        );

        if (registerMessage) {
          registerMessage.textContent =
            data.message ||
            "Cuenta creada correctamente.";

          registerMessage.classList.add(
            "success"
          );
        }

        setTimeout(() => {
          authShowLogin("cliente");

          if (loginForm) {
            loginForm.elements.namedItem("username").value =
              registerForm.elements.namedItem("username").value.trim();
          }
        }, 700);

      } catch (error) {
        if (registerMessage) {
          registerMessage.classList.remove(
            "success"
          );

          registerMessage.textContent =
            authError(error.message);
        }

      } finally {
        if (submit) {
          submit.disabled = false;
          submit.classList.remove("loading");
        }
      }
    }
  );

  /* TIENDA: búsqueda y filtros */
  (function initTienda() {
    const grid = document.getElementById("tienda-grilla");
    if (!grid) return;

    const searchInput = document.getElementById("tienda-buscar");
    const clearButton = document.getElementById("tienda-limpiar");
    const emptyMessage = document.getElementById("tienda-vacio");
    const cards = Array.from(grid.querySelectorAll("article"));
    const filterButtons = Array.from(
      document.querySelectorAll("[data-filter-button]")
    );
    const filterOptions = Array.from(
      document.querySelectorAll("[data-filter][data-value]")
    );

    /* Filtros que permiten elegir más de una opción a la vez */
    const MULTI_KEYS = ["talle"];


    /* Minúsculas y sin tildes: "pantalon" encuentra "Pantalón" */
    function normalize(text) {
      return String(text || "")
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .trim();
    }

    function tokens(value) {
      return normalize(value).split(/\s+/).filter(Boolean);
    }

    function emptyFilters() {
      return { categoria: null, talle: [] };
    }

    const state = { query: "", filters: emptyFilters() };

    function isActive(key, value) {
      const current = state.filters[key];
      return Array.isArray(current)
        ? current.includes(value)
        : current === value;
    }

    /* Texto en el que busca el buscador: nombre + género + tipo */
    const searchable = new Map(
      cards.map(card => [
        card,
        normalize(
          [
            card.querySelector("h3")?.textContent,
            card.dataset.categoria
          ].join(" ")
        )
      ])
    );

    function matches(card) {
      const text = searchable.get(card);
      const words = tokens(state.query);

      if (!words.every(word => text.includes(word))) return false;

      const { categoria, talle } = state.filters;

      if (categoria && card.dataset.categoriaId !== categoria) {
        return false;
      }

      /* Con varios talles elegidos alcanza con que el producto tenga uno */
      if (talle.length) {
        const sizes = tokens(card.dataset.talles);

        if (!talle.some(size => sizes.includes(size))) return false;
      }

      return true;
    }

    function updateFilterUI() {
      filterOptions.forEach(option => {
        const active = isActive(option.dataset.filter, option.dataset.value);

        option.classList.toggle("is-active", active);
        option.setAttribute("aria-pressed", active ? "true" : "false");
      });

      filterButtons.forEach(button => {
        const label = button.querySelector("[data-filter-label]");
        if (!label) return;

        const keys = (button.dataset.keys || "")
          .split(",")
          .map(key => key.trim())
          .filter(Boolean);

        const selected = filterOptions
          .filter(
            option =>
              keys.includes(option.dataset.filter) &&
              isActive(option.dataset.filter, option.dataset.value)
          )
          .map(option => option.textContent.trim());

        label.textContent = selected.length
          ? (button.dataset.prefix || "Filtro") + ": " + selected.join(", ")
          : label.dataset.base || label.textContent;

        button.classList.toggle("has-value", selected.length > 0);
      });

      if (clearButton) {
        const hasFilters =
          state.query !== "" ||
          Boolean(state.filters.categoria) ||
          state.filters.talle.length > 0;

        clearButton.style.visibility = hasFilters ? "visible" : "hidden";
      }
    }

    function applyTienda() {
      let visible = 0;

      cards.forEach(card => {
        const show = matches(card);
        card.style.display = show ? "" : "none";
        if (show) visible++;
      });

      if (emptyMessage) {
        emptyMessage.style.display = visible || cards.length === 0 ? "none" : "block";
      }

      updateFilterUI();
    }

    /* ---- Menús desplegables ----
       Con mouse: se abren al pasar por encima y se cierran solos al sacar el
       mouse del botón o de su pantallita (ver styles.css). Un click no los deja
       fijos. Elegir una opción tampoco los cierra, así se pueden marcar varias.
       Con celular (sin hover): se abren y cierran tocando el botón. */
    const groups = filterButtons
      .map(button => button.closest(".moon-filter"))
      .filter(Boolean);

    function setExpanded(group, expanded) {
      group
        .querySelector("[data-filter-button]")
        ?.setAttribute("aria-expanded", expanded ? "true" : "false");
    }

    function openGroup(group) {
      groups.forEach(other => {
        if (other !== group) closeGroup(other);
      });

      group.classList.add("is-open");
      setExpanded(group, true);
    }

    function closeGroup(group) {
      group.classList.remove("is-open");
      setExpanded(group, false);
    }

    groups.forEach(group => {
      group
        .querySelector("[data-filter-button]")
        .addEventListener("click", event => {
          if (group.classList.contains("is-open")) {
            closeGroup(group);
          } else {
            openGroup(group);
          }
        });

      if (window.matchMedia("(hover: hover)").matches) {
        group.addEventListener("mouseenter", () => openGroup(group));
        group.addEventListener("mouseleave", () => closeGroup(group));
      }
    });

    /* Tocar fuera de un menú abierto lo cierra */
    document.addEventListener("click", event => {
      groups.forEach(group => {
        if (
          group.classList.contains("is-open") &&
          !group.contains(event.target)
        ) {
          closeGroup(group);
        }
      });
    });

    document.addEventListener("keydown", event => {
      if (event.key === "Escape") groups.forEach(closeGroup);
    });

    /* ---- Búsqueda ---- */
    searchInput?.addEventListener("input", () => {
      state.query = searchInput.value;
      applyTienda();
    });

    /* Evento "search": se dispara al tocar la X nativa del input type=search */
    searchInput?.addEventListener("search", () => {
      state.query = searchInput.value;
      applyTienda();
    });

    /* ---- Opciones de filtro ---- */
    filterOptions.forEach(option => {
      option.addEventListener("click", event => {
        event.preventDefault();

        const key = option.dataset.filter;
        const value = option.dataset.value;

        if (MULTI_KEYS.includes(key)) {
          /* Se suma o se quita */
          const list = state.filters[key];
          const index = list.indexOf(value);

          if (index > -1) {
            list.splice(index, 1);
          } else {
            list.push(value);
          }
        } else {
          /* Tocar la opción activa otra vez la desactiva */
          state.filters[key] = state.filters[key] === value ? null : value;
        }

        applyTienda();
      });
    });

    clearButton?.addEventListener("click", () => {
      state.query = "";
      state.filters = emptyFilters();

      if (searchInput) searchInput.value = "";

      applyTienda();
    });

    applyTienda();
  })();

  /* ADMINISTRACIÓN */
  const adminPage =
    document.getElementById("admin");

  if (adminPage) {
    const productForm =
      adminPage.querySelector(
        "#nuevo-producto form"
      );

    const productBody =
      adminPage.querySelector(
        ".admin-table tbody"
      );

    function adminMoney(value) {
      return (
        "$" +
        (Number(value) || 0)
          .toLocaleString("es-AR")
      );
    }

    function createAdminRow(
      name,
      price,
      category,
      status
    ) {
      const row =
        document.createElement("tr");

      row.className =
        "border-b border-outline-variant/70";

      row.innerHTML = `
        <td class="py-5 pr-4">
          <p class="admin-product-name font-label-md text-label-md text-on-surface font-medium"></p>
          <p class="font-label-sm text-label-sm text-on-surface-variant mt-1"></p>
        </td>

        <td class="py-5 px-4 font-body-md text-body-md text-on-surface-variant"></td>

        <td class="py-5 px-4">
          <span class="admin-status inline-flex items-center rounded-full bg-primary-container px-3 py-1 font-label-sm text-label-sm text-on-primary-container"></span>
        </td>

        <td class="py-5 pl-4">
          <div class="flex justify-end gap-2">
            <button
              type="button"
              class="admin-icon-action w-10 h-10 rounded-full border border-outline-variant flex items-center justify-center"
              aria-label="Editar producto"
            >
              <span class="material-symbols-outlined text-[18px]">edit</span>
            </button>

            <button
              type="button"
              class="admin-icon-action delete w-10 h-10 rounded-full border border-outline-variant flex items-center justify-center"
              aria-label="Eliminar producto"
            >
              <span class="material-symbols-outlined text-[18px]">delete</span>
            </button>
          </div>
        </td>
      `;

      row.children[0]
        .querySelector(
          ".admin-product-name"
        )
        .textContent =
        name || "Producto";

      row.children[0]
        .querySelector(
          "p:last-child"
        )
        .textContent =
        category || "Producto";

      row.children[1].textContent =
        adminMoney(price);

      row.children[2]
        .querySelector(
          ".admin-status"
        )
        .textContent =
        status || "Publicado";

      return row;
    }

    adminPage
      .querySelectorAll(
        '[href="#nuevo-producto"]'
      )
      .forEach(button => {
        button.addEventListener(
          "click",
          event => {
            event.preventDefault();

            adminPage
              .querySelector(
                "#nuevo-producto"
              )
              ?.scrollIntoView({
                behavior: "smooth",
                block: "start"
              });

            setTimeout(() => {
              adminPage
                .querySelector(
                  "#admin-product-name"
                )
                ?.focus();
            }, 350);
          }
        );
      });

    if (productBody && productForm) {
      let editingRow = null;

      const nameInput =
        productForm.querySelector(
          "#admin-product-name"
        );

      const priceInput =
        productForm.querySelector(
          "#admin-product-price"
        );

      const categoryInput =
        productForm.querySelector(
          "#admin-product-category"
        );

      const statusInput =
        productForm.querySelector(
          "#admin-product-status"
        );

      function bindProductRow(row) {
        row
          .querySelector(
            '[aria-label="Editar producto"]'
          )
          ?.addEventListener(
            "click",
            () => {
              editingRow = row;

              nameInput.value =
                row.children[0]
                  .querySelector(
                    ".admin-product-name"
                  )
                  .textContent;

              priceInput.value =
                row.children[1]
                  .textContent
                  .replace(
                    /[^0-9]/g,
                    ""
                  );

              categoryInput.value =
                row.children[0]
                  .querySelector(
                    "p:last-child"
                  )
                  .textContent;

              statusInput.value =
                row.children[2]
                  .textContent
                  .trim() ||
                "Publicado";

              productBody
                .querySelectorAll(
                  ".admin-editing"
                )
                .forEach(item =>
                  item.classList.remove(
                    "admin-editing"
                  )
                );

              row.classList.add(
                "admin-editing"
              );

              productForm.scrollIntoView({
                behavior: "smooth",
                block: "center"
              });

              setTimeout(
                () =>
                  nameInput.focus(),
                350
              );
            }
          );

        row
          .querySelector(
            '[aria-label="Eliminar producto"]'
          )
          ?.addEventListener(
            "click",
            () => {
              if (
                !window.confirm(
                  "¿Querés eliminar este producto de la lista de administración?"
                )
              ) {
                return;
              }

              row.classList.add(
                "admin-delete-confirm"
              );

              setTimeout(
                () => row.remove(),
                180
              );
            }
          );
      }

      productBody
        .querySelectorAll("tr")
        .forEach(
          bindProductRow
        );

      productForm.addEventListener(
        "submit",
        event => {
          event.preventDefault();

          if (
            !productForm.checkValidity()
          ) {
            productForm.reportValidity();
            return;
          }

          const name =
            nameInput.value.trim();

          const price =
            priceInput.value;

          const category =
            categoryInput.value;

          const status =
            statusInput.value;

          if (editingRow) {
            const updatedRow =
              createAdminRow(
                name,
                price,
                category,
                status
              );

            editingRow.replaceWith(
              updatedRow
            );

            bindProductRow(
              updatedRow
            );

            editingRow = null;
          } else {
            const newRow =
              createAdminRow(
                name,
                price,
                category,
                status
              );

            productBody.appendChild(
              newRow
            );

            bindProductRow(
              newRow
            );
          }

          productForm.reset();

          productBody
            .querySelectorAll(
              ".admin-editing"
            )
            .forEach(row =>
              row.classList.remove(
                "admin-editing"
              )
            );
        }
      );
    }
  }

  /* =============================================================
     COMPRA: DATOS DE ENTREGA -> PASARELA DE PAGO
     ============================================================= */
  const entregaOverlay = document.getElementById("moon-entrega-overlay");
  const pagoOverlay = document.getElementById("moon-pago-overlay");
  const entregaForm = document.getElementById("moon-entrega-form");
  const entregaMessage = document.getElementById("moon-entrega-message");
  const deleteOverlay = document.getElementById("moon-eliminar-overlay");
  const pedidoOverlay = document.getElementById("moon-pedido-overlay");
  const cancelarPedidoOverlay = document.getElementById("moon-cancelar-pedido-overlay");
  const pagoEstadoOverlay = document.getElementById("moon-pago-estado-overlay");
  const pagoForm = document.getElementById("moon-pago-form");
  const pagoMessage = document.getElementById("moon-pago-message");
  const pagoSubmit = document.getElementById("moon-pago-submit");
  const pagoOptions = pagoForm
    ? Array.from(pagoForm.querySelectorAll(".moon-pay-option"))
    : [];

  let entregaDatos = null;

  function checkoutOpen(overlay) {
    if (!overlay) return;
    overlay.classList.add("open");
    overlay.setAttribute("aria-hidden", "false");
    document.body.classList.add("moon-auth-lock");
  }

  function checkoutClose(overlay) {
    if (!overlay) return;
    overlay.classList.remove("open");
    overlay.setAttribute("aria-hidden", "true");
    if (!document.querySelector(".moon-auth-overlay.open")) {
      document.body.classList.remove("moon-auth-lock");
    }
  }

  function money(value) {
    return "$" + Number(value || 0).toLocaleString("es-AR", {
      maximumFractionDigits: 0
    });
  }

  function cartAmount() {
    return items.reduce(
      (sum, item) => sum + (parseFloat(item.price) || 0) * item.qty,
      0
    );
  }

  /* Los datos de entrega se recuerdan por cuenta, solo en este navegador. */
  function entregaKey() {
    return "moon-shop-entrega-" + (entregaOverlay?.dataset.user || "");
  }

  function fillEntregaForm() {
    if (!entregaForm || !entregaOverlay) return;

    let saved = {};
    try {
      saved = JSON.parse(
        window.localStorage.getItem(entregaKey()) || "{}"
      ) || {};
    } catch (error) {
      saved = {};
    }

    const profile = entregaOverlay.dataset;
    const values = {
      telefono: saved.telefono || profile.telefono || "",
      ciudad: saved.ciudad || profile.ciudad || "",
      distrito: saved.distrito || "",
      direccion: saved.direccion || profile.direccion || ""
    };

    Object.entries(values).forEach(([name, value]) => {
      const field = entregaForm.elements.namedItem(name);
      if (field) field.value = value;
    });

    if (entregaMessage) entregaMessage.textContent = "";
  }

  function openEntrega() {
    fillEntregaForm();
    checkoutOpen(entregaOverlay);
  }

  function openPago() {
    if (!pagoOverlay || !entregaDatos) return;

    pagoForm?.reset();
    pagoOptions.forEach(option => option.classList.remove("is-selected"));
    if (pagoSubmit) pagoSubmit.disabled = true;
    if (pagoMessage) pagoMessage.textContent = "";

    const destino = document.getElementById("moon-pago-destino");
    if (destino) {
      destino.textContent =
        entregaDatos.direccion + ", " +
        entregaDatos.distrito + ", " +
        entregaDatos.ciudad;
    }

    const totalEl = document.getElementById("moon-pago-total");
    if (totalEl) totalEl.textContent = money(cartAmount());

    checkoutOpen(pagoOverlay);
  }

  /* Resultado del pago: estado = "exito" | "pendiente" | "rechazado" | "error" */
  function mostrarEstadoPago(estado, datos = {}) {
    if (!pagoEstadoOverlay) return;

    const vista = pagoEstadoOverlay.querySelector('[data-estado="' + estado + '"]');
    if (!vista) return;

    pagoEstadoOverlay.querySelectorAll("[data-estado]").forEach(item => {
      item.hidden = item !== vista;
    });

    const titulo = vista.querySelector("h2");
    const modal = pagoEstadoOverlay.querySelector(".moon-auth-modal");
    if (titulo && modal) modal.setAttribute("aria-labelledby", titulo.id);

    if (estado === "exito") {
      const code = document.getElementById("moon-pago-codigo");
      if (code) code.textContent = datos.codigo || "";
    } else if (estado === "pendiente") {
      const pendingCode = document.getElementById("moon-pago-pendiente-codigo");
      if (pendingCode) pendingCode.textContent = datos.codigo || "";
    } else if (estado === "rechazado") {
      const reason = document.getElementById("moon-pago-rechazado-motivo");
      if (reason && datos.motivo) reason.textContent = datos.motivo;
    }

    checkoutClose(pagoOverlay);
    checkoutOpen(pagoEstadoOverlay);
  }

  /* Botón "Confirmar Compra" del carrito */
  document
    .querySelector(".mgc-confirm")
    ?.addEventListener("click", () => {
      if (!isAuthenticated) {
        closeCart();
        authOpen();
        return;
      }

      if (!total()) {
        toast("Tu bolsa está vacía.", "error");
        return;
      }

      closeCart();
      openEntrega();
    });

  /* Cerrar con la X, tocando afuera o con Escape */
  [
    entregaOverlay,
    pagoOverlay,
    deleteOverlay,
    logoutConfirmOverlay,
    pedidoOverlay,
    cancelarPedidoOverlay,
    pagoEstadoOverlay
  ].forEach(overlay => {
    if (!overlay) return;

    overlay.addEventListener("click", event => {
      if (
        event.target === overlay ||
        event.target.closest("[data-co-close]")
      ) {
        checkoutClose(overlay);
      }
    });
  });

  document.addEventListener("keydown", event => {
    if (event.key !== "Escape") return;
    checkoutClose(entregaOverlay);
    checkoutClose(pagoOverlay);
    checkoutClose(deleteOverlay);
    checkoutClose(logoutConfirmOverlay);
    checkoutClose(pedidoOverlay);
    checkoutClose(cancelarPedidoOverlay);
    checkoutClose(pagoEstadoOverlay);
  });

  /* Paso 1: datos de entrega */
  entregaForm?.addEventListener("submit", event => {
    event.preventDefault();
    if (entregaMessage) entregaMessage.textContent = "";

    if (!entregaForm.checkValidity()) {
      entregaForm.reportValidity();
      return;
    }

    const fields = entregaForm.elements;
    const datos = {
      telefono: fields.telefono.value.trim(),
      ciudad: fields.ciudad.value.trim(),
      distrito: fields.distrito.value.trim(),
      direccion: fields.direccion.value.trim()
    };

    if (!/^[0-9+()\s-]{6,20}$/.test(datos.telefono)) {
      if (entregaMessage) {
        entregaMessage.textContent =
          "Ingresá un teléfono válido (solo números, espacios, + o guiones).";
      }
      return;
    }

    entregaDatos = datos;

    try {
      window.localStorage.setItem(entregaKey(), JSON.stringify(datos));
    } catch (error) {
      console.error("No se pudieron recordar los datos de entrega.", error);
    }

    checkoutClose(entregaOverlay);
    openPago();
  });

  /* Paso 2: pasarela de pago */
  document
    .getElementById("moon-pago-back")
    ?.addEventListener("click", () => {
      checkoutClose(pagoOverlay);
      openEntrega();
    });

  pagoForm?.addEventListener("change", () => {
    pagoOptions.forEach(option => {
      const input = option.querySelector("input");
      option.classList.toggle("is-selected", Boolean(input?.checked));
    });
    if (pagoSubmit) pagoSubmit.disabled = !pagoForm.querySelector("input:checked");
    if (pagoMessage) pagoMessage.textContent = "";
  });

  pagoForm?.addEventListener("submit", async event => {
    event.preventDefault();

    const method = pagoForm.querySelector('input[name="metodo"]:checked');
    if (!method || !entregaDatos) {
      if (pagoMessage) pagoMessage.textContent = "Elegí un método de pago.";
      return;
    }

    if (pagoSubmit) {
      pagoSubmit.disabled = true;
      pagoSubmit.classList.add("loading");
    }
    if (pagoMessage) pagoMessage.textContent = "";

    try {
      const data = await authFetch("/cliente/pedido/", {
        ...entregaDatos,
        metodo_pago: method.value
      });

      try {
        await updateServerCart("load");
      } catch (error) {
        console.error("No se pudo actualizar el carrito.", error);
      }

      /* El servidor puede avisar "pendiente" o "rechazado"; si no dice nada, es aprobado */
      const estado = data.estado_pago || "aprobado";

      if (estado === "rechazado") {
        mostrarEstadoPago("rechazado", { motivo: data.motivo });
      } else if (estado === "pendiente") {
        mostrarEstadoPago("pendiente", { codigo: data.codigo });
      } else {
        mostrarEstadoPago("exito", { codigo: data.codigo });
      }
    } catch (error) {
      if (pagoSubmit) pagoSubmit.disabled = false;

      if (error.network || error.status >= 500) {
        mostrarEstadoPago("error");
      } else if (pagoMessage) {
        pagoMessage.textContent = authError(error.message);
      }
    } finally {
      pagoSubmit?.classList.remove("loading");
    }
  });

  /* =============================================================
     PERFIL
     ============================================================= */
  const perfilButtons = document.querySelectorAll("[data-perfil-panel]");

  function perfilShow(name) {
    perfilButtons.forEach(button => {
      button.classList.toggle(
        "is-active",
        button.dataset.perfilPanel === name
      );
    });

    document.querySelectorAll(".perfil-panel").forEach(panel => {
      panel.classList.toggle(
        "is-open",
        panel.id === "perfil-panel-" + name
      );
    });
  }

  perfilButtons.forEach(button => {
    button.addEventListener("click", () => {
      perfilShow(button.dataset.perfilPanel);
    });
  });

  if (perfilButtons.length && window.location.hash === "#pedidos") {
    perfilShow("pedidos");
  }

  document.querySelectorAll(".moon-perfil-logout").forEach(button => {
    button.addEventListener("click", () => {
      if (logoutConfirmMessage) logoutConfirmMessage.textContent = "";
      checkoutOpen(logoutConfirmOverlay);
    });
  });

  logoutConfirmOverlay?.addEventListener("click", event => {
    if (
      event.target === logoutConfirmOverlay ||
      event.target.closest('[data-close-modal="logout-confirm-modal"]')
    ) {
      checkoutClose(logoutConfirmOverlay);
    }
  });

  logoutConfirmButton?.addEventListener("click", async () => {
    logoutConfirmButton.disabled = true;
    if (logoutConfirmMessage) logoutConfirmMessage.textContent = "";
    try {
      await authFetch("/cliente/logout/", {});
      window.location.href = "/cliente/";
    } catch (error) {
      logoutConfirmButton.disabled = false;
      if (logoutConfirmMessage) {
        logoutConfirmMessage.textContent = authError(error.message);
      }
    }
  });

  /* Cambiar de cuenta mantiene la sesión actual hasta autenticar la nueva. */
  document.querySelectorAll(".moon-perfil-switch").forEach(button => {
    button.addEventListener("click", () => {
      authOpen();
      authShowLogin("cliente");
    });
  });

  /* Borrar cuenta: se elimina a los 7 días y se puede cancelar mientras tanto */
  const deleteMessage = document.getElementById("moon-eliminar-message");

  async function cuentaEliminacion(action, button, message) {
    button.disabled = true;
    if (message) message.textContent = "";

    try {
      await authFetch("/cliente/cuenta/eliminacion/", { action });
      flashToast(
        action === "programar"
          ? "Tu cuenta se eliminará en 7 días. Podés cancelarlo desde tu perfil."
          : "Cancelaste la eliminación de tu cuenta.",
        "success"
      );
      window.location.reload();
    } catch (error) {
      button.disabled = false;
      if (message) {
        message.textContent = authError(error.message);
      } else {
        toast(authError(error.message), "error");
      }
    }
  }

  document.querySelectorAll(".moon-perfil-delete").forEach(button => {
    button.addEventListener("click", () => {
      if (deleteMessage) deleteMessage.textContent = "";
      checkoutOpen(deleteOverlay);
    });
  });

  document
    .getElementById("moon-eliminar-confirm")
    ?.addEventListener("click", event => {
      cuentaEliminacion("programar", event.currentTarget, deleteMessage);
    });

  document.querySelectorAll(".moon-perfil-cancel-delete").forEach(button => {
    button.addEventListener("click", () => {
      cuentaEliminacion("cancelar", button, null);
    });
  });

  /* =============================================================
     TALLES DEBAJO DEL PRODUCTO
     ============================================================= */
  document.querySelectorAll(".moon-size-picker").forEach(picker => {
    const card = picker.closest(".moon-product-card");
    if (!card) return;

    const note = picker.querySelector(".moon-size-note");
    const sizes = Array.from(picker.querySelectorAll(".moon-size-btn"));
    const chips = Array.from(picker.querySelectorAll(".moon-color-chip"));
    const rows = Array.from(picker.querySelectorAll(".moon-size-row"));

    function labelOf(button) {
      const color = button.dataset.color;
      return (
        "Talle " + button.dataset.talle +
        (color && color !== "Único" ? " · " + color : "")
      );
    }

    function select(button) {
      sizes.forEach(size => {
        size.classList.toggle("is-selected", size === button);
        size.setAttribute("aria-pressed", size === button ? "true" : "false");
      });

      card.dataset.variantId = button ? button.dataset.variantId : "";
      card.dataset.sizeLabel = button ? labelOf(button) : "";

      if (!note) return;

      const stock = button ? Number(button.dataset.stock) : 0;
      note.textContent =
        button && stock <= 3
          ? stock === 1 ? "¡Queda 1 unidad!" : "Quedan " + stock + " unidades"
          : "";
    }

    function showColor(color) {
      rows.forEach(row => {
        row.hidden = row.dataset.color !== color;
      });
      chips.forEach(chip => {
        chip.classList.toggle("is-selected", chip.dataset.color === color);
      });
    }

    sizes.forEach(button => {
      button.addEventListener("click", event => {
        event.preventDefault();
        if (!button.disabled) select(button);
      });
    });

    chips.forEach(chip => {
      chip.addEventListener("click", event => {
        event.preventDefault();
        showColor(chip.dataset.color);
        select(null);
      });
    });

    const enabled = sizes.filter(size => !size.disabled);

    if (chips.length && (enabled[0] || sizes[0])) {
      showColor((enabled[0] || sizes[0]).dataset.color);
    }

    /* Con una sola opción disponible ya queda elegida */
    select(enabled.length === 1 ? enabled[0] : null);
  });

  /* =============================================================
     DETALLE DE UN PEDIDO (perfil)
     ============================================================= */
  const pedidoContent = document.getElementById("moon-pedido-contenido");

  document.querySelectorAll("[data-pedido-detalle]").forEach(button => {
    button.addEventListener("click", () => {
      const template = button.closest(".perfil-pedido")?.querySelector("template");
      if (!template || !pedidoContent) return;

      pedidoContent.replaceChildren(template.content.cloneNode(true));
      checkoutOpen(pedidoOverlay);
    });
  });

  /* =============================================================
     CANCELAR UN PEDIDO (solo si todavía no se envió)
     ============================================================= */
  const cancelarPedidoMessage = document.getElementById("moon-cancelar-pedido-message");
  const cancelarPedidoCodigo = document.getElementById("moon-cancelar-pedido-codigo");
  const cancelarPedidoConfirm = document.getElementById("moon-cancelar-pedido-confirm");
  let pedidoACancelar = null;

  document.querySelectorAll("[data-pedido-cancelar]").forEach(button => {
    button.addEventListener("click", () => {
      pedidoACancelar = button.dataset.pedidoId;
      if (cancelarPedidoCodigo) {
        cancelarPedidoCodigo.textContent = button.dataset.pedidoCodigo || "";
      }
      if (cancelarPedidoMessage) cancelarPedidoMessage.textContent = "";
      if (cancelarPedidoConfirm) cancelarPedidoConfirm.disabled = false;
      checkoutOpen(cancelarPedidoOverlay);
    });
  });

  cancelarPedidoConfirm?.addEventListener("click", async () => {
    if (!pedidoACancelar) return;

    cancelarPedidoConfirm.disabled = true;
    if (cancelarPedidoMessage) cancelarPedidoMessage.textContent = "";

    try {
      await authFetch("/cliente/pedido/cancelar/", { pedido: pedidoACancelar });
      flashToast("Cancelaste tu pedido.", "success");
      window.location.hash = "pedidos";
      window.location.reload();
    } catch (error) {
      cancelarPedidoConfirm.disabled = false;
      if (cancelarPedidoMessage) {
        cancelarPedidoMessage.textContent = authError(error.message);
      }
    }
  });

  /* =============================================================
     PAGO: REINTENTAR
     ============================================================= */
  [
    "moon-pago-rechazado-reintentar",
    "moon-pago-error-reintentar"
  ].forEach(id => {
    document.getElementById(id)?.addEventListener("click", () => {
      checkoutClose(pagoEstadoOverlay);
      openPago();
    });
  });

  /* =============================================================
     TIENDA SIN RESULTADOS: botón para limpiar búsqueda y filtros
     ============================================================= */
  document
    .getElementById("tienda-vacio-limpiar")
    ?.addEventListener("click", () => {
      document.getElementById("tienda-limpiar")?.click();
    });

  /* =============================================================
     AVISOS QUE SE MUESTRAN DESPUÉS DE RECARGAR
     ============================================================= */
  try {
    const flash = JSON.parse(
      window.sessionStorage.getItem("moon-flash-toast") || "null"
    );

    if (flash && flash.message) {
      window.sessionStorage.removeItem("moon-flash-toast");
      toast(flash.message, flash.type || "info");
    }
  } catch (error) {
    console.error("No se pudo leer el aviso guardado.", error);
  }
});
/* ================================================================= */
/* CONTACTO: modal de consulta + pantalla de gracias                 */
/* Abre con el enlace "Contacto" del pie (.moon-footer-link) o con   */
/* cualquier elemento [data-contacto-open].                          */
/* ================================================================= */
document.addEventListener("DOMContentLoaded", function () {
  const overlay = document.getElementById("moon-contacto-overlay");
  const graciasOverlay = document.getElementById("moon-contacto-gracias-overlay");
  const form = document.getElementById("moon-contacto-form");
  if (!overlay || !form) return;

  const submitBtn = document.getElementById("moon-contacto-submit");
  const message = document.getElementById("moon-contacto-message");
  const counter = document.getElementById("moon-contacto-count");
  const mensajeInput = form.elements.mensaje;
  const fields = ["nombre", "email", "mensaje"];

  function abrir(el) {
    if (!el) return;
    el.classList.add("open");
    el.setAttribute("aria-hidden", "false");
    document.body.classList.add("moon-auth-lock");
  }

  function cerrar(el) {
    if (!el) return;
    el.classList.remove("open");
    el.setAttribute("aria-hidden", "true");
    if (!document.querySelector(".moon-auth-overlay.open")) {
      document.body.classList.remove("moon-auth-lock");
    }
  }

  function setError(name, text) {
    const box = form.querySelector('[data-error-for="' + name + '"]');
    const input = form.elements[name];
    if (box) box.textContent = text || "";
    if (input) input.classList.toggle("is-invalid", Boolean(text));
  }

  function limpiarErrores() {
    fields.forEach(name => setError(name, ""));
    message.textContent = "";
  }

  function validar() {
    let ok = true;
    const nombre = form.elements.nombre.value.trim();
    const email = form.elements.email.value.trim();
    const texto = mensajeInput.value.trim();

    if (!nombre) { setError("nombre", "Ingresá tu nombre."); ok = false; }
    if (!email) {
      setError("email", "Ingresá tu correo electrónico.");
      ok = false;
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setError("email", "Revisá el formato del correo.");
      ok = false;
    }
    if (!texto) { setError("mensaje", "Escribí el mensaje que querés enviar."); ok = false; }
    return ok;
  }

  function actualizarContador() {
    counter.textContent = mensajeInput.value.length + " / " + mensajeInput.maxLength;
  }

  mensajeInput.addEventListener("input", actualizarContador);
  fields.forEach(name => {
    form.elements[name].addEventListener("input", () => setError(name, ""));
  });

  /* Abrir desde el pie de página */
  document.addEventListener("click", event => {
    const trigger = event.target.closest("[data-contacto-open], .moon-footer-link");
    if (!trigger) return;

    const esContacto =
      trigger.hasAttribute("data-contacto-open") ||
      trigger.textContent.trim().toLowerCase() === "contacto";
    if (!esContacto) return;

    event.preventDefault();
    limpiarErrores();
    abrir(overlay);
    setTimeout(() => {
      (form.elements.nombre.value ? mensajeInput : form.elements.nombre).focus();
    }, 250);
  });

  /* Cerrar con la X, tocando afuera o con Escape */
  overlay.addEventListener("click", event => {
    if (event.target === overlay || event.target.closest("[data-contacto-close]")) {
      cerrar(overlay);
    }
  });

  graciasOverlay?.addEventListener("click", event => {
    if (event.target === graciasOverlay || event.target.closest("[data-gracias-close]")) {
      cerrar(graciasOverlay);
    }
  });

  document.addEventListener("keydown", event => {
    if (event.key !== "Escape") return;
    cerrar(overlay);
    cerrar(graciasOverlay);
  });

  /* Mostrar la pantalla de gracias con el nombre de quien escribió */
  function mostrarGracias(nombreCompleto) {
    if (!graciasOverlay) return;
    const nombre = graciasOverlay.querySelector("[data-gracias-nombre]");
    const wrap = graciasOverlay.querySelector("[data-gracias-nombre-wrap]");
    const primero = (nombreCompleto || "").trim().split(" ")[0];
    if (nombre) nombre.textContent = primero;
    if (wrap) wrap.hidden = !primero;
    abrir(graciasOverlay);
  }

  /* Enviar */
  form.addEventListener("submit", event => {
    event.preventDefault();
    limpiarErrores();
    if (!validar()) return;

    submitBtn.disabled = true;
    submitBtn.classList.add("loading");

    const token = form.querySelector('input[name="csrfmiddlewaretoken"]').value;
    fetch(form.action, {
      method: "POST",
      body: new FormData(form),
      headers: { "X-CSRFToken": token, "X-Requested-With": "XMLHttpRequest" },
      credentials: "same-origin"
    })
      .then(res =>
        res.json().catch(() => ({})).then(data => ({ ok: res.ok, data }))
      )
      .then(({ ok, data }) => {
        if (ok && data.ok) {
          const nombre = form.elements.nombre.value;
          cerrar(overlay);
          mensajeInput.value = "";
          actualizarContador();
          mostrarGracias(nombre);
          // Avisos flotantes de Toastr con los mensajes flash que devuelve el servidor.
          if (window.toastr && Array.isArray(data.messages)) {
            data.messages.forEach(aviso => {
              const tipo = ["success", "error", "warning", "info"].includes(aviso.tags) ? aviso.tags : "info";
              window.toastr[tipo](aviso.text);
            });
          }
          return;
        }

        const errores = data.errors || {};
        let huboCampo = false;
        fields.forEach(name => {
          if (errores[name] && errores[name].length) {
            setError(name, errores[name][0]);
            huboCampo = true;
          }
        });
        if (!huboCampo) {
          message.textContent =
            data.error || "No pudimos enviar tu consulta. Probá de nuevo en unos minutos.";
        }
      })
      .catch(() => {
        message.textContent = "Hubo un problema de conexión. Probá de nuevo en unos minutos.";
      })
      .then(() => {
        submitBtn.disabled = false;
        submitBtn.classList.remove("loading");
      });
  });

  actualizarContador();
});