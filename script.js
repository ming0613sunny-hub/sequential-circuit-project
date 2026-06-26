const stateBits = {
  A: "00",
  B: "01",
  C: "11",
  D: "10"
};

const exampleRows = [
  ["A", "0", "A", "0"],
  ["A", "1", "B", "0"],
  ["B", "0", "C", "1"],
  ["B", "1", "A", "0"],
  ["C", "0", "A", "1"],
  ["C", "1", "C", "1"]
];

const grayRows = ["00", "01", "11", "10"];
const xValues = ["0", "1"];
const variableOrder = ["QA", "QB", "X"];

const stateTable = document.querySelector("#stateTable tbody");
const equationBody = document.querySelector("#equationBody");
const kmapSelect = document.querySelector("#kmapSelect");
const kmapTable = document.querySelector("#kmapTable");
const kmapNote = document.querySelector("#kmapNote");
const formulaBox = document.querySelector("#formulaBox");
const diagram = document.querySelector("#diagram");
const diagramEquationSummary = document.querySelector("#diagramEquationSummary");

function makeCell(value) {
  const td = document.createElement("td");
  td.contentEditable = "true";
  td.textContent = value;
  return td;
}

function addRow(values = ["A", "0", "A", "0"]) {
  const tr = document.createElement("tr");
  values.forEach((value) => tr.appendChild(makeCell(value)));
  stateTable.appendChild(tr);
}

function loadExample() {
  stateTable.innerHTML = "";
  exampleRows.forEach(addRow);
  document.querySelector("#inputVars").value = "X";
  document.querySelector("#outputVars").value = "Z";
  document.querySelector("input[name='model'][value='Mealy']").checked = true;
  document.querySelector("input[name='ffType'][value='JK']").checked = true;
  generate();
}

function readRows() {
  return Array.from(stateTable.rows)
    .map((row) => Array.from(row.cells).map((cell) => cell.textContent.trim().toUpperCase()))
    .filter((row) => row.every(Boolean));
}

function jkExcitation(q, nextQ, inputName) {
  if (q === "0" && nextQ === "0") return inputName === "J" ? "0" : "X";
  if (q === "0" && nextQ === "1") return inputName === "J" ? "1" : "X";
  if (q === "1" && nextQ === "0") return inputName === "J" ? "X" : "1";
  if (q === "1" && nextQ === "1") return inputName === "J" ? "X" : "0";
  return "X";
}

function buildMaps(rows, ffType) {
  const maps = {};
  const names = ffType === "JK" ? ["JA", "KA", "JB", "KB"] : ["DA", "DB"];
  names.forEach((name) => {
    maps[name] = {};
    grayRows.forEach((ab) => xValues.forEach((x) => maps[name][ab + x] = "X"));
  });

  rows.forEach(([present, x, next]) => {
    const current = stateBits[present];
    const nextBits = stateBits[next];
    if (!current || !nextBits || !["0", "1"].includes(x)) return;

    const key = current + x;
    const qa = current[0];
    const qb = current[1];
    const nextQa = nextBits[0];
    const nextQb = nextBits[1];

    if (ffType === "JK") {
      maps.JA[key] = jkExcitation(qa, nextQa, "J");
      maps.KA[key] = jkExcitation(qa, nextQa, "K");
      maps.JB[key] = jkExcitation(qb, nextQb, "J");
      maps.KB[key] = jkExcitation(qb, nextQb, "K");
    } else {
      maps.DA[key] = nextQa;
      maps.DB[key] = nextQb;
    }
  });

  return maps;
}

function combineTerms(a, b) {
  let diff = 0;
  let combined = "";
  for (let i = 0; i < a.length; i++) {
    if (a[i] === b[i]) {
      combined += a[i];
    } else {
      diff++;
      combined += "-";
    }
  }
  return diff === 1 ? combined : null;
}

function covers(term, key) {
  return term.split("").every((char, i) => char === "-" || char === key[i]);
}

function termCost(term) {
  return term.replaceAll("-", "").length;
}

function simplify(map) {
  const ones = Object.entries(map).filter(([, value]) => value === "1").map(([key]) => key);
  const dontCares = Object.entries(map).filter(([, value]) => value === "X").map(([key]) => key);
  if (ones.length === 0) return "0";

  let groups = [...new Set([...ones, ...dontCares])];
  let primeImplicants = [];
  let changed = true;

  while (changed) {
    changed = false;
    const used = new Set();
    const next = new Set();

    for (let i = 0; i < groups.length; i++) {
      for (let j = i + 1; j < groups.length; j++) {
        const combined = combineTerms(groups[i], groups[j]);
        if (combined) {
          used.add(groups[i]);
          used.add(groups[j]);
          next.add(combined);
          changed = true;
        }
      }
    }

    groups.forEach((term) => {
      if (!used.has(term)) primeImplicants.push(term);
    });

    groups = [...next];
  }

  primeImplicants = [...new Set(primeImplicants)]
    .filter((term) => ones.some((one) => covers(term, one)));

  let remaining = new Set(ones);
  const selected = [];

  while (remaining.size) {
    let best = null;
    let bestScore = -1;
    primeImplicants.forEach((term) => {
      const covered = [...remaining].filter((one) => covers(term, one)).length;
      const score = covered * 10 - termCost(term);
      if (score > bestScore) {
        best = term;
        bestScore = score;
      }
    });

    selected.push(best);
    [...remaining].forEach((one) => {
      if (covers(best, one)) remaining.delete(one);
    });
  }

  return selected
    .sort((a, b) => termCost(a) - termCost(b))
    .map(termToExpression)
    .join(" + ");
}

function termToExpression(term) {
  const parts = term.split("").map((char, index) => {
    if (char === "-") return "";
    return variableOrder[index] + (char === "0" ? "'" : "");
  }).filter(Boolean);
  return parts.length ? parts.join("") : "1";
}

function renderEquations(maps, ffType, selectedKmap) {
  const labels = ffType === "JK"
    ? [
      ["FF for QA", "JA"],
      ["", "KA"],
      ["FF for QB", "JB"],
      ["", "KB"]
    ]
    : [
      ["FF for QA", "DA"],
      ["FF for QB", "DB"]
    ];

  equationBody.innerHTML = "";
  labels.forEach(([ff, input]) => {
    const tr = document.createElement("tr");
    [ff, input, simplify(maps[input])].forEach((value) => {
      const td = document.createElement("td");
      td.textContent = value;
      tr.appendChild(td);
    });
    equationBody.appendChild(tr);
  });

  kmapSelect.innerHTML = "";
  labels.forEach(([, input]) => {
    const option = document.createElement("option");
    option.value = input;
    option.textContent = input;
    kmapSelect.appendChild(option);
  });

  const validInputs = labels.map(([, input]) => input);
  kmapSelect.value = validInputs.includes(selectedKmap) ? selectedKmap : validInputs[0];
}

function renderKmap(maps, selectedKmap = kmapSelect.value) {
  const selected = maps[selectedKmap] ? selectedKmap : Object.keys(maps)[0];
  const map = maps[selected];
  const groups = getKmapGroups(map);
  kmapSelect.value = selected;
  kmapTable.innerHTML = "";

  const head = document.createElement("tr");
  ["QAQB \\ X", "0", "1"].forEach((label) => {
    const th = document.createElement("th");
    th.textContent = label;
    head.appendChild(th);
  });
  kmapTable.appendChild(head);

  grayRows.forEach((ab) => {
    const tr = document.createElement("tr");
    const rowHead = document.createElement("th");
    rowHead.textContent = ab;
    tr.appendChild(rowHead);

    xValues.forEach((x) => {
      const td = document.createElement("td");
      const key = ab + x;
      td.textContent = map[ab + x];
      td.dataset.key = key;
      tr.appendChild(td);
    });
    kmapTable.appendChild(tr);
  });

  kmapNote.textContent = `${selected} K-map: next-state logic uses QA, QB, X.`;
  formulaBox.textContent = `(Simplified) ${selected} = ${simplify(map)}`;
  renderKmapGroupOverlays(groups);
}

function getKmapGroups(map) {
  const groups = [];
  const keys = Object.keys(map);
  const ones = keys.filter((key) => map[key] === "1");
  const usable = keys.filter((key) => map[key] === "1" || map[key] === "X");
  const covered = new Set();

  ones.forEach((one) => {
    if (covered.has(one)) return;
    const neighbor = usable
      .filter((key) => key !== one && differsByOneBit(one, key))
      .sort((a, b) => (map[b] === "1") - (map[a] === "1"))[0];
    if (neighbor) {
      groups.push([one, neighbor]);
      covered.add(one);
      if (map[neighbor] === "1") covered.add(neighbor);
    } else {
      groups.push([one]);
      covered.add(one);
    }
  });

  return groups;
}

function renderKmapGroupOverlays(groups) {
  const wrap = kmapTable.parentElement;
  wrap.querySelectorAll(".kmap-group-overlay").forEach((overlay) => overlay.remove());

  requestAnimationFrame(() => {
    const wrapRect = wrap.getBoundingClientRect();
    groups.forEach((group, index) => {
      const cells = group
        .map((key) => kmapTable.querySelector(`td[data-key="${key}"]`))
        .filter(Boolean);
      if (!cells.length) return;

      const rects = cells.map((cell) => cell.getBoundingClientRect());
      const left = Math.min(...rects.map((rect) => rect.left)) - wrapRect.left + 5;
      const top = Math.min(...rects.map((rect) => rect.top)) - wrapRect.top + 5;
      const right = Math.max(...rects.map((rect) => rect.right)) - wrapRect.left - 5;
      const bottom = Math.max(...rects.map((rect) => rect.bottom)) - wrapRect.top - 5;

      const overlay = document.createElement("div");
      overlay.className = "kmap-group-overlay";
      overlay.style.left = `${left}px`;
      overlay.style.top = `${top}px`;
      overlay.style.width = `${right - left}px`;
      overlay.style.height = `${bottom - top}px`;
      overlay.style.borderStyle = group.some((key) => kmapTable.querySelector(`td[data-key="${key}"]`)?.textContent === "X")
        ? "dashed"
        : "solid";
      overlay.style.zIndex = String(3 + index);
      wrap.appendChild(overlay);
    });
  });
}

function differsByOneBit(a, b) {
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) diff++;
  }
  return diff === 1;
}

function drawCircuitDiagramOld(equations, modelName, ffType) {
  const isJK = ffType === "JK";
  const ffTitle = isJK ? "JK" : "D";
  const leftInputs = isJK ? ["JA", "KA"] : ["DA"];
  const rightInputs = isJK ? ["JB", "KB"] : ["DB"];

  diagram.innerHTML = `
    <defs>
      <marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
        <path d="M 0 0 L 10 5 L 0 10 Z" fill="#111"></path>
      </marker>
    </defs>

    <rect x="8" y="8" width="544" height="372" fill="#fff" stroke="#222" stroke-width="1.5"></rect>
    <text x="20" y="28" font-size="11" font-weight="700">Sequential Circuit Diagram</text>

    <text x="22" y="64" font-size="11" font-weight="700">X</text>
    <path d="M 40 60 H 512" stroke="#111" stroke-width="2" fill="none" marker-end="url(#arrow)"></path>
    <circle cx="98" cy="60" r="3" fill="black"></circle>

    <text x="22" y="100" font-size="11" font-weight="700">X'</text>
    <path d="M 98 60 V 88 H 70" stroke="#111" stroke-width="2" fill="none"></path>
    <polygon points="70,80 70,96 88,88" fill="#fff" stroke="#111" stroke-width="1.5"></polygon>
    <circle cx="92" cy="88" r="3" fill="#fff" stroke="#111" stroke-width="1.5"></circle>
    <text x="72" y="76" font-size="9">NOT</text>
    <path d="M 95 88 H 512" stroke="#111" stroke-width="2" fill="none" marker-end="url(#arrow)"></path>
    <circle cx="170" cy="88" r="3" fill="black"></circle>

    <rect x="216" y="118" width="82" height="92" fill="#fff" stroke="#111" stroke-width="1.8"></rect>
    <text x="247" y="140" font-size="12" text-anchor="middle">${ffTitle}</text>
    <text x="247" y="156" font-size="11" text-anchor="middle">Flip-Flop</text>
    <text x="224" y="178" font-size="10">${leftInputs[0]}</text>
    <text x="224" y="198" font-size="10">${leftInputs[1] || ""}</text>
    <text x="276" y="178" font-size="10">QA</text>
    <text x="276" y="198" font-size="10">QA'</text>
    <text x="247" y="223" font-size="10" text-anchor="middle">CLK</text>

    <rect x="362" y="118" width="82" height="92" fill="#fff" stroke="#111" stroke-width="1.8"></rect>
    <text x="393" y="140" font-size="12" text-anchor="middle">${ffTitle}</text>
    <text x="393" y="156" font-size="11" text-anchor="middle">Flip-Flop</text>
    <text x="370" y="178" font-size="10">${rightInputs[0]}</text>
    <text x="370" y="198" font-size="10">${rightInputs[1] || ""}</text>
    <text x="422" y="178" font-size="10">QB</text>
    <text x="422" y="198" font-size="10">QB'</text>
    <text x="393" y="223" font-size="10" text-anchor="middle">CLK</text>

    <path d="M 172 168 H 216" stroke="#111" stroke-width="2" fill="none" marker-end="url(#arrow)"></path>
    <path d="M 172 188 H 216" stroke="#111" stroke-width="2" fill="none" marker-end="url(#arrow)"></path>
    <path d="M 318 168 H 362" stroke="#111" stroke-width="2" fill="none" marker-end="url(#arrow)"></path>
    <path d="M 318 188 H 362" stroke="#111" stroke-width="2" fill="none" marker-end="url(#arrow)"></path>

    <path d="M 40 342 H 468" stroke="#111" stroke-width="2" fill="none"></path>
    <text x="42" y="334" font-size="11" font-weight="700">CLK</text>
    <path d="M 248 342 V 210" stroke="#111" stroke-width="2" fill="none"></path>
    <path d="M 394 342 V 210" stroke="#111" stroke-width="2" fill="none"></path>
    <circle cx="248" cy="342" r="3" fill="black"></circle>
    <circle cx="394" cy="342" r="3" fill="black"></circle>

    <path d="M 298 168 H 326 V 92 H 170 V 168 H 154" stroke="#111" stroke-width="2" fill="none"></path>
    <circle cx="326" cy="168" r="3" fill="black"></circle>
    <circle cx="170" cy="168" r="3" fill="black"></circle>

    <path d="M 444 168 H 474 V 70 H 98 V 136 H 154" stroke="#111" stroke-width="2" fill="none"></path>
    <circle cx="474" cy="168" r="3" fill="black"></circle>
    <circle cx="98" cy="136" r="3" fill="black"></circle>

    <path d="M 298 194 H 326 V 260 H 154 V 188" stroke="#111" stroke-width="2" fill="none"></path>
    <circle cx="326" cy="194" r="3" fill="black"></circle>
    <circle cx="154" cy="188" r="3" fill="black"></circle>

    <path d="M 444 194 H 474 V 250 H 318 V 188" stroke="#111" stroke-width="2" fill="none"></path>
    <circle cx="474" cy="194" r="3" fill="black"></circle>
    <circle cx="318" cy="188" r="3" fill="black"></circle>

    <path d="M 136 246 H 164 V 274 H 136 C 150 264 150 256 136 246 Z" fill="#fff" stroke="#111" stroke-width="1.8"></path>
    <text x="146" y="264" font-size="9" font-weight="700">AND</text>
    <path d="M 98 60 V 252 H 136" stroke="#111" stroke-width="2" fill="none"></path>
    <path d="M 170 88 V 268 H 136" stroke="#111" stroke-width="2" fill="none"></path>
    <circle cx="98" cy="252" r="3" fill="black"></circle>
    <circle cx="170" cy="268" r="3" fill="black"></circle>

    <path d="M 82 296 C 104 282 128 286 146 306 C 128 326 104 330 82 316 C 94 306 94 306 82 296 Z" fill="#fff" stroke="#111" stroke-width="1.8"></path>
    <text x="110" y="310" font-size="10" font-weight="700">OR</text>
    <path d="M 164 260 H 184 V 302 H 144" stroke="#111" stroke-width="2" fill="none" marker-end="url(#arrow)"></path>
    <path d="M 474 250 V 316 H 144" stroke="#111" stroke-width="2" fill="none" marker-end="url(#arrow)"></path>

    <path d="M 404 284 H 432 V 312 H 404 C 418 302 418 294 404 284 Z" fill="#fff" stroke="#111" stroke-width="1.8"></path>
    <text x="414" y="302" font-size="9" font-weight="700">AND</text>
    <path d="M 326 194 V 290 H 404" stroke="#111" stroke-width="2" fill="none"></path>
    <path d="M 474 194 V 306 H 404" stroke="#111" stroke-width="2" fill="none"></path>
    <circle cx="326" cy="290" r="3" fill="black"></circle>
    <circle cx="474" cy="306" r="3" fill="black"></circle>

    <path d="M 452 304 C 474 290 500 294 520 314 C 500 334 474 338 452 324 C 464 314 464 314 452 304 Z" fill="#fff" stroke="#111" stroke-width="1.8"></path>
    <text x="482" y="318" font-size="10" font-weight="700">OR</text>
    <path d="M 432 298 H 456" stroke="#111" stroke-width="2" fill="none"></path>
    <path d="M 444 168 H 462 V 322 H 456" stroke="#111" stroke-width="2" fill="none"></path>
    <circle cx="462" cy="168" r="3" fill="black"></circle>
    <path d="M 520 314 H 542" stroke="#111" stroke-width="2" fill="none" marker-end="url(#arrow)"></path>
    <text x="544" y="318" font-size="12" font-weight="700">Z</text>

    <text x="20" y="360" font-size="9">Model: ${modelName} Model</text>
    <text x="20" y="374" font-size="9">Signals: X, X', QA, QB, CLK, Z</text>
    <text x="196" y="240" font-size="8">${leftInputs[0]}=${equations[leftInputs[0]] || "0"}</text>
    <text x="196" y="252" font-size="8">${leftInputs[1] ? `${leftInputs[1]}=${equations[leftInputs[1]] || "0"}` : ""}</text>
    <text x="342" y="240" font-size="8">${rightInputs[0]}=${equations[rightInputs[0]] || "0"}</text>
    <text x="342" y="252" font-size="8">${rightInputs[1] ? `${rightInputs[1]}=${equations[rightInputs[1]] || "0"}` : ""}</text>
  `;
}

function drawCircuitDiagram(equations, modelName, ffType) {
  const isJK = ffType === "JK";
  const ffTitle = isJK ? "JK" : "D";
  const leftInputs = isJK ? ["JA", "KA"] : ["DA"];
  const rightInputs = isJK ? ["JB", "KB"] : ["DB"];
  const leftSecondPin = isJK ? `<text class="label" x="254" y="202" font-size="10">${leftInputs[1]}</text>` : "";
  const rightSecondPin = isJK ? `<text class="label" x="419" y="202" font-size="10">${rightInputs[1]}</text>` : "";
  const leftSecondWire = isJK ? `
    <path class="wire" d="M 147 326 H 225 V 196 H 245" marker-end="url(#arrow)"></path>
    <path class="wire" d="M 340 196 H 410" marker-end="url(#arrow)"></path>
    <path class="wire" d="M 382 196 V 338 H 92"></path>
    <circle class="dot" cx="382" cy="196" r="3"></circle>
  ` : "";
  const rightSecondWire = isJK ? `
    <path class="wire" d="M 505 196 H 545 V 308 H 520"></path>
    <circle class="dot" cx="545" cy="196" r="3"></circle>
    <circle class="dot" cx="545" cy="308" r="3"></circle>
  ` : "";
  const firstInputWire = isJK
    ? `<path class="wire" d="M 176 270 H 212 V 171 H 245" marker-end="url(#arrow)"></path>`
    : `<path class="wire" d="M 188 270 H 214 V 171 H 245" marker-end="url(#arrow)"></path>`;
  const middleInputWire = isJK
    ? `<path class="wire" d="M 372 171 V 248 H 145"></path>
    <circle class="dot" cx="372" cy="171" r="3"></circle>`
    : "";
  const leftLogicToOr = isJK
    ? `<path class="wire" d="M 188 270 H 204 V 314 H 92"></path>`
    : `<path class="wire" d="M 188 270 H 204 V 306 H 94"></path>
    <path class="wire" d="M 170 88 V 338 H 92"></path>
    <circle class="dot" cx="170" cy="338" r="3"></circle>`;
  const lowerOrFeed = isJK
    ? `<path class="wire" d="M 147 326 H 570"></path>`
    : `<path class="wire" d="M 147 326 H 218 V 338 H 570"></path>`;
  const equationLabelBlock = buildDiagramEquationLabels(equations, isJK);

  diagram.setAttribute("viewBox", "0 0 660 420");
  diagram.innerHTML = `
    <defs>
      <marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
        <path d="M 0 0 L 10 5 L 0 10 Z" fill="#111"></path>
      </marker>
    </defs>
    <style>
      .wire { stroke: #111; stroke-width: 1.8; fill: none; stroke-linecap: square; stroke-linejoin: miter; }
      .box { fill: #fff; stroke: #111; stroke-width: 1.8; }
      .gate { fill: #fff; stroke: #111; stroke-width: 1.8; }
      .dot { fill: #111; }
      .label { font-family: Arial, Helvetica, sans-serif; fill: #111; }
      .eq-label { font-family: Arial, Helvetica, sans-serif; fill: #005bd3; }
    </style>

    <rect x="10" y="10" width="640" height="392" fill="#fff" stroke="#222" stroke-width="1.5"></rect>
    <text class="label" x="24" y="30" font-size="11" font-weight="700">Sequential Circuit Diagram</text>

    <text class="label" x="25" y="62" font-size="11" font-weight="700">X</text>
    <path class="wire" d="M 55 58 H 600" marker-end="url(#arrow)"></path>
    <circle class="dot" cx="115" cy="58" r="3"></circle>

    <text class="label" x="25" y="92" font-size="11" font-weight="700">X'</text>
    <path class="wire" d="M 115 58 V 88 H 82"></path>
    <polygon points="82,80 82,96 100,88" fill="#fff" stroke="#111" stroke-width="1.5"></polygon>
    <circle cx="105" cy="88" r="3" fill="#fff" stroke="#111" stroke-width="1.5"></circle>
    <text class="label" x="86" y="76" font-size="9">NOT</text>
    <path class="wire" d="M 108 88 H 600" marker-end="url(#arrow)"></path>
    <circle class="dot" cx="170" cy="88" r="3"></circle>

    ${equationLabelBlock}

    <rect class="box" x="245" y="130" width="95" height="100"></rect>
    <text class="label" x="292" y="154" font-size="12" text-anchor="middle">${ffTitle}</text>
    <text class="label" x="292" y="169" font-size="10" text-anchor="middle">Flip-Flop</text>
    <text class="label" x="254" y="176" font-size="10">${leftInputs[0]}</text>
    ${leftSecondPin}
    <text class="label" x="312" y="176" font-size="10">QA</text>
    <text class="label" x="312" y="202" font-size="10">QA'</text>
    <text class="label" x="292" y="244" font-size="10" text-anchor="middle">CLK</text>

    <rect class="box" x="410" y="130" width="95" height="100"></rect>
    <text class="label" x="457" y="154" font-size="12" text-anchor="middle">${ffTitle}</text>
    <text class="label" x="457" y="169" font-size="10" text-anchor="middle">Flip-Flop</text>
    <text class="label" x="419" y="176" font-size="10">${rightInputs[0]}</text>
    ${rightSecondPin}
    <text class="label" x="477" y="176" font-size="10">QB</text>
    <text class="label" x="477" y="202" font-size="10">QB'</text>
    <text class="label" x="457" y="244" font-size="10" text-anchor="middle">CLK</text>

    ${firstInputWire}
    ${leftSecondWire}
    <path class="wire" d="M 340 171 H 410" marker-end="url(#arrow)"></path>
    ${middleInputWire}

    <path class="wire" d="M 60 370 H 575"></path>
    <text class="label" x="60" y="360" font-size="11" font-weight="700">CLK</text>
    <path class="wire" d="M 292 370 V 230"></path>
    <path class="wire" d="M 457 370 V 230"></path>
    <circle class="dot" cx="292" cy="370" r="3"></circle>
    <circle class="dot" cx="457" cy="370" r="3"></circle>

    <path class="wire" d="M 115 58 V 260 H 145"></path>
    <path class="wire" d="M 170 88 V 278 H 145"></path>
    <circle class="dot" cx="115" cy="260" r="3"></circle>
    <circle class="dot" cx="170" cy="278" r="3"></circle>

    <path class="wire" d="M 505 171 H 590" marker-end="url(#arrow)"></path>
    <text class="label" x="602" y="175" font-size="10" font-weight="700">QB</text>
    <path class="wire" d="M 535 171 V 292 H 520"></path>
    <circle class="dot" cx="535" cy="171" r="3"></circle>
    <circle class="dot" cx="535" cy="292" r="3"></circle>
    ${rightSecondWire}

    <path class="gate" d="M 145 258 H 166 C 188 258 188 282 166 282 H 145 Z"></path>
    <text class="label" x="157" y="274" font-size="9" font-weight="700">AND</text>
    ${leftLogicToOr}

    <path class="gate" d="M 82 316 C 105 302, 128 306, 147 326 C 128 346, 105 350, 82 336 C 94 326, 94 326, 82 316 Z"></path>
    <text class="label" x="110" y="331" font-size="10" font-weight="700">OR</text>

    <path class="gate" d="M 520 286 H 546 C 568 286 568 314 546 314 H 520 Z"></path>
    <text class="label" x="532" y="304" font-size="9" font-weight="700">AND</text>

    <path class="gate" d="M 570 310 C 592 296, 616 300, 635 326 C 616 352, 592 356, 570 342 C 582 326, 582 326, 570 310 Z"></path>
    <text class="label" x="602" y="330" font-size="10" font-weight="700">OR</text>
    <path class="wire" d="M 566 300 H 576 V 318 H 574"></path>
    ${lowerOrFeed}
    <path class="wire" d="M 635 326 H 646" marker-end="url(#arrow)"></path>
    <text class="label" x="648" y="330" font-size="12" font-weight="700">Z</text>

    <text class="label" x="24" y="386" font-size="8">Model: ${modelName} Model</text>
    <text class="label" x="24" y="397" font-size="8">Signals: X, X', QA, QB, CLK, Z</text>
  `;
}

function renderDiagramEquationSummary(equations, ffType) {
  const names = ffType === "JK" ? ["JA", "KA", "JB", "KB"] : ["DA", "DB"];
  diagramEquationSummary.textContent = `Output 2 uses: ${names
    .map((name) => `${name} = ${equations[name] || "0"}`)
    .join(" ; ")}`;
}

function buildDiagramEquationLabels(equations, isJK) {
  const rows = isJK
    ? [
      ["JA", equations.JA || "0", "JB", equations.JB || "0"],
      ["KA", equations.KA || "0", "KB", equations.KB || "0"]
    ]
    : [
      ["DA", equations.DA || "0", "DB", equations.DB || "0"]
    ];

  const rowSvg = rows.map((row, index) => {
    const y = 108 + index * 14;
    return `
      <text class="eq-label" x="232" y="${y}" font-size="9">${row[0]} = ${escapeSvgText(row[1])}</text>
      <text class="eq-label" x="412" y="${y}" font-size="9">${row[2]} = ${escapeSvgText(row[3])}</text>
    `;
  }).join("");

  const height = isJK ? 39 : 26;
  return `
    <rect x="220" y="92" width="350" height="${height}" rx="3" fill="#fff" stroke="#8aa7d6" stroke-width="1"></rect>
    <text class="eq-label" x="230" y="103" font-size="8" font-weight="700">Input Equations from Output 1</text>
    ${rowSvg}
  `;
}

function escapeSvgText(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function generate(selectedKmap = kmapSelect.value) {
  const ffType = document.querySelector("input[name='ffType']:checked").value;
  const modelName = document.querySelector("input[name='model']:checked").value;
  const rows = readRows();
  const maps = buildMaps(rows, ffType);
  const equations = {};

  Object.keys(maps).forEach((key) => {
    equations[key] = simplify(maps[key]);
  });

  renderEquations(maps, ffType, selectedKmap);
  renderKmap(maps, kmapSelect.value);
  drawCircuitDiagram(equations, modelName, ffType);
  renderDiagramEquationSummary(equations, ffType);
}

function exportReport() {
  window.print();
}

document.querySelector("#addRow").addEventListener("click", () => addRow());
document.querySelector("#clearTable").addEventListener("click", () => stateTable.innerHTML = "");
document.querySelector("#loadExample").addEventListener("click", loadExample);
document.querySelector("#generate").addEventListener("click", generate);
document.querySelector("#exportReport").addEventListener("click", exportReport);
kmapSelect.addEventListener("change", () => generate(kmapSelect.value));
document.querySelectorAll("input[name='model'], input[name='ffType']").forEach((input) => {
  input.addEventListener("change", () => generate(kmapSelect.value));
});

loadExample();
