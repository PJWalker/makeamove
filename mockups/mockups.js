const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
let step = 0;
let joinTimer;
let toastTimer;
let move = "Defy Danger";
let tourStep = 0;
let undoAction;

function notify(message) {
  clearTimeout(toastTimer);
  $("#toast").textContent = message;
  $("#toast").hidden = false;
  toastTimer = setTimeout(() => {
    $("#toast").hidden = true;
  }, 3500);
}

function remember(restore) {
  undoAction = restore;
  $("#undo").disabled = false;
}

function openDialog(id) {
  $$("dialog[open]").forEach((dialog) => dialog.close());
  if (id === "comfort-dialog") {
    const spent = $("#comfort-status").dataset.spent === "true";
    $("#comfort-form").hidden = spent;
    $("#comfort-spent").hidden = !spent;
  }
  $(`#${id}`).showModal();
}

function showScreen(id) {
  clearTimeout(joinTimer);
  $$("dialog[open]").forEach((dialog) => dialog.close());
  const update = () => {
    $$(".screen").forEach((section) => {
      section.hidden = section.id !== id;
    });
    $$("[data-screen]").forEach((button) => {
      if (button.closest("nav")) {
        if (button.dataset.screen === id) button.setAttribute("aria-current", "page");
        else button.removeAttribute("aria-current");
      }
    });
    $("#main").focus({ preventScroll: true });
    window.scrollTo(0, 0);
  };
  if (document.startViewTransition && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    document.startViewTransition(update);
  } else update();
}

function post(title, copy, result = false) {
  const article = document.createElement("article");
  article.className = `chat-message${result ? " result" : ""}`;
  const heading = document.createElement("strong");
  heading.textContent = title;
  const body = document.createElement("p");
  body.textContent = copy;
  article.append(heading, body);
  $("#chat-log").append(article);
  article.scrollIntoView({ block: "nearest" });
  return article;
}

document.addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button) return;
  if (button.dataset.screen) showScreen(button.dataset.screen);
  if (button.dataset.open) openDialog(button.dataset.open);
  if (button.hasAttribute("data-close")) button.closest("dialog").close();
  if (button.dataset.move) {
    move = button.dataset.move;
    $("#move-heading").textContent = move;
    const defy = move === "Defy Danger";
    $("#move-trigger").textContent = defy
      ? "When you face a risk or obstacle and no other move fits, describe your approach. The GM chooses the stat."
      : `${move}: interaction preview only. This reuses the roll interface, not this move's full rules.`;
    $("#move-form").hidden = false;
    $("#move-outcome").hidden = true;
    openDialog("move-dialog");
  }
  if (button.dataset.counter) {
    const input = $(`#${button.dataset.counter}`);
    const previous = input.value;
    if (button.dataset.direction === "up") input.stepUp();
    else input.stepDown();
    if (input.value !== previous)
      remember(() => {
        input.value = previous;
      });
  }
  if (button.classList.contains("condition") || button.classList.contains("equipped")) {
    const previous = button.getAttribute("aria-pressed");
    button.setAttribute("aria-pressed", previous === "true" ? "false" : "true");
    if (button.classList.contains("equipped"))
      button.textContent = previous === "true" ? "Equip" : "Equipped";
    remember(() => {
      button.setAttribute("aria-pressed", previous);
      if (button.classList.contains("equipped"))
        button.textContent = previous === "true" ? "Equipped" : "Equip";
    });
  }
  if (button.dataset.struggle) {
    const previous = {
      empty: $("#struggle-empty").hidden,
      active: $("#struggle-active").hidden,
      name: $("#struggle-name").textContent,
      summary: $("#struggle-summary").textContent,
      trackLabel: $("#struggle-track-label").firstChild.textContent,
      progress: $("#struggle-track").value,
    };
    const name = button.dataset.struggle;
    $("#struggle-empty").hidden = true;
    $("#struggle-active").hidden = false;
    $("#struggle-name").textContent = name;
    const descriptions = {
      Amnesia: ["Memories", "Where did you wake without memory? What feels familiar?"],
      Indebted: ["Debt", "Who do you owe? What would it mean to repay them?"],
      Doomed: ["Doom", "What fate is drawing closer? What will you do before it arrives?"],
    };
    const [label, summary] = descriptions[name];
    $("#struggle-summary").textContent = summary;
    $("#struggle-track-label").firstChild.textContent = label;
    $("#struggle-track").value = "0";
    remember(() => {
      $("#struggle-empty").hidden = previous.empty;
      $("#struggle-active").hidden = previous.active;
      $("#struggle-name").textContent = previous.name;
      $("#struggle-summary").textContent = previous.summary;
      $("#struggle-track-label").firstChild.textContent = previous.trackLabel;
      $("#struggle-track").value = previous.progress;
    });
    button.closest("dialog").close();
    notify(`${name} chosen. You can explore the track and notes.`);
  }
  if (button.dataset.action === "tour") {
    tourStep = 0;
    runTour();
  }
});

$("#undo").addEventListener("click", () => {
  if (!undoAction) return;
  undoAction();
  undoAction = undefined;
  $("#undo").disabled = true;
  notify("Last demo action undone.");
});
$("#returning").addEventListener("change", (event) => {
  $("#demo-campaign").hidden = !event.target.checked;
  $("#empty-campaigns").hidden = event.target.checked;
});
$("#reset-demo").addEventListener("click", () => location.reload());
$("#campaign-form").addEventListener("submit", (event) => {
  event.preventDefault();
  $(".table-header > strong").textContent = $("#campaign-name").value.trim();
  showScreen("create");
});

function connectDemo() {
  clearTimeout(joinTimer);
  $("#join-form").hidden = true;
  $("#join-status").hidden = false;
  $("#enter-table").hidden = true;
  $("#retry-join").hidden = true;
  $$(".connection-steps li").forEach((li) => {
    li.className = "";
  });
  $("#connecting").className = "active";
  if ($("#offline-demo").checked) {
    $("#connection-heading").textContent = "Waiting for a campaign member";
    $("#connection-copy").textContent =
      "Nobody with a copy is online. Keep this page open or return to the lobby; the campaign is not broken.";
    $("#retry-join").hidden = false;
    return;
  }
  $("#connection-heading").textContent = "Connecting to your group…";
  $("#connection-copy").textContent = "Simulating a member coming online.";
  joinTimer = setTimeout(() => {
    $("#connecting").className = "done";
    $("#syncing").className = "active";
    $("#connection-heading").textContent = "Syncing campaign…";
    $("#connection-copy").textContent =
      "Simulating the campaign becoming available on this device.";
    joinTimer = setTimeout(() => {
      $("#syncing").className = "done";
      $("#ready").className = "active";
      $("#connection-heading").textContent = "Your table is ready";
      $("#connection-copy").textContent =
        `${$("#player-name").value.trim()}, enter the demo when you're ready.`;
      $("#enter-table").hidden = false;
    }, 650);
  }, 650);
}
$("#join-form").addEventListener("submit", (event) => {
  event.preventDefault();
  connectDemo();
});
$("#retry-join").addEventListener("click", () => {
  $("#offline-demo").checked = false;
  connectDemo();
});
$("#cancel-join").addEventListener("click", () => {
  clearTimeout(joinTimer);
  $("#join-form").hidden = false;
  $("#join-status").hidden = true;
  $("#player-name").focus();
});

function creationStep() {
  $$(".creation-step").forEach((section) => {
    section.hidden = section.dataset.step !== String(step);
    section.disabled = section.hidden;
  });
  $$(".creation-steps li").forEach((li, index) => {
    if (index === step) li.setAttribute("aria-current", "step");
    else li.removeAttribute("aria-current");
  });
  $("#previous-step").hidden = step === 0;
  $("#step-caption").textContent = `Step ${step + 1} of 3`;
  $("#next-step").textContent = step === 2 ? "Enter demo table →" : "Continue →";
}
$("#character-form").addEventListener("submit", (event) => {
  event.preventDefault();
  if (step < 2) {
    step++;
    if (step === 2) {
      $("#review-name").textContent = $("#character-name").value.trim();
      const review = $("#character-review");
      review.replaceChildren();
      const fields = {
        pronouns: "Pronouns",
        ancestry: "Ancestry",
        community: "Community",
        background: "Background",
        weapon: "Weapon",
        armor: "Armor",
        supplies: "Supplies",
        appearance: "Appearance",
      };
      Object.entries(fields).forEach(([name, label]) => {
        const dt = document.createElement("dt");
        const dd = document.createElement("dd");
        dt.textContent = label;
        dd.textContent = $(`[name="${name}"]`).value || "Not specified";
        review.append(dt, dd);
      });
    }
    creationStep();
    return;
  }
  const name = $("#character-name").value.trim();
  $$("[data-character]").forEach((element) => {
    element.textContent = name;
  });
  $$("[data-initial]").forEach((element) => {
    element.textContent = name.charAt(0).toUpperCase();
  });
  $(".character-title > .portrait").textContent = name.charAt(0).toUpperCase();
  $("#kestrel-token").setAttribute("aria-label", `Select ${name} token`);
  $("#weapon-label").textContent = $('[name="weapon"]').value;
  $("#armor-label").textContent = $('[name="armor"]').value;
  $("#supplies-label").textContent = $('[name="supplies"]').value;
  showScreen("table");
  notify(`${name} is ready. Choose a Struggle or try a move.`);
});
$("#previous-step").addEventListener("click", () => {
  step--;
  creationStep();
});
creationStep();

function switchSheet(selected) {
  const play = selected === "play";
  $("#play-panel").hidden = !play;
  $("#growth-panel").hidden = play;
  $("#play-tab").setAttribute("aria-selected", String(play));
  $("#growth-tab").setAttribute("aria-selected", String(!play));
  $("#play-tab").tabIndex = play ? 0 : -1;
  $("#growth-tab").tabIndex = play ? -1 : 0;
}
$("#play-tab").addEventListener("click", () => switchSheet("play"));
$("#growth-tab").addEventListener("click", () => switchSheet("growth"));
$(".sheet-tabs").addEventListener("keydown", (event) => {
  if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
  event.preventDefault();
  const play =
    event.key === "Home" ||
    (event.key !== "End" && $("#play-tab").getAttribute("aria-selected") !== "true");
  switchSheet(play ? "play" : "growth");
  $(play ? "#play-tab" : "#growth-tab").focus();
});
$("#struggle-search").addEventListener("input", (event) => {
  const query = event.target.value.toLowerCase().trim();
  $$("[data-struggle]").forEach((button) => {
    button.hidden = !button.textContent.toLowerCase().includes(query);
  });
  $("#no-struggles").hidden = $$("[data-struggle]").some((button) => !button.hidden);
});
$("#resolve-struggle").addEventListener("click", () => {
  $("#struggle-active").hidden = true;
  $("#struggle-empty").hidden = false;
  const message = post("Struggle resolved · demo", $("#struggle-name").textContent);
  remember(() => {
    $("#struggle-active").hidden = false;
    $("#struggle-empty").hidden = true;
    message.remove();
  });
  notify("Struggle resolved in the demo. Undo is available.");
});
$("#bond-eligible").addEventListener("change", (event) => {
  const eligible = event.target.checked;
  $("#forge-bond").disabled = !eligible;
  $("#your-depth").textContent = eligible ? "3/3" : "2/3";
  $("#mira-depth").textContent = eligible ? "3/3" : "1/3";
  const bars = $$(".depth-pair progress");
  bars[0].value = eligible ? 3 : 2;
  bars[1].value = eligible ? 3 : 1;
  $("#bond-copy").textContent = eligible
    ? "Both sides are at full Depth. A Bond is available."
    : "A Bond needs full relationship Depth on both sides.";
});
$("#forge-bond").addEventListener("click", () => openDialog("bond-dialog"));
$("#bond-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const previous = $("#bond-copy").textContent;
  const message = post("A Bond with Mira · demo", $("#bond-description").value);
  $("#bond-copy").textContent = $("#bond-description").value;
  remember(() => {
    message.remove();
    $("#bond-copy").textContent = previous;
  });
  $("#bond-dialog").close();
  notify("Demo Bond added.");
});
$("#move-form").addEventListener("change", () => {
  $("#roll-move").textContent = `Preview roll +${$('[name="stat"]:checked').value} →`;
});
$("#move-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const outcome = $("#demo-result").value;
  const fixtures = {
    mixed: ["8", "You prevail, at a cost.", "Choose a consequence with your GM."],
    success: ["11", "You overcome the obstacle.", "A clean success in this demo."],
    miss: [
      "5",
      "Things go wrong.",
      "The GM makes a Move. This mockup does not automatically award XP.",
    ],
  };
  const [number, title, copy] = fixtures[outcome];
  $("#roll-number").textContent = number;
  $("#outcome-title").textContent = title;
  $("#outcome-copy").textContent =
    move === "Defy Danger" ? copy : "Illustrative outcome only; not the full rules for this move.";
  $("#consequence-options").hidden = outcome !== "mixed" || move !== "Defy Danger";
  $("#consequence-options").disabled = $("#consequence-options").hidden;
  $("#consequence-form").reset();
  $("#move-form").hidden = true;
  $("#move-outcome").hidden = false;
});
$("#consequence-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const choice = $("#consequence-options").hidden
    ? ""
    : ` — ${$('[name="consequence"]:checked').value}.`;
  const message = post(
    `${move} · ${$("#character-name").value.trim()} · scripted demo`,
    `Result ${$("#roll-number").textContent}.${choice}`,
    true,
  );
  remember(() => message.remove());
  $("#move-dialog").close();
  notify("Outcome posted to demo chat.");
});
$("#comfort-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const message = post(
    "Comfort or Support · demo",
    `You support ${$("#comfort-recipient").value}. Session use spent; reward choices are not simulated.`,
  );
  $("#comfort-status").textContent = "Used this session · preview still available";
  $("#comfort-status").dataset.spent = "true";
  remember(() => {
    message.remove();
    $("#comfort-status").textContent = "Available · choose a party member →";
    $("#comfort-status").dataset.spent = "false";
  });
  $("#comfort-dialog").close();
  notify("Session use spent. Undo is available.");
});
$("#weapon-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const previous = $("#weapon-label").textContent;
  const name = $("#signature-name").value.trim();
  $("#weapon-label").textContent = name;
  const message = post(
    "Signature Weapon · demo",
    `${name} · ${$('[name="base"]:checked').value} · ${$("#enhancement-one").value}, ${$("#enhancement-two").value}.`,
  );
  remember(() => {
    $("#weapon-label").textContent = previous;
    message.remove();
  });
  $("#weapon-dialog").close();
  switchSheet("growth");
  notify("Weapon added to demo inventory.");
});
$("#reflection-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const message = post("Session reflection · demo", $("#reflection-note").value);
  remember(() => message.remove());
  $("#session-dialog").close();
});
$("#chat-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const message = post($("#character-name").value.trim(), $("#chat-input").value);
  remember(() => message.remove());
  event.target.reset();
});

const toolDescriptions = {
  Select: "Select — choose a token to see its actions.",
  Pan: "Pan — map navigation is not simulated in this mockup.",
  Measure: "Measure — click the map to preview a distance marker.",
  Ping: "Ping — click the map to draw attention to a point.",
};
let tool = "Select";
$$("[data-tool]").forEach((button) =>
  button.addEventListener("click", () => {
    tool = button.dataset.tool;
    $$("[data-tool]").forEach((item) => item.setAttribute("aria-pressed", String(item === button)));
    $("#tool-description").textContent = toolDescriptions[tool];
  }),
);
$("#scene").addEventListener("click", (event) => {
  if (event.target.closest("button")) return;
  if (tool === "Ping" || tool === "Measure") {
    const rect = $("#scene").getBoundingClientRect();
    const marker = $("#map-ping");
    marker.style.left = `${event.clientX - rect.left}px`;
    marker.style.top = `${event.clientY - rect.top}px`;
    marker.hidden = false;
    marker.textContent = tool === "Ping" ? "◎" : "10 ft · demo";
    marker.style.fontSize = tool === "Ping" ? "50px" : "16px";
  }
});
$("#hide-tools").addEventListener("click", () => {
  $(".tools").hidden = !$(".tools").hidden;
  $("#hide-tools").textContent = $(".tools").hidden ? "Show tools" : "Hide tools";
});
$("#show-chat").addEventListener("click", () => $("#chat-panel").classList.toggle("chat-open"));
$("#close-chat").addEventListener("click", () => $("#chat-panel").classList.remove("chat-open"));
$$(".map-token").forEach((button) =>
  button.addEventListener("click", () => {
    $$(".map-token").forEach((token) => token.classList.toggle("selected", token === button));
    $("#scene-feedback").hidden = false;
    $("#scene-feedback").textContent =
      `${button.querySelector(".token-name").textContent} selected · try a move from the character sheet.`;
  }),
);
$("#place-token").addEventListener("click", () => {
  $("#kestrel-token").style.left = "46%";
  $("#kestrel-token").style.top = "66%";
  remember(() => {
    $("#kestrel-token").style.left = "";
    $("#kestrel-token").style.top = "";
  });
  notify("Your token is on the scene. Undo is available.");
});
function runTour() {
  const tour = [
    [
      "lobby",
      "Start or join from the lobby. Try the empty-campaign view, a demo invite, or character creation.",
    ],
    [
      "table",
      "At the table keeps health, conditions and common moves close. Try an HP button or Defy Danger.",
    ],
    [
      "table",
      "Choose a Struggle directly from the sheet. Search the examples, then explore its track and notes.",
    ],
    [
      "table",
      "Growth & gear shows party eligibility and equipment. Toggle the eligible-state preview to try a Bond.",
    ],
  ];
  const [target, copy] = tour[tourStep];
  showScreen(target);
  if (tourStep === 3) switchSheet("growth");
  $("#tour-copy").textContent = copy;
  $("#tour-next").textContent = tourStep === 3 ? "Finish tour" : "Next →";
  openDialog("tour-dialog");
}
$("#tour-next").addEventListener("click", () => {
  if (tourStep === 3) {
    $("#tour-dialog").close();
    return;
  }
  tourStep++;
  runTour();
});
