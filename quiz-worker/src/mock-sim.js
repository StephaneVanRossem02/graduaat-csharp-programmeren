// "Jij bent de mock server" (Testing & Security, les 10).
// Dit bestand bootst twee dingen na, zonder netwerk:
//   1. Mockoon: routes, responses met rules op een query parameter, status, body en latency.
//   2. ShippingClient uit de les + een xUnit-test met FluentAssertions.
// De server rekent hiermee de uitkomst van elke test uit. Zo zijn het juiste antwoord bij
// "voorspel" en de beoordeling bij "configureer" altijd hetzelfde gedrag.
//
// Gedrag dat we nabootsen (zoals in de les):
//   - Mockoon draait niet        -> HttpRequestException (geen verbinding)
//   - geen route op methode+pad  -> Mockoon geeft 404
//   - eerste route die past wint, een tweede route op hetzelfde pad wordt nooit bereikt
//   - binnen de route: de eerste response waarvan de rule klopt (hoofdlettergevoelig),
//     anders de standaardresponse (de eerste, met de blauwe vlag). Responses zonder rule
//     doen niet mee aan het zoeken, behalve als standaardresponse.
//   - latency >= HttpClient.Timeout -> TaskCanceledException (standaard timeout 100 s)
//   - status buiten 2xx          -> EnsureSuccessStatusCode gooit HttpRequestException
//   - lege body of "tarief": "gratis" -> JsonSerializer gooit JsonException
//   - ontbrekend veld            -> standaardwaarde (0 of "")

export const PATH = "/api/verzending";
const DEFAULT_TIMEOUT = 100;

export const BODIES = {
  antwerpen: { label: "JSON Antwerpen (6.99, DHL)", json: '{ "bestemming": "Antwerpen", "tarief": 6.99, "vervoerder": "DHL" }', data: { tarief: 6.99, vervoerder: "DHL" } },
  brussel: { label: "JSON Brussel (4.49, bpost)", json: '{ "bestemming": "Brussel", "tarief": 4.49, "vervoerder": "bpost" }', data: { tarief: 4.49, vervoerder: "bpost" } },
  leeg: { label: "leeg", json: "", data: null },
  gratis: { label: "tarief is tekst", json: '{ "tarief": "gratis", "vervoerder": "DHL" }', data: "bad" },
  negatief: { label: "negatief tarief", json: '{ "tarief": -5, "vervoerder": "DHL" }', data: { tarief: -5, vervoerder: "DHL" } },
  prijs: { label: "veld heet prijs", json: '{ "prijs": 6.99, "vervoerder": "DHL" }', data: { vervoerder: "DHL" } },
};

export const OUTCOMES = {
  green: "Groen: de test slaagt",
  HttpRequestException: "Rood: de test krijgt een HttpRequestException",
  TaskCanceledException: "Rood: de test krijgt een TaskCanceledException",
  JsonException: "Rood: de test krijgt een JsonException",
  assert: "Rood: geen exception, maar een waarde klopt niet (de assert faalt)",
  nothrow: "Rood: geen exception, terwijl de test er een verwacht",
};

function response(body, status = 200, rule = null, latency = 0) {
  return { status, body, rule, latency };
}

function route(...responses) {
  return { method: "GET", path: PATH, responses };
}

// Wat Mockoon teruggeeft voor deze request, of null als er geen verbinding is.
export function serve(config, destination) {
  if (!config.running) {
    return null;
  }
  const found = config.routes.find((r) => r.method === "GET" && r.path === PATH);
  if (!found || found.responses.length === 0) {
    return { status: 404, body: "leeg", latency: 0, index: -1, route: -1 };
  }
  const routeIndex = config.routes.indexOf(found);
  let index = found.responses.findIndex((r) => r.rule && r.rule.param === "bestemming" && r.rule.value === destination);
  if (index < 0) {
    index = 0;
  }
  const chosen = found.responses[index];
  return { status: chosen.status, body: chosen.body, latency: chosen.latency || 0, index, route: routeIndex };
}

// ShippingClient.GetShippingRateAsync + de test. Geeft terug wat er gebeurde en of de test groen is.
export function runTest(config, test) {
  const timeoutMs = (test.timeout || DEFAULT_TIMEOUT) * 1000;
  const served = serve(config, test.destination);
  let happened;
  let detail;
  let value = null;
  let ms = 5;

  if (!served) {
    happened = "HttpRequestException";
    detail = "Geen verbinding: Mockoon draait niet.";
  } else if (served.latency >= timeoutMs) {
    happened = "TaskCanceledException";
    ms = timeoutMs;
    detail = `Mockoon wacht ${served.latency} ms, HttpClient geeft het op na ${timeoutMs} ms.`;
  } else {
    ms = Math.max(5, served.latency);
    if (served.status < 200 || served.status > 299) {
      happened = "HttpRequestException";
      detail = `Mockoon geeft status ${served.status}: EnsureSuccessStatusCode gooit een exception.`;
    } else {
      const body = BODIES[served.body];
      if (!body.data || body.data === "bad") {
        happened = "JsonException";
        detail = body.data ? "Het tarief is tekst, geen getal: de JSON past niet op double Tarief." : "Status 200 met een lege body: er is geen JSON om te lezen.";
      } else {
        happened = "ok";
        value = { tarief: body.data.tarief ?? 0, vervoerder: body.data.vervoerder ?? "" };
        detail = `ShippingClient geeft Tarief = ${value.tarief}, Vervoerder = "${value.vervoerder}".`;
      }
    }
  }

  let outcome;
  const expect = test.expect;
  if (expect.kind === "throws") {
    if (happened === expect.type) {
      outcome = "green";
    } else if (happened === "ok") {
      outcome = "nothrow";
      detail += ` De test verwacht een ${expect.type}.`;
    } else {
      outcome = happened;
      detail += ` De test verwacht een ${expect.type}.`;
    }
  } else if (happened !== "ok") {
    outcome = happened;
  } else {
    const wrong = [];
    if (expect.tarief !== undefined && value.tarief !== expect.tarief) {
      wrong.push(`Tarief is ${value.tarief}, verwacht ${expect.tarief}`);
    }
    if (expect.vervoerder !== undefined && value.vervoerder !== expect.vervoerder) {
      wrong.push(`Vervoerder is "${value.vervoerder}", verwacht "${expect.vervoerder}"`);
    }
    if (wrong.length) {
      outcome = "assert";
      detail += " " + wrong.join(". ") + ".";
    } else {
      outcome = "green";
    }
  }
  return { name: test.name, outcome, green: outcome === "green", happened, detail, ms, served };
}

// --- De tests uit de les ---------------------------------------------------------------

export const TESTS = {
  valid: {
    name: "GetShippingRateAsync_WithValidRequest_ReturnsTarief",
    short: "Antwerpen, zonder timeout, verwacht 6.99",
    destination: "Antwerpen",
    weight: 2.5,
    timeout: null,
    expect: { kind: "result", tarief: 6.99, vervoerder: "DHL" },
  },
  fout: {
    name: "GetShippingRateAsync_WhenServerReturns500_ThrowsHttpRequestException",
    short: "FOUT, verwacht HttpRequestException",
    destination: "FOUT",
    weight: 1.0,
    timeout: null,
    expect: { kind: "throws", type: "HttpRequestException" },
  },
  traag: {
    name: "GetShippingRateAsync_WhenRequestTimesOut_ThrowsTaskCanceledException",
    short: "TRAAG, timeout 2 s, verwacht TaskCanceledException",
    destination: "TRAAG",
    weight: 1.0,
    timeout: 2,
    expect: { kind: "throws", type: "TaskCanceledException" },
  },
  snel: {
    name: "GetShippingRateAsync_WithTimeoutAndFastResponse_ReturnsTarief",
    short: "Antwerpen, timeout 2 s, verwacht 6.99",
    destination: "Antwerpen",
    weight: 2.5,
    timeout: 2,
    expect: { kind: "result", tarief: 6.99 },
  },
  gent: {
    name: "GetShippingRateAsync_ForGent_ReturnsTarief",
    destination: "Gent",
    weight: 1.0,
    timeout: null,
    expect: { kind: "result", tarief: 6.99 },
  },
  gentNotNull: {
    name: "GetShippingRateAsync_ForGent_ReturnsResponse",
    destination: "Gent",
    weight: 1.0,
    timeout: null,
    expect: { kind: "result", notNull: true, vervoerder: "DHL" },
  },
};

// De C#-code van een test, kort genoeg voor een gsm.
export function testCode(test) {
  const lines = ["[Fact]", `public async Task ${test.name}()`, "{"];
  lines.push("    HttpClient httpClient = new HttpClient();");
  if (test.timeout) {
    lines.push(`    httpClient.Timeout = TimeSpan.FromSeconds(${test.timeout});`);
  }
  lines.push("    ShippingClient client = new ShippingClient(httpClient, MockoonBaseUrl);");
  const call = `client.GetShippingRateAsync(destination: "${test.destination}", weight: ${test.weight.toFixed(1)})`;
  if (test.expect.kind === "throws") {
    lines.push("");
    lines.push(`    Func<Task> act = async () => { await ${call}; };`);
    lines.push("");
    lines.push(`    await act.Should().ThrowAsync<${test.expect.type}>();`);
  } else {
    lines.push("");
    lines.push(`    ShippingResponse result = await ${call};`);
    lines.push("");
    lines.push("    result.Should().NotBeNull();");
    if (test.expect.tarief !== undefined) {
      lines.push(`    result.Tarief.Should().Be(${test.expect.tarief});`);
    }
    if (test.expect.vervoerder !== undefined) {
      lines.push(`    result.Vervoerder.Should().Be("${test.expect.vervoerder}");`);
    }
  }
  lines.push("}");
  return lines.join("\n");
}

// --- Mockoon-configuraties ---------------------------------------------------------------

function config(routes, running = true) {
  return { running, routes };
}

const ANTWERPEN = response("antwerpen");
const FOUT = response("leeg", 500, { param: "bestemming", value: "FOUT" });
const TRAAG = response("leeg", 200, { param: "bestemming", value: "TRAAG" }, 5000);

const BASE = config([route(ANTWERPEN)]);
const MET_FOUT = config([route(ANTWERPEN, FOUT)]);
const VOLLEDIG = config([route(ANTWERPEN, FOUT, TRAAG)]);

// Een configuratie als lijst om te tonen: elke route met zijn responses.
export function describeConfig(cfg) {
  return {
    running: cfg.running,
    routes: cfg.routes.map((r) => ({
      method: r.method,
      path: r.path,
      responses: r.responses.map((resp, index) => ({
        standaard: index === 0,
        status: resp.status,
        body: BODIES[resp.body].label,
        json: BODIES[resp.body].json,
        latency: resp.latency || 0,
        rule: resp.rule ? `${resp.rule.param} equals ${resp.rule.value}` : "",
      })),
    })),
  };
}

// --- Keuzes bij "configureer" ----------------------------------------------------------

export const FIELDS = {
  plaats: {
    label: "Waar voeg je je nieuwe response toe?",
    options: [
      { id: "response", label: "Nieuwe response in de route" },
      { id: "route", label: "Nieuwe route op /api/verzending" },
    ],
  },
  rule: {
    label: "Rule op bestemming",
    options: [
      { id: "", label: "Geen rule" },
      { id: "FOUT", label: "equals FOUT" },
      { id: "fout", label: "equals fout" },
      { id: "TRAAG", label: "equals TRAAG" },
      { id: "Antwerpen", label: "equals Antwerpen" },
    ],
  },
  status: {
    label: "Status",
    options: [
      { id: "200", label: "200" },
      { id: "404", label: "404" },
      { id: "500", label: "500" },
    ],
  },
  body: {
    label: "Body",
    options: [
      { id: "leeg", label: "leeg" },
      { id: "antwerpen", label: "JSON Antwerpen" },
    ],
  },
  latency: {
    label: "Latency (ms)",
    options: [
      { id: "0", label: "0" },
      { id: "1000", label: "1000" },
      { id: "5000", label: "5000" },
    ],
  },
};

export const FIELD_ORDER = ["plaats", "rule", "status", "body", "latency"];

// Kijk of een keuze volledig en geldig is. Geeft de nette keuze terug of null.
export function cleanChoice(choice) {
  if (!choice || typeof choice !== "object") {
    return null;
  }
  const clean = {};
  for (const field of FIELD_ORDER) {
    const value = typeof choice[field] === "string" ? choice[field] : null;
    if (value === null || !FIELDS[field].options.some((option) => option.id === value)) {
      return null;
    }
    clean[field] = value;
  }
  return clean;
}

// De configuratie na de keuze van de student.
export function applyChoice(base, choice) {
  const added = response(
    choice.body,
    Number(choice.status),
    choice.rule ? { param: "bestemming", value: choice.rule } : null,
    Number(choice.latency)
  );
  const routes = base.routes.map((r) => ({ ...r, responses: r.responses.slice() }));
  if (choice.plaats === "route") {
    routes.push(route(added));
  } else {
    routes[0].responses.push(added);
  }
  return { running: base.running, routes };
}

export function choiceKey(choice) {
  return FIELD_ORDER.map((field) => choice[field]).join("|");
}

export function describeChoice(choice) {
  const label = (field) => FIELDS[field].options.find((option) => option.id === choice[field]).label;
  return `${label("plaats")} · ${choice.rule ? "rule " : ""}${label("rule")} · status ${label("status")} · body ${label("body")} · latency ${label("latency")}`;
}

// Beoordeel een configuratie: de doeltest moet groen zijn, en de andere tests mogen niet breken.
export function judgeChoice(round, choice) {
  const cfg = applyChoice(round.config, choice);
  const target = runTest(cfg, TESTS[round.target]);
  const suite = round.suite.map((key) => runTest(cfg, TESTS[key]));
  const broken = suite.filter((result) => !result.green);
  const slow = [target, ...suite].reduce((sum, result) => sum + result.ms, 0);
  return { correct: target.green && broken.length === 0, target, suite, broken: broken.map((result) => result.name), ms: slow };
}

// --- De rondes -------------------------------------------------------------------------
// kind "voorspel": kies wat er gebeurt als je deze test draait tegen deze Mockoon.
// kind "configureer": voeg één response (of route) toe zodat de doeltest groen wordt
// zonder dat de andere tests breken.

export const ROUNDS = [
  {
    kind: "voorspel",
    title: "Opwarmer",
    task: "Mockoon heeft één route met één response. Wat doet de test?",
    config: BASE,
    test: "valid",
    options: ["green", "HttpRequestException", "JsonException", "assert"],
    why: "De request naar Antwerpen krijgt de standaardresponse: status 200 met de JSON van Antwerpen. Tarief 6.99 en DHL kloppen, dus de test is groen.",
  },
  {
    kind: "voorspel",
    title: "Waar is de 500?",
    task: "Er is nog geen response voor FOUT. Wat doet de test voor FOUT?",
    config: BASE,
    test: "fout",
    options: ["green", "HttpRequestException", "nothrow", "JsonException"],
    why: "Zonder rule voor FOUT krijgt elke request de standaardresponse van Antwerpen: status 200. Er wordt dus geen exception gegooid en de test is rood.",
  },
  {
    kind: "voorspel",
    title: "Twee routes",
    task: "Iemand maakte een tweede route op hetzelfde pad. Route 2 heeft één response: status 500 met een rule voor FOUT. Is de test groen of rood?",
    config: config([route(ANTWERPEN), route(FOUT)]),
    test: "fout",
    options: ["green", "HttpRequestException", "nothrow", "TaskCanceledException"],
    why: "Mockoon neemt de eerste route die past op methode en pad. De tweede route wordt nooit bereikt, ook niet met een rule. FOUT krijgt de 200 van Antwerpen: geen exception, de test is rood.",
  },
  {
    kind: "configureer",
    title: "Maak de FOUT-test groen",
    task: "Voeg één response of route toe zodat de FOUT-test groen wordt. De test voor Antwerpen moet groen blijven.",
    config: BASE,
    target: "fout",
    suite: ["valid"],
    solution: { plaats: "response", rule: "FOUT", status: "500", body: "leeg", latency: "0" },
    why: "Een nieuwe response in de bestaande route, met de rule bestemming equals FOUT en een status die geen 2xx is. Een tweede route wordt nooit bereikt, en zonder rule blijft de 200 van Antwerpen de standaard. Ook juist: 404 in plaats van 500, want EnsureSuccessStatusCode gooit bij elke status buiten 2xx. Body en latency maken hier niet uit: de test heeft geen timeout.",
  },
  {
    kind: "voorspel",
    title: "Hoofdletters",
    task: "De rule staat op 'fout' met kleine letters. De test vraagt \"FOUT\" op. Wat gebeurt er?",
    config: config([route(ANTWERPEN, response("leeg", 500, { param: "bestemming", value: "fout" }))]),
    test: "fout",
    options: ["green", "HttpRequestException", "nothrow", "JsonException"],
    why: "Een rule met equals vergelijkt letterlijk. 'fout' is niet 'FOUT', dus de rule klopt niet en je krijgt stilzwijgend de standaardresponse van Antwerpen: geen exception.",
  },
  {
    kind: "voorspel",
    title: "Latency op Antwerpen",
    task: "Iemand zette 5000 ms latency op de standaardresponse van Antwerpen. De test hieronder zet geen Timeout, dus HttpClient wacht standaard 100 seconden. Is de test groen of rood?",
    config: config([route(response("antwerpen", 200, null, 5000))]),
    test: "valid",
    options: ["green", "TaskCanceledException", "HttpRequestException", "assert"],
    why: "Groen, maar na 5 seconden. Zonder eigen Timeout wacht HttpClient standaard 100 seconden. De test slaagt, maar je testrun wordt traag. Een test met een timeout van 2 seconden zou wel falen.",
  },
  {
    kind: "configureer",
    title: "Maak de timeout-test groen",
    task: "Voeg één response of route toe zodat de TRAAG-test een TaskCanceledException krijgt. De andere drie tests moeten groen blijven. Let op de test die Antwerpen opvraagt met een timeout van 2 seconden.",
    config: MET_FOUT,
    target: "traag",
    suite: ["valid", "fout", "snel"],
    solution: { plaats: "response", rule: "TRAAG", status: "200", body: "leeg", latency: "5000" },
    why: "Een nieuwe response met de rule bestemming equals TRAAG en een latency van 5000 ms. Die is langer dan de timeout van 2 seconden. Zonder rule wordt je nieuwe response nooit gekozen: de standaardresponse van Antwerpen blijft winnen. Met 1000 ms is Mockoon sneller dan de timeout en komt er gewoon een antwoord. Ook juist: een andere status of body, want de timeout komt eerst.",
  },
  {
    kind: "voorspel",
    title: "Mockoon staat uit",
    task: "Je vergat Mockoon te starten. Wat doet de FOUT-test?",
    config: { ...VOLLEDIG, running: false },
    test: "fout",
    options: ["green", "HttpRequestException", "TaskCanceledException", "nothrow"],
    why: "Groen, om de verkeerde reden. Zonder server gooit HttpClient een HttpRequestException omdat er geen verbinding is. Dat is precies de exception die de test verwacht. Een groene test bewijst niet altijd wat je denkt.",
  },
  {
    kind: "voorspel",
    title: "Kapotte JSON",
    task: "De verzendservice stuurt voor Gent een tarief als tekst terug. Wat doet de test?",
    config: config([route(ANTWERPEN, response("gratis", 200, { param: "bestemming", value: "Gent" }))]),
    test: "gent",
    options: ["green", "JsonException", "HttpRequestException", "assert"],
    why: "Status 200, dus EnsureSuccessStatusCode is tevreden. Maar \"gratis\" past niet op double Tarief: JsonSerializer gooit een JsonException.",
  },
  {
    kind: "voorspel",
    title: "Veld heet anders",
    task: "De verzendservice noemt het veld voortaan \"prijs\" in plaats van \"tarief\". Wat doet de test?",
    config: config([route(ANTWERPEN, response("prijs", 200, { param: "bestemming", value: "Gent" }))]),
    test: "gent",
    options: ["green", "JsonException", "assert", "HttpRequestException"],
    why: "Geen exception: een ontbrekend veld krijgt gewoon de standaardwaarde 0. De assert Tarief.Should().Be(6.99) faalt. Zonder die assert had je de fout nooit gezien.",
  },
  {
    kind: "voorspel",
    title: "Gehackte verzendservice",
    task: "De verzendservice is gehackt en stuurt een tarief van -5 euro. De test controleert alleen of er een antwoord is en wie de vervoerder is. Is de test groen of rood?",
    seconds: 60,
    config: config([route(ANTWERPEN, response("negatief", 200, { param: "bestemming", value: "Gent" }))]),
    test: "gentNotNull",
    options: ["green", "JsonException", "assert", "HttpRequestException"],
    why: "Groen. -5 is een geldig getal, dus niets breekt. ShopWave zou met een verzendkost van -5 euro rekenen. Wat ontbreekt: validatie in ShippingClient (bijvoorbeeld een exception bij een negatief tarief) en een test die een negatief tarief aanbiedt en die exception verwacht.",
  },
];

// Het antwoord bij een voorspelronde.
export function answerOf(round) {
  return runTest(round.config, TESTS[round.test]).outcome;
}
