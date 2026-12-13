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
    ["bar", "Current-style bar"],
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
    syncSubject();
  }

  function syncSubject() {
    if (document.body.hasAttribute("data-command-bar"))
      $("#speaking-as").value = selected?.id === "token" ? selected.name : "Kestrel";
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
      <button type="button" id="history-toggle" aria-expanded="true" title="Show/hide chat and action log"><span class="history-icon">${api.icon("chat")}</span><span class="history-caption">History</span> <span id="unread"></span></button>
      <label class="history-size">Height <input id="history-height" type="range" min="120" max="300" value="180" aria-label="History height"></label>
    </header>
    <section id="table-history" aria-label="Chat and roll history">
      <div id="pinned-messages" aria-label="Pinned messages"></div>
      <div id="table-log" tabindex="0" aria-label="Scrollable conversation"></div>
      <button id="new-message" hidden>New message — jump to latest</button>
    </section>
    <section id="command-results" aria-label="Verb picker" hidden><label class="verb-search">Change the verb <input id="verb-query" type="search" placeholder="Search actions, moves or tools…" aria-label="Search verbs"></label><div id="command-list"></div><p id="command-empty" hidden>No matching commands. Try a tool, move or panel name.</p></section>
    <div class="dock-row">
    <section class="favourites" aria-label="Favourite commands"><header><strong>Favourites <small>12 / 12</small></strong></header></section>
    <form id="dock-composer">
      <div id="reply-context" hidden><span></span><button type="button" id="cancel-reply">Cancel reply</button></div>
      <div class="compose-sentence" aria-label="Subject verb argument object">
        <label id="sentence-subject"><span class="sr-only">Subject</span><select id="speaking-as"><option>Kestrel</option><option>Rowan</option><option>Mira</option></select></label>
        <button type="button" id="table-verb" aria-expanded="false" aria-controls="command-results" title="Change verb (Ctrl/Cmd+K)">says</button>
        <label id="sentence-argument"><span class="sr-only" id="argument-label">Message</span><textarea id="table-input" rows="1" placeholder="Something…" aria-labelledby="argument-label"></textarea></label>
        <label id="sentence-object"><span id="sentence-preposition">to</span><span class="sr-only">Object</span><select id="send-to"><option>Everyone</option><option>Mira</option><option>Rowan</option></select></label>
        <button type="submit" id="table-submit">Send</button>
      </div>
      <div class="compose-extras">
        <button type="button" id="quick-dice">Dice</button>
        <button type="button" id="insert-link">Link an entry</button>
        <small id="composer-hint">Enter sends · Shift+Enter adds a line · Click says or ⌘K to change the verb</small>
      </div>
    </form>
    <button id="expand-shelf" aria-label="Expand shelf" aria-expanded="false" aria-controls="dock-composer hotbar" title="Expand shelf">↑</button>
    <div class="bar-dice" role="group" aria-label="Quick dice"></div>
    </div>`;
  $(".favourites header").append(favouriteSettings);
  $(".favourites").append(hotbar);
  const input = $("#table-input");
  const verbQuery = $("#verb-query");
  const log = $("#table-log");
  const dieFixtures = [
    [4, 3],
    [6, 4],
    [10, 7],
    [12, 8],
    [20, 14],
    [100, 65],
  ];
  dieFixtures.forEach(([sides, value]) => {
    $(".bar-dice").append(
      api.button(`D${sides}`, {
        "data-die": sides,
        "data-result": value,
        title: `Roll d${sides} · fixed outcome preview`,
        "aria-label": `Roll d${sides}`,
      }),
    );
  });
  const d8 = api.button("D8", {
    type: "button",
    "data-die": "8",
    "data-result": "5",
    class: "bar-only",
    title: "Roll d8 · fixed outcome preview",
    "aria-label": "Roll d8",
  });
  $(".compose-extras").append(d8);
  const favouriteIcons = [
    "select",
    "combat",
    "reference",
    "characters",
    "character",
    "scribe",
    "reference",
    "library",
    "wall",
    "light",
    "notes",
    "effect",
  ];
  $$("#hotbar button").forEach((node, index) => {
    const shortcut = $("kbd", node);
    const art = document.createElement("span");
    art.className = "hotbar-icon";
    art.append(api.iconElement(favouriteIcons[index]));
    const label = document.createElement("span");
    label.className = "hotbar-label";
    label.textContent = node.dataset.hotbar;
    node.setAttribute("aria-label", node.dataset.hotbar);
    node.replaceChildren(shortcut, art, label);
  });
  const commands = [
    { id: "say", label: "says", kind: "message" },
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
  chosen = commands[0];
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
    const typed = verbQuery.value.toLowerCase().trim();
    const query = document.body.hasAttribute("data-command-bar") && typed === "r" ? "roll" : typed;
    commandButtons.forEach((node, id) => {
      const entry = commands.find((candidate) => candidate.id === id);
      node.closest(".command-row").hidden = !entry.label.toLowerCase().includes(query);
      node.disabled = !!entry.gm && $("#role").value === "Player";
      node.setAttribute("aria-pressed", String(chosen?.id === id));
    });
    $("#table-submit").disabled = true;
    $("#command-empty").hidden = !!$("#command-list .command-row:not([hidden])");
  }

  function closeVerbPicker() {
    dock.classList.remove("commands-active");
    $("#command-results").hidden = true;
    $("#table-verb").setAttribute("aria-expanded", "false");
    $("#table-submit").disabled = !!chosen?.gm && $("#role").value === "Player";
  }

  function openVerbPicker(query = "") {
    if (mode === "chat") draft = input.value;
    $("#task-pane").hidden = true;
    $("#campaign-menu").hidden = true;
    $("#campaign-menu-button").setAttribute("aria-expanded", "false");
    if (innerWidth <= 800) hideInspector();
    dock.classList.add("commands-active");
    $("#command-results").hidden = false;
    $("#table-verb").setAttribute("aria-expanded", "true");
    verbQuery.value = query;
    renderQuery();
    verbQuery.focus();
  }

  function pickVerb(entry) {
    if (mode === "chat") draft = input.value;
    chosen = entry;
    mode = entry.kind === "message" ? "chat" : "command";
    closeVerbPicker();
    $("#table-verb").textContent = entry.label;
    $("#table-submit").textContent = mode === "chat" ? "Send" : "Run";
    const hasSentence = entry.kind === "message" || entry.kind === "action";
    $("#sentence-subject").hidden = !hasSentence;
    $("#sentence-object").hidden = !hasSentence;
    $("#sentence-argument").hidden = !hasSentence;
    $("#sentence-preposition").textContent = mode === "chat" ? "to" : "on";
    $("#argument-label").textContent = mode === "chat" ? "Message" : "Approach / argument";
    input.value = mode === "chat" ? draft : "";
    input.placeholder = mode === "chat" ? "Something…" : "Describe your approach…";
    $("#composer-hint").textContent =
      mode === "chat"
        ? "Enter sends · Shift+Enter adds a line · Click says or ⌘K to change the verb"
        : "Enter runs · Click the verb or ⌘K to change it · Escape restores says and your message";
    if (hasSentence) input.focus();
    else $("#table-submit").focus();
  }

  function history(open) {
    const showLatest =
      open && document.body.hasAttribute("data-command-bar") && $("#unread").textContent !== "";
    dock.classList.toggle("history-open", open);
    $("#history-toggle").setAttribute("aria-expanded", String(open));
    $('[data-show-panel="chat"]').setAttribute("aria-pressed", String(open));
    $("#history-toggle").setAttribute(
      "aria-label",
      document.body.hasAttribute("data-command-bar")
        ? `${open ? "Hide" : "Show"} chat and action log`
        : "History",
    );
    if (open) {
      $("#unread").textContent = "";
      if (showLatest) {
        log.scrollTop = log.scrollHeight;
        $("#new-message").hidden = true;
      }
    }
  }

  function addMessage(author, text, options = {}) {
    const article = document.createElement("article");
    article.className = `dock-message${options.roll ? " roll-card" : ""}`;
    const header = document.createElement("header");
    const who = document.createElement("strong");
    who.textContent = author;
    const meta = document.createElement("small");
    meta.textContent = options.whisper
      ? `Whisper to ${options.recipient} · demo`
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
      const result = document.createElement("strong");
      result.textContent = options.die ? String(options.die.value) : "8";
      const resultLabel = document.createElement("span");
      resultLabel.textContent = options.die ? `d${options.die.sides}` : "Mixed hit";
      const detail = document.createElement("small");
      detail.textContent = "Fixed outcome fixture";
      resultLabel.append(document.createElement("br"), detail);
      outcome.append(result, resultLabel);
      article.append(outcome);
      const choices = document.createElement("div");
      choices.className = "row";
      ["Take a Condition", "Draw attention", "Sacrifice something"].forEach((label) =>
        choices.append(api.button(label, { "data-demo": `${label} — outcome choice preview` })),
      );
      if (!options.die) article.append(choices);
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
      if (mode !== "chat") pickVerb(commands[0]);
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
    if (mode === "chat") draft = input.value;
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
        `${mode === "command" && input.value.trim() ? `${input.value} ` : ""}Target: ${$("#send-to").value}. This is an illustrative outcome, not this move’s rules.`,
        { roll: true },
      );
      $("#unread").textContent = "New";
      api.feedback(`${entry.label}: illustrative command outcome added to the table history.`);
    }
    pickVerb(commands[0]);
  }

  function transition(update) {
    if (document.startViewTransition && !matchMedia("(prefers-reduced-motion: reduce)").matches)
      document.startViewTransition(update);
    else update();
  }

  function updateExpansionToggle() {
    const expanded = dock.classList.contains("shelf-expanded");
    const bar = document.body.hasAttribute("data-command-bar");
    const toggle = $("#expand-shelf");
    toggle.textContent = bar ? (expanded ? "×" : "⋯") : expanded ? "↓" : "↑";
    toggle.setAttribute("aria-expanded", String(expanded));
    toggle.setAttribute(
      "aria-label",
      expanded
        ? bar
          ? "Hide more controls"
          : "Collapse shelf"
        : bar
          ? "Show more controls"
          : "Expand shelf",
    );
    toggle.title = toggle.getAttribute("aria-label");
  }

  function layout(id) {
    const update = () => {
      const bar = id === "bar";
      document.body.dataset.dockStudy = bar ? "shelf" : id;
      document.body.toggleAttribute("data-command-bar", bar);
      if (bar) {
        $(".compose-sentence").append($("#history-toggle"));
        $(".bar-dice").append($("#expand-shelf"));
        favouriteSettings.type = "button";
        $(".compose-extras").append(favouriteSettings, $(".history-size"));
        syncSubject();
        if (!$("#app-style-fonts")) {
          const fonts = document.createElement("link");
          fonts.id = "app-style-fonts";
          fonts.rel = "stylesheet";
          fonts.href =
            "https://fonts.googleapis.com/css2?family=Cabin:ital,wght@0,400..700;1,400..700&family=Fraunces:ital,opsz,wght@0,9..144,400..700;1,9..144,400..700&display=swap";
          document.head.append(fonts);
        }
      } else {
        $(".dock-heading").append($(".history-size"));
        $(".dock-heading").insertBefore($("#history-toggle"), $(".history-size"));
        $(".dock-row").insertBefore($("#expand-shelf"), $(".bar-dice"));
        $(".favourites header").append(favouriteSettings);
      }
      updateExpansionToggle();
      $$("[data-dock-layout]").forEach((node) =>
        node.setAttribute("aria-pressed", String(node.dataset.dockLayout === id)),
      );
      const descriptions = {
        tray: "Stacked tray: a docked conversation above favourites and input. Expanding history takes scene height, not scene width.",
        shelf:
          "Command shelf: favourites beside a subject–verb–object sentence. Expand for more space; history and verb choices rise over the scene.",
        console:
          "Split console: conversation on the left, favourites and command results on the right; one shared composer below.",
        bar: "Current-style bar: icon favourites | selected subject, verb, content and target, execute and log toggle | quick dice. Select Mira or clear selection to try the subject binding.",
      };
      $("#layout-note").textContent = descriptions[id];
      history(id !== "shelf" && !bar && innerWidth > 800);
    };
    transition(update);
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
      if (target?.dataset.die) {
        event.stopImmediatePropagation();
        addMessage(
          `${$("#speaking-as").value} · Quick die`,
          "Quick-dice layout preview. This is a scripted result, not a random roll.",
          { roll: true, die: { sides: target.dataset.die, value: target.dataset.result } },
        );
        if (dock.classList.contains("history-open")) log.scrollTop = log.scrollHeight;
        else $("#unread").textContent = "New";
        api.feedback(`d${target.dataset.die}: fixed preview result added to the action log.`);
        return;
      }
      if (target?.id === "palette-button" || target?.id === "table-verb") {
        event.stopImmediatePropagation();
        openVerbPicker();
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
      if (target?.dataset.command) {
        pickVerb(commands.find((entry) => entry.id === target.dataset.command));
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
      input.value = draft;
      openVerbPicker(query);
    } else if (mode === "chat") draft = input.value;
  });
  verbQuery.addEventListener("input", renderQuery);
  $("#dock-composer").addEventListener("submit", (event) => {
    event.preventDefault();
    if (dock.classList.contains("commands-active")) return;
    if (mode === "command") {
      if (chosen) run(chosen);
      return;
    }
    if (!input.value.trim()) return;
    const text = replyTo ? `Reply to ${replyTo}: ${input.value}` : input.value;
    addMessage($("#speaking-as").value, text, {
      whisper: $("#send-to").value !== "Everyone",
      recipient: $("#send-to").value,
    });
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
        openVerbPicker();
      } else if (event.key === "Escape" && dock.classList.contains("commands-active")) {
        event.preventDefault();
        event.stopImmediatePropagation();
        closeVerbPicker();
        if ($("#sentence-argument").hidden) $("#table-verb").focus();
        else input.focus();
      } else if (event.key === "Escape" && mode === "command") {
        event.preventDefault();
        event.stopImmediatePropagation();
        pickVerb(commands[0]);
      } else if (
        event.target === input &&
        event.key === "Enter" &&
        !event.shiftKey &&
        !event.isComposing
      ) {
        event.preventDefault();
        $("#dock-composer").requestSubmit();
      } else if (
        event.target === verbQuery &&
        (event.key === "ArrowDown" || event.key === "Enter")
      ) {
        event.preventDefault();
        const first = $$("[data-command]").find(
          (node) => !node.disabled && !node.closest(".command-row").hidden,
        );
        if (event.key === "Enter" && first) first.click();
        else first?.focus();
      }
    },
    true,
  );
  $("#history-toggle").addEventListener("click", () =>
    transition(() => history(!dock.classList.contains("history-open"))),
  );
  $("#expand-shelf").addEventListener("click", () => {
    const update = () => {
      dock.classList.toggle("shelf-expanded");
      updateExpansionToggle();
    };
    transition(update);
  });
  new ResizeObserver(() => {
    if (document.body.dataset.dockStudy === "shelf")
      workspace.style.setProperty("--shelf-height", `${dock.offsetHeight}px`);
  }).observe(dock);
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
    openVerbPicker("Roll 2d6");
  });
  $("#insert-link").addEventListener("click", () => {
    if (mode !== "chat") pickVerb(commands[0]);
    input.value += " [Kestrel]";
    draft = input.value;
    input.focus();
    api.feedback("Entity-link insertion preview; this text is not a connected campaign reference.");
  });
  $("#role").addEventListener("change", () => {
    if (dock.classList.contains("commands-active")) renderQuery();
    else $("#table-submit").disabled = !!chosen?.gm && $("#role").value === "Player";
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
  layout(new URLSearchParams(location.search).has("bar") ? "bar" : "tray");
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
      syncSubject();
    },
  };
}
