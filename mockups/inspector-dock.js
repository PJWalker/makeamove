import { TOOLS, PANELS, HOTBAR, ARRANGE, SELECTION_ACTIONS } from "./workspace-inventory.js";

export function mountDockStudy(api) {
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const workspace = $(".workspace");
  const inspector = $(".options");
  const propertyFields = $(".selection-details");
  const toolFields = $("#tool-options");
  const sheets = new Map();
  let selected = { id: "token", name: "Kestrel" };
  let context = "selection";
  let tool = TOOLS[0];
  let mode = "chat";
  let draft = "";
  let chosen;
  let replyTo;

  document.body.dataset.dockStudy = "tray";
  document.title = "Make a Move — Inspector + table dock";
  $(".study-header > strong").textContent = "Inspector + table dock";
  $("#dock-study-link").remove();
  $(".study-header > a").href = "workspace.html";
  $(".study-header > a").textContent = "← Full-tool studies";
  $(".study-header nav").replaceChildren();
  [
    ["tray", "Stacked tray"],
    ["shelf", "Command shelf"],
    ["console", "Split console"],
  ].forEach(([id, label]) => {
    $(".study-header nav").append(
      api.button(label, { "data-dock-layout": id, "aria-pressed": String(id === "tray") }),
    );
  });
  $(".study-header nav").setAttribute("aria-label", "Inspector and dock alternatives");
  $(".study-header").append(api.button("Simulate incoming", { id: "simulate-incoming" }));

  const modeLabel = document.createElement("span");
  modeLabel.className = "active-mode";
  modeLabel.innerHTML = "<span>Active tool</span> ";
  modeLabel.append($("#active-label"), $("#active-key"));
  $(".campaign-header").insertBefore(modeLabel, $(".role-control"));
  $("#palette-button").textContent = "Commands ⌘K";

  const inspectorHead = document.createElement("header");
  inspectorHead.className = "inspector-heading";
  inspectorHead.innerHTML = '<strong>Inspector</strong><span id="inspector-subject">Kestrel</span>';
  const collapse = $("#options-toggle");
  collapse.textContent = "Hide";
  inspectorHead.append(collapse);
  $(".options-heading").replaceWith(inspectorHead);
  const switcher = document.createElement("nav");
  switcher.className = "inspector-switch";
  switcher.setAttribute("aria-label", "Inspector context");
  switcher.append(
    api.button("Selection", { "data-inspector": "selection", "aria-pressed": "true" }),
    api.button("Tool", { "data-inspector": "tool", "aria-pressed": "false" }),
  );
  inspectorHead.after(switcher);
  const selector = $("#selection-kind").closest("label");
  selector.classList.add("selection-preview");
  $(".selection-details > summary").remove();
  switcher.after(selector);
  const nothing = document.createElement("option");
  nothing.value = "";
  nothing.textContent = "Nothing selected";
  $("#selection-kind").prepend(nothing);
  $("#selection-kind").value = "token";
  propertyFields.className = "inspector-properties";
  const propertySummary = document.createElement("summary");
  propertyFields.prepend(propertySummary);
  const sheetHost = document.createElement("div");
  sheetHost.id = "inspector-sheet";
  inspector.append(sheetHost);
  $(".canvas-actions").append(api.button("Clear selection", { id: "clear-selection" }));

  function characterSheet(name) {
    if (!sheets.has(name)) {
      const body = $(".panel-body", api.panelNodes.get("pc")).cloneNode(true);
      body.classList.add("inspected-sheet");
      $("h2", body).textContent = name;
      if (name === "Mira") {
        $("p", body).textContent = "The Ranger · example sheet layout, not calculated stats";
        const nameField = $('[data-field="Identity & playbook:Name"]', body);
        if (nameField) nameField.value = name;
      }
      sheets.set(name, body);
    }
    return sheets.get(name);
  }

  function showInspector(next) {
    context = selected ? next : "tool";
    const showingSheet = context === "selection" && selected?.id === "token";
    toolFields.hidden = context !== "tool";
    propertyFields.hidden = context !== "selection";
    propertyFields.open = !showingSheet;
    propertySummary.textContent = showingSheet
      ? "Token appearance & selection actions"
      : "Object properties";
    sheetHost.hidden = !showingSheet;
    if (showingSheet) sheetHost.replaceChildren(characterSheet(selected.name));
    $("#inspector-subject").textContent = context === "tool" ? tool.label : selected.name;
    $$("[data-inspector]").forEach((node) => {
      node.setAttribute("aria-pressed", String(node.dataset.inspector === context));
      node.disabled = node.dataset.inspector === "selection" && !selected;
    });
    workspace.classList.remove("options-collapsed");
    collapse.textContent = "Hide";
    collapse.setAttribute("aria-expanded", "true");
  }

  function clearSelection() {
    selected = null;
    $("#selection-kind").value = "";
    $$(".map-token").forEach((node) => node.classList.remove("selected"));
    showInspector("tool");
  }

  function hideInspector() {
    workspace.classList.add("options-collapsed");
    collapse.textContent = "Inspector";
    collapse.setAttribute("aria-expanded", "false");
  }

  const dock = $(".hotbar-area");
  dock.className = "table-dock";
  const hotbar = $("#hotbar");
  const favouriteSettings = $('[data-task="hotbar-settings"]', dock);
  favouriteSettings.textContent = "Edit favourites";
  dock.replaceChildren();
  dock.innerHTML = `
    <header class="dock-heading">
      <strong>At the table</strong>
      <span id="recent-message">Mira: I’ll watch the passage.</span>
      <button id="history-toggle" aria-expanded="true">History <span id="unread"></span></button>
      <label class="history-size">Height <input id="history-height" type="range" min="120" max="300" value="180" aria-label="History height"></label>
    </header>
    <section id="table-history" aria-label="Chat and roll history">
      <div id="pinned-messages" aria-label="Pinned messages"></div>
      <div id="table-log" tabindex="0" aria-label="Scrollable conversation"></div>
      <button id="new-message" hidden>New message — jump to latest</button>
    </section>
    <section class="favourites" aria-label="Favourite commands"><header><strong>Favourites <small>12 / 12</small></strong></header></section>
    <section id="command-results" aria-label="Command search results" hidden><strong>Choose a command, then Run</strong><div id="command-list"></div><p id="command-empty" hidden>No matching commands. Try a tool, move or panel name.</p></section>
    <form id="dock-composer">
      <div class="compose-controls">
        <nav aria-label="Composer mode"><button type="button" data-mode="chat" aria-pressed="true">Message</button><button type="button" data-mode="command" aria-pressed="false">Command</button></nav>
        <label>As <select id="speaking-as"><option>Kestrel</option><option>Rowan</option><option>Mira</option></select></label>
        <label>To <select id="send-to"><option>Everyone</option><option>Mira · whisper</option><option>Rowan · whisper</option></select></label>
        <button type="button" id="quick-dice">Dice</button>
        <button type="button" id="insert-link">Link an entry</button>
      </div>
      <div id="reply-context" hidden><span></span><button type="button" id="cancel-reply">Cancel reply</button></div>
      <div class="compose-input"><label class="sr-only" for="table-input">Message or command query</label><textarea id="table-input" rows="1" placeholder="Say something…  / for commands"></textarea><button type="submit" id="table-submit">Send</button></div>
      <small id="composer-hint">Enter sends · Shift+Enter adds a line · / or ⌘K opens commands</small>
    </form>`;
  $(".favourites header").append(favouriteSettings);
  $(".favourites").append(hotbar);
  const input = $("#table-input");
  const log = $("#table-log");
  const commands = [
    ...TOOLS.map((entry) => ({
      id: `tool:${entry.id}`,
      label: entry.label,
      kind: "tool",
      target: entry.id,
      gm: entry.gm,
    })),
    ...PANELS.map((entry) => ({
      id: `panel:${entry.id}`,
      label: `Show ${entry.label}`,
      kind: "panel",
      target: entry.id,
      gm: entry.gm,
    })),
    ...HOTBAR.map((label) => ({ id: `action:${label}`, label, kind: "action" })),
    ...[...ARRANGE, ...SELECTION_ACTIONS, "Add Token Here", "Add Image Here", "Paste Here"].map(
      (label) => ({ id: `preview:${label}`, label, kind: "preview" }),
    ),
    ...[
      ["scene-settings", "Scene settings"],
      ["settings", "Settings"],
      ["panel-manager", "Arrange panels"],
      ["hotbar-settings", "Edit favourites"],
    ].map(([target, label]) => ({ id: `task:${target}`, target, label, kind: "task" })),
    { id: "dice", label: "Roll 2d6 · outcome fixture", kind: "action" },
  ];
  const commandButtons = new Map();
  commands.forEach((entry) => {
    const row = document.createElement("div");
    row.className = "command-row";
    const choose = api.button(entry.label, { "data-command": entry.id, "aria-pressed": "false" });
    const favourite = api.button(HOTBAR.includes(entry.label) ? "★" : "☆", {
      "data-favourite": entry.id,
      title: "Favourite slot preview",
      "aria-label": `Favourite ${entry.label}`,
    });
    row.append(choose, favourite);
    $("#command-list").append(row);
    commandButtons.set(entry.id, choose);
  });

  function renderQuery() {
    const query = input.value.toLowerCase().trim();
    chosen = undefined;
    commandButtons.forEach((node, id) => {
      const entry = commands.find((candidate) => candidate.id === id);
      node.closest(".command-row").hidden = !entry.label.toLowerCase().includes(query);
      node.disabled = !!entry.gm && $("#role").value === "Player";
      node.setAttribute("aria-pressed", "false");
    });
    $("#table-submit").disabled = true;
    $("#command-empty").hidden = !!$("#command-list .command-row:not([hidden])");
  }

  function setMode(next) {
    if (mode === "chat" && next === "command") draft = input.value;
    if (mode === "command" && next === "chat") input.value = draft;
    else if (mode !== next) input.value = "";
    mode = next;
    if (mode === "command") {
      $("#task-pane").hidden = true;
      $("#campaign-menu").hidden = true;
      $("#campaign-menu-button").setAttribute("aria-expanded", "false");
      if (innerWidth <= 800) hideInspector();
    }
    dock.classList.toggle("commands-active", mode === "command");
    $$("[data-mode]").forEach((node) =>
      node.setAttribute("aria-pressed", String(node.dataset.mode === mode)),
    );
    $("#command-results").hidden = mode !== "command";
    $("#table-submit").textContent = mode === "chat" ? "Send" : "Run";
    $("#table-submit").disabled = mode === "command";
    input.placeholder =
      mode === "chat"
        ? "Say something…  / for commands"
        : "Find a tool, move, panel or other command…";
    $("#composer-hint").textContent =
      mode === "chat"
        ? "Enter sends · Shift+Enter adds a line · / or ⌘K opens commands"
        : "Choose an explicit result · Enter runs it · Escape returns to your message draft";
    if (mode === "command") renderQuery();
  }

  function history(open) {
    dock.classList.toggle("history-open", open);
    $("#history-toggle").setAttribute("aria-expanded", String(open));
    $('[data-show-panel="chat"]').setAttribute("aria-pressed", String(open));
    if (open) $("#unread").textContent = "";
  }

  function addMessage(author, text, options = {}) {
    const article = document.createElement("article");
    article.className = `dock-message${options.roll ? " roll-card" : ""}`;
    const header = document.createElement("header");
    const who = document.createElement("strong");
    who.textContent = author;
    const meta = document.createElement("small");
    meta.textContent = options.whisper
      ? "Whisper · demo"
      : options.roll
        ? "Illustrative result · not a real roll"
        : "Demo message";
    header.append(who, meta);
    const p = document.createElement("p");
    p.textContent = text;
    article.append(header, p);
    if (options.roll) {
      const outcome = document.createElement("div");
      outcome.className = "roll-outcome";
      outcome.innerHTML =
        "<strong>8</strong><span>Mixed hit<br><small>Fixed outcome fixture</small></span>";
      article.append(outcome);
      const choices = document.createElement("div");
      choices.className = "row";
      ["Take a Condition", "Draw attention", "Sacrifice something"].forEach((label) =>
        choices.append(api.button(label, { "data-demo": `${label} — outcome choice preview` })),
      );
      article.append(choices);
    }
    const messageActions = document.createElement("nav");
    messageActions.setAttribute("aria-label", "Message actions");
    const pin = api.button("Pin", { "aria-pressed": "false" });
    pin.addEventListener("click", () => {
      const pinned = pin.getAttribute("aria-pressed") !== "true";
      pin.setAttribute("aria-pressed", String(pinned));
      pin.textContent = pinned ? "Unpin" : "Pin";
      if (pinned) {
        const note = document.createElement("p");
        note.className = "pinned-message";
        note.textContent = `${author}: ${text}`;
        article.pinnedPreview = note;
        $("#pinned-messages").append(note);
      } else article.pinnedPreview.remove();
    });
    const reply = api.button("Reply");
    reply.addEventListener("click", () => {
      if (mode !== "chat") setMode("chat");
      replyTo = author;
      $("#reply-context").hidden = false;
      $("#reply-context span").textContent = `Replying to ${author}`;
      input.focus();
    });
    messageActions.append(
      pin,
      reply,
      api.button("Edit", { "data-demo": "Edit message" }),
      api.button("Delete", { "data-demo": "Delete message" }),
    );
    article.append(messageActions);
    log.append(article);
    $("#recent-message").textContent = `${author}: ${text}`;
    return article;
  }

  function run(entry) {
    if (entry.kind === "tool") api.showTool(entry.target);
    else if (entry.kind === "panel") {
      if (entry.target === "chat") history(true);
      else {
        if (innerWidth <= 800) hideInspector();
        api.placePanel(entry.target, "right");
      }
    } else if (entry.kind === "task") {
      api.openTask(entry.label, api.tasks[entry.target]);
    } else if (entry.kind === "preview") {
      api.feedback(`${entry.label}: control-space preview. No campaign data changed.`);
    } else {
      addMessage(
        `${$("#speaking-as").value} · ${entry.label}`,
        "Describe your approach. This shows the space for a move result and its choices; it does not implement this move’s rules.",
        { roll: true },
      );
      $("#unread").textContent = "New";
      api.feedback(`${entry.label}: illustrative command outcome added to the table history.`);
    }
    if (mode === "command") setMode("chat");
  }

  function layout(id) {
    const update = () => {
      document.body.dataset.dockStudy = id;
      $$("[data-dock-layout]").forEach((node) =>
        node.setAttribute("aria-pressed", String(node.dataset.dockLayout === id)),
      );
      const descriptions = {
        tray: "Stacked tray: a docked conversation above favourites and input. Expanding history takes scene height, not scene width.",
        shelf:
          "Command shelf: a shallow action dock; history and command results rise over the scene without blocking interaction.",
        console:
          "Split console: conversation on the left, favourites and command results on the right; one shared composer below.",
      };
      $("#layout-note").textContent = descriptions[id];
      history(id !== "shelf" && innerWidth > 800);
    };
    if (document.startViewTransition && !matchMedia("(prefers-reduced-motion: reduce)").matches)
      document.startViewTransition(update);
    else update();
  }

  document.addEventListener(
    "click",
    (event) => {
      const target = event.target.closest("button");
      if (target?.dataset.selectToken !== undefined) {
        event.stopImmediatePropagation();
        const name = $("span", target).textContent;
        api.showTool("select");
        $("#selection-kind").value = "token";
        selected = { id: "token", name };
        $$(".map-token").forEach((node) => node.classList.toggle("selected", node === target));
        api.showSelection();
        showInspector("selection");
        return;
      }
      if (target?.dataset.hotbar) {
        event.stopImmediatePropagation();
        run(commands.find((entry) => entry.id === `action:${target.dataset.hotbar}`));
        return;
      }
      if (target?.id === "palette-button") {
        event.stopImmediatePropagation();
        setMode("command");
        input.focus();
        return;
      }
      if (target?.id === "options-toggle") {
        event.stopImmediatePropagation();
        const collapsed = workspace.classList.toggle("options-collapsed");
        collapse.textContent = collapsed ? "Inspector" : "Hide";
        collapse.setAttribute("aria-expanded", String(!collapsed));
        return;
      }
      if (target?.dataset.showPanel === "chat" || target?.dataset.panelId === "chat") {
        event.stopImmediatePropagation();
        history(target.dataset.dock !== "closed");
        return;
      }
      if (target?.dataset.dockLayout) layout(target.dataset.dockLayout);
      if (target?.dataset.inspector) showInspector(target.dataset.inspector);
      if (target?.dataset.mode) {
        setMode(target.dataset.mode);
        input.focus();
      }
      if (target?.dataset.command) {
        chosen = commands.find((entry) => entry.id === target.dataset.command);
        commandButtons.forEach((node, id) =>
          node.setAttribute("aria-pressed", String(id === chosen.id)),
        );
        $("#table-submit").disabled = false;
        input.focus();
      }
      if (target?.dataset.favourite)
        api.feedback(
          "Favourite editing preview: the existing 12 slots, names, icons, shortcuts and ordering remain available through Edit favourites.",
        );
      if (target?.id === "clear-selection" || (!target && event.target.closest(".scene")))
        clearSelection();
    },
    true,
  );

  document.addEventListener(
    "change",
    (event) => {
      if (event.target.id === "selection-kind") {
        event.stopImmediatePropagation();
        if (!event.target.value) clearSelection();
        else {
          const option = event.target.selectedOptions[0];
          selected = {
            id: event.target.value,
            name: event.target.value === "token" ? "Kestrel" : option.textContent,
          };
          api.showSelection();
          showInspector("selection");
        }
      }
    },
    true,
  );
  input.addEventListener("input", () => {
    if (mode === "chat" && input.value.startsWith("/")) {
      const query = input.value.slice(1);
      const savedDraft = draft;
      setMode("command");
      draft = savedDraft;
      input.value = query;
      renderQuery();
    } else if (mode === "command") renderQuery();
    else draft = input.value;
  });
  $("#dock-composer").addEventListener("submit", (event) => {
    event.preventDefault();
    if (mode === "command") {
      if (chosen) run(chosen);
      return;
    }
    if (!input.value.trim()) return;
    const text = replyTo ? `Reply to ${replyTo}: ${input.value}` : input.value;
    addMessage($("#speaking-as").value, text, { whisper: $("#send-to").value !== "Everyone" });
    input.value = "";
    draft = "";
    replyTo = undefined;
    $("#reply-context").hidden = true;
  });
  document.addEventListener(
    "keydown",
    (event) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        event.stopImmediatePropagation();
        setMode("command");
        input.focus();
      } else if (event.key === "Escape" && mode === "command") {
        event.preventDefault();
        event.stopImmediatePropagation();
        setMode("chat");
        input.focus();
      } else if (
        event.target === input &&
        event.key === "Enter" &&
        !event.shiftKey &&
        !event.isComposing
      ) {
        event.preventDefault();
        $("#dock-composer").requestSubmit();
      } else if (event.target === input && event.key === "ArrowDown" && mode === "command") {
        event.preventDefault();
        const first = $$("[data-command]").find(
          (node) => !node.disabled && !node.closest(".command-row").hidden,
        );
        first?.focus();
      }
    },
    true,
  );
  $("#history-toggle").addEventListener("click", () =>
    history(!dock.classList.contains("history-open")),
  );
  $("#history-height").addEventListener("input", (event) => {
    workspace.style.setProperty("--history-height", `${event.target.value}px`);
    history(true);
  });
  $("#cancel-reply").addEventListener("click", () => {
    replyTo = undefined;
    $("#reply-context").hidden = true;
  });
  $("#new-message").addEventListener("click", () => {
    history(true);
    log.scrollTop = log.scrollHeight;
    $("#new-message").hidden = true;
    $("#unread").textContent = "";
  });
  $("#simulate-incoming").addEventListener("click", () => {
    addMessage("Mira", "Something is moving upstairs. Are you ready?");
    $("#unread").textContent = "New";
    $("#new-message").hidden = false;
    api.feedback(
      "Incoming message simulated. Your input, draft, command choice and scroll position are unchanged.",
    );
  });
  $("#quick-dice").addEventListener("click", () => {
    setMode("command");
    input.value = "Roll 2d6";
    renderQuery();
    input.focus();
  });
  $("#insert-link").addEventListener("click", () => {
    if (mode !== "chat") setMode("chat");
    input.value += " [Kestrel]";
    draft = input.value;
    input.focus();
    api.feedback("Entity-link insertion preview; this text is not a connected campaign reference.");
  });
  $("#role").addEventListener("change", () => {
    if (mode === "command") renderQuery();
  });

  const originalCoverage = api.tasks.coverage;
  api.tasks.coverage = (root) => {
    api.section(
      root,
      "Inspector + table dock",
      "Select a token for its sheet; select other elements for their properties; clear selection for tool options. Selecting a tool opens its options without deselecting. Chat lives in the table dock; favourites and command search use the same illustrative command entries.",
    );
    api.section(
      root,
      "Dock preview limits",
      "Messages, pins, replies, mode switching, drafts, incoming-message simulation and fixed result cards work locally. Edit/delete message controls and full rich-text composition are capacity previews. No rules, dice randomness, permissions, peers or storage are implemented.",
    );
    originalCoverage(root);
  };
  api.placePanel("chat", "closed");
  addMessage(
    "Rowan · GM",
    "The watchtower door hangs open. Somewhere inside, metal scrapes against stone.",
  );
  addMessage("Kestrel · Defy Danger", "I cross the ruined floor before the sentinel notices me.", {
    roll: true,
  });
  addMessage("Mira", "I’ll watch the passage. What do you do?");
  api.showTool("select");
  $(".map-token.kestrel").classList.add("selected");
  showInspector("selection");
  layout("tray");
  if (innerWidth <= 800) {
    hideInspector();
    history(false);
  }
  return {
    toolSelected(next) {
      tool = next;
      showInspector("tool");
    },
    selectionChanged(next) {
      if (!selected || selected.id !== next.id) selected = { id: next.id, name: next.label };
      showInspector("selection");
    },
  };
}
